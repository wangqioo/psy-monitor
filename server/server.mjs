// ========== PsyMonitor Server v4.1 ==========
// Modular, production-ready counselor misconduct monitoring server

import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { randomUUID } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

import { config } from './lib/config.mjs';
import { logger } from './lib/logger.mjs';
import { analyzeText, getRulesInfo, RULE_VERSION, P0_LABELS } from './lib/rules.mjs';
import { login, logout, isAuthenticated, getTokenFromRequest } from './lib/auth.mjs';
import {
  createEvent, getEvent, getEvents, updateEventStatus, reviewEvent,
  archiveSession, getSessions, getSession, getCounselors,
  getAuditLog, computeStats, addAuditLog,
  saveDbSync, startBackupSchedule, stopBackupSchedule, db,
} from './lib/db.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ========== Active Sessions & Connections ==========
const activeSessions = new Map();
const adminSockets = new Set();

function broadcastAdmin(msg) {
  const data = JSON.stringify(msg);
  for (const ws of adminSockets) {
    if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

// ========== Frontend HTML (with hot-reload in dev) ==========
function loadHtml(file) {
  const path = join(__dirname, 'public', file);
  try { return readFileSync(path, 'utf-8'); } catch { return `<h1>PsyMonitor - ${file} not found</h1>`; }
}

// Cache HTML - reload on every request in debug mode
let counselorHtml = loadHtml('index.html');
let adminHtml = loadHtml('admin.html');

function getHtml(file) {
  if (config.logLevel === 'debug') return loadHtml(file);
  return file === 'admin.html' ? adminHtml : counselorHtml;
}

// ========== HTTP Helpers ==========
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 1024 * 1024) { reject(new Error('Body too large')); return; }
      body += c;
    });
    req.on('end', () => { try { resolve(JSON.parse(body)); } catch { resolve({}); } });
    req.on('error', reject);
  });
}

function json(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function html(res, content) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(content);
}

// ========== Admin Auth Middleware ==========
function requireAuth(req, res) {
  if (!isAuthenticated(req)) {
    json(res, { error: 'Unauthorized', message: '请先登录管理后台' }, 401);
    return false;
  }
  return true;
}

// ========== HTTP Server ==========
const httpServer = createServer(async (req, res) => {
  const startTime = Date.now();

  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

  const url = new URL(req.url, `http://localhost:${config.port}`);
  const path = url.pathname;

  try {
    // ===== Public API (no auth) =====
    if (path === '/api/health') {
      return json(res, {
        status: 'ok',
        version: config.version,
        activeSessions: activeSessions.size,
        llmProvider: 'mock',
        ruleVersion: RULE_VERSION,
        storedSessions: db.sessions.length,
        storedEvents: db.events.length,
        uptime: Math.round(process.uptime()),
      });
    }

    if (path === '/api/rules') {
      return json(res, getRulesInfo());
    }

    // ===== Auth API =====
    if (path === '/api/auth/login' && req.method === 'POST') {
      const body = await parseBody(req);
      if (!body.password) return json(res, { error: 'Password required' }, 400);
      const token = login(body.password);
      if (!token) return json(res, { error: '密码错误' }, 401);
      return json(res, { token, expiresIn: config.tokenExpireHours * 3600 });
    }

    if (path === '/api/auth/logout' && req.method === 'POST') {
      const token = getTokenFromRequest(req);
      if (token) logout(token);
      return json(res, { ok: true });
    }

    if (path === '/api/auth/check') {
      return json(res, { authenticated: isAuthenticated(req) });
    }

    // ===== Protected Admin API =====

    if (path === '/api/sessions' && req.method === 'GET') {
      if (!requireAuth(req, res)) return;
      const list = Array.from(activeSessions.values()).map(s => ({
        id: s.id, counselorName: s.counselorName, startTime: s.startTime,
        duration: Math.round((Date.now() - new Date(s.startTime).getTime()) / 1000),
        messageCount: s.fullHistory.length, eventCount: s.eventIds.length,
      }));
      return json(res, list);
    }

    if (path === '/api/stats') {
      if (!requireAuth(req, res)) return;
      return json(res, computeStats(activeSessions));
    }

    // --- Events ---
    if (path === '/api/events' && req.method === 'GET') {
      if (!requireAuth(req, res)) return;
      return json(res, getEvents({
        page: parseInt(url.searchParams.get('page') || '1'),
        limit: parseInt(url.searchParams.get('limit') || '20'),
        status: url.searchParams.get('status'),
        label: url.searchParams.get('label'),
        counselor: url.searchParams.get('counselor'),
      }));
    }

    if (path.match(/^\/api\/events\/[^/]+$/) && req.method === 'GET') {
      if (!requireAuth(req, res)) return;
      const id = path.split('/api/events/')[1];
      const event = getEvent(id);
      if (!event) return json(res, { error: 'Event not found' }, 404);
      return json(res, event);
    }

    if (path.match(/^\/api\/events\/[^/]+\/review$/) && (req.method === 'PATCH' || req.method === 'POST')) {
      if (!requireAuth(req, res)) return;
      const id = path.split('/api/events/')[1].replace('/review', '');
      const body = await parseBody(req);
      const result = reviewEvent(id, body);
      if (result.error) return json(res, { error: result.error }, result.code);
      broadcastAdmin({ type: 'event_updated', event: result.event });
      return json(res, result.event);
    }

    if (path.match(/^\/api\/events\/[^/]+\/status$/) && (req.method === 'PATCH' || req.method === 'POST')) {
      if (!requireAuth(req, res)) return;
      const id = path.split('/api/events/')[1].replace('/status', '');
      const body = await parseBody(req);
      if (!body.status) return json(res, { error: 'Status is required' }, 400);
      const result = updateEventStatus(id, body.status, body.operator);
      if (result.error) return json(res, { error: result.error }, result.code);
      broadcastAdmin({ type: 'event_updated', event: result.event });
      return json(res, result.event);
    }

    // --- History ---
    if (path === '/api/history' && req.method === 'GET') {
      if (!requireAuth(req, res)) return;
      return json(res, getSessions({
        page: parseInt(url.searchParams.get('page') || '1'),
        limit: parseInt(url.searchParams.get('limit') || '20'),
        counselor: url.searchParams.get('counselor'),
      }));
    }

    if (path.match(/^\/api\/history\/[^/]+$/) && req.method === 'GET') {
      if (!requireAuth(req, res)) return;
      const id = path.split('/api/history/')[1];
      const session = getSession(id);
      if (!session) return json(res, { error: 'Session not found' }, 404);
      return json(res, session);
    }

    // --- Audit Log ---
    if (path === '/api/audit-log' && req.method === 'GET') {
      if (!requireAuth(req, res)) return;
      return json(res, getAuditLog({
        page: parseInt(url.searchParams.get('page') || '1'),
        limit: parseInt(url.searchParams.get('limit') || '50'),
      }));
    }

    // --- Counselors ---
    if (path === '/api/counselors') {
      if (!requireAuth(req, res)) return;
      return json(res, getCounselors());
    }

    // ===== HTML Pages =====
    if (path === '/admin' || path.startsWith('/admin')) {
      return html(res, getHtml('admin.html'));
    }
    if (path === '/' || path === '/index.html') {
      return html(res, getHtml('index.html'));
    }

    // 404
    json(res, { error: 'Not found' }, 404);

  } catch (e) {
    logger.error('HTTP', `${req.method} ${path} failed`, { error: e.message });
    json(res, { error: 'Internal server error' }, 500);
  } finally {
    logger.request(req, res, Date.now() - startTime);
  }
});

// ========== WebSocket Server ==========
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://localhost:${config.port}`);
  const type = url.searchParams.get('type') || 'counselor';

  if (type === 'admin') {
    // Admin WebSocket requires auth
    if (!isAuthenticated(req)) {
      ws.close(4001, 'Unauthorized');
      logger.warn('WS', 'Admin WebSocket rejected: no auth');
      return;
    }

    adminSockets.add(ws);
    logger.info('WS', `Admin connected (total: ${adminSockets.size})`);

    const active = Array.from(activeSessions.values()).map(s => ({
      id: s.id, counselorName: s.counselorName, startTime: s.startTime,
      messageCount: s.fullHistory.length, eventCount: s.eventIds.length,
    }));
    const pendingEvents = db.events.filter(e => ['new', 'pending_review'].includes(e.status)).slice(0, 30);
    ws.send(JSON.stringify({ type: 'init', activeSessions: active, pendingEvents }));

    ws.on('close', () => {
      adminSockets.delete(ws);
      logger.info('WS', `Admin disconnected (total: ${adminSockets.size})`);
    });
    return;
  }

  // ===== Counselor Connection =====
  let session = null;
  logger.info('WS', 'Counselor connected');

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString());

      if (msg.type === 'session_start') {
        const counselorName = (msg.counselorName || 'Demo').slice(0, 50);
        const deviceId = (msg.deviceId || 'app-input').slice(0, 100);

        session = {
          id: randomUUID(),
          counselorName,
          deviceId,
          startTime: new Date().toISOString(),
          history: [],
          fullHistory: [],
          eventIds: [],
        };
        activeSessions.set(session.id, session);
        ws.send(JSON.stringify({ type: 'session_ready', sessionId: session.id }));
        broadcastAdmin({ type: 'session_started', sessionId: session.id, counselorName, startTime: session.startTime });
        logger.info('Session', `Started: ${session.id} (${counselorName})`);
      }
      else if (msg.type === 'transcript_input' && session) {
        const text = (msg.text || '').slice(0, 2000); // limit text length
        if (!text) return;

        const timestamp = Date.now();
        session.history.push(text);
        if (session.history.length > 40) session.history = session.history.slice(-40);
        session.fullHistory.push({ text, timestamp, speaker_role: msg.speaker || 'counselor', event_id: null });

        ws.send(JSON.stringify({ type: 'transcript', text, isFinal: true, timestamp }));
        broadcastAdmin({ type: 'transcript', sessionId: session.id, counselorName: session.counselorName, text, timestamp });

        // Simulate LLM processing delay
        await new Promise(r => setTimeout(r, 150 + Math.random() * 400));
        const detection = analyzeText(text, session.history);

        if (detection) {
          const event = createEvent(session, detection, text, timestamp);
          session.eventIds.push(event.id);
          const lastEntry = session.fullHistory[session.fullHistory.length - 1];
          if (lastEntry) lastEntry.event_id = event.id;

          // Auto-transition to pending_review
          event.status = 'pending_review';
          addAuditLog('status_change', event.id, 'system', 'new -> pending_review (auto)');

          // Notify counselor (minimal info per PRD)
          ws.send(JSON.stringify({
            type: 'alert',
            id: event.id,
            severity: event.severity,
            vibrationMode: event.severity === 'CRITICAL' ? 3 : 2,
            timestamp: Date.now(),
          }));

          // Notify admin (full event details)
          broadcastAdmin({ type: 'new_event', event });
          logger.info('Event', `${event.label_primary} ${event.label_name} (${event.severity}) conf=${event.confidence}`);
        }
      }
      else if (msg.type === 'session_end' && session) {
        const dur = Math.round((Date.now() - new Date(session.startTime).getTime()) / 60000);
        archiveSession(session);
        ws.send(JSON.stringify({
          type: 'session_summary',
          summary: `会话持续 ${dur} 分钟`,
          eventCount: session.eventIds.length,
          sessionId: session.id,
        }));
        broadcastAdmin({
          type: 'session_ended', sessionId: session.id, counselorName: session.counselorName,
          eventCount: session.eventIds.length, duration: dur * 60,
        });
        logger.info('Session', `Ended: ${session.id} (${session.counselorName}, ${dur}min, ${session.eventIds.length} events)`);
        activeSessions.delete(session.id);
        session = null;
      }
    } catch (e) {
      logger.error('WS', `Message error: ${e.message}`);
    }
  });

  ws.on('close', () => {
    if (session) {
      archiveSession(session);
      broadcastAdmin({ type: 'session_ended', sessionId: session.id, counselorName: session.counselorName });
      logger.info('Session', `Disconnected & archived: ${session.id}`);
      activeSessions.delete(session.id);
    }
  });
});

// ========== Graceful Shutdown ==========
let isShuttingDown = false;

function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('Server', `Shutting down (${signal})...`);

  // Archive active sessions
  for (const [id, session] of activeSessions) {
    archiveSession(session);
    logger.info('Session', `Archived on shutdown: ${id}`);
  }
  activeSessions.clear();

  // Close WebSocket connections
  for (const ws of adminSockets) {
    ws.close(1001, 'Server shutting down');
  }
  wss.clients.forEach(ws => ws.close(1001, 'Server shutting down'));

  // Save database
  saveDbSync();
  stopBackupSchedule();

  // Close HTTP server
  httpServer.close(() => {
    logger.info('Server', 'Shutdown complete');
    process.exit(0);
  });

  // Force exit after 5 seconds
  setTimeout(() => {
    logger.warn('Server', 'Forced shutdown');
    process.exit(1);
  }, 5000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (e) => {
  logger.error('Server', `Uncaught exception: ${e.message}`, { stack: e.stack });
});
process.on('unhandledRejection', (e) => {
  logger.error('Server', `Unhandled rejection: ${e}`);
});

// ========== Start ==========
startBackupSchedule();

httpServer.listen(config.port, config.host, () => {
  logger.info('Server', `PsyMonitor Server v${config.version} started`);
  logger.info('Server', `Rule Version: ${RULE_VERSION}`);
  logger.info('Server', `HTTP:      http://${config.host}:${config.port}`);
  logger.info('Server', `WebSocket: ws://${config.host}:${config.port}/ws`);
  logger.info('Server', `Admin:     http://${config.host}:${config.port}/admin`);
  logger.info('Server', `Auth:      Admin password required (default: admin123)`);
  logger.info('Server', `Backup:    Every ${config.backupIntervalMinutes} minutes to data/backups/`);
});
