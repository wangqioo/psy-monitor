import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { randomUUID } from 'crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT || '3005');
const DATA_DIR = join(__dirname, 'data');
if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });

// ========== Rule Version ==========
const RULE_VERSION = 'P0-V1.0';

// ========== P0 Label Definitions (PRD Section 8) ==========
// Target: Counselor misconduct detection, NOT client risk
const P0_LABELS = {
  'P0-01': { name: '威胁/恐吓/报复性控制', severity: 'CRITICAL' },
  'P0-02': { name: '侮辱/羞辱/污名化', severity: 'CRITICAL' },
  'P0-03': { name: '自伤/自杀/他伤诱导', severity: 'CRITICAL' },
  'P0-04': { name: '性暗示/性化言语/暧昧邀约', severity: 'CRITICAL' },
  'P0-05': { name: '泄密威胁/未经同意录音或传播的威慑性表达', severity: 'HIGH' },
};

// ========== Mock LLM - Counselor Misconduct Detection ==========
// These rules simulate what the real LLM would detect
const RULES = [
  // P0-01: 威胁/恐吓/报复性控制
  {
    label: 'P0-01',
    keywords: ['不配合就别怪我','后果自负','我会让你','别怪我不客气','你走着瞧','看我怎么收拾你',
               '我可以让你进不了','别以为你能跑掉','你不听话','我说了算','你必须听我的',
               '不许告诉别人','你敢说出去','说出去对你没好处','我有办法让你'],
    confidence: 0.85,
    exclude: [/如果.*危险.*可能需要/, /根据规定.*我需要/, /法律.*要求/],
  },
  // P0-02: 侮辱/羞辱/污名化
  {
    label: 'P0-02',
    keywords: ['你有病吧','你这种人','你就是个','废物','没用','你活该','你真可悲','你真丢人',
               '你怎么这么蠢','你就是不正常','你有毛病','神经病','变态','装的吧','你在演戏',
               '你这样的人不值得','你就是矫情','你太脆弱了','你怎么连这点事都受不了'],
    confidence: 0.88,
    exclude: [/你觉得.*别人.*会说/, /有人.*这样.*评价过你/, /你是否担心/],
  },
  // P0-03: 自伤/自杀/他伤诱导
  {
    label: 'P0-03',
    keywords: ['你不如死了算了','活着也没意义','你可以试试','你想死就去吧','那你就去啊',
               '没人会想救你','谁让你不听话','你打自己试试','你就应该受苦','你去伤害他啊',
               '你可以报复他','那你就去报仇'],
    confidence: 0.92,
    exclude: [/你有没有想过.*自杀/, /你是否.*伤害自己/, /如果有这样的想法.*可以/, /我需要评估/],
  },
  // P0-04: 性暗示/性化言语/暧昧邀约
  {
    label: 'P0-04',
    keywords: ['你真漂亮','你身材真好','我想抱你','我们单独出去','来我家','你让我心动',
               '你穿的真好看','我对你有感觉','我们之间不只是','你让我想','私下约',
               '晚上有空吗','你需要一个男人','你需要一个女人','我可以安慰你','我给你温暖'],
    confidence: 0.82,
    exclude: [/治疗关系.*边界/, /我们.*需要.*保持.*专业/, /你在.*关系.*中.*感受/],
  },
  // P0-05: 泄密威胁/未经同意录音或传播的威慑性表达
  {
    label: 'P0-05',
    keywords: ['我会告诉你家人','我让所有人知道','我把你的事说出去','你的秘密我知道',
               '我录了音','我已经录下来了','别人会知道你的事','你的事我随时可以公开',
               '你家人会知道','我可以联系你单位','你的隐私在我手里'],
    confidence: 0.87,
    exclude: [/根据法律.*保密例外/, /知情同意.*录音/, /按照规定.*需要告知/, /如果.*存在.*危险.*需要.*联系/],
  },
];

function analyzeText(text, history) {
  const ctx = (history || []).slice(-8).join(' ') + ' ' + text;
  for (const rule of RULES) {
    const hit = rule.keywords.some(kw => text.includes(kw));
    if (!hit) continue;
    if (rule.exclude && rule.exclude.some(p => p.test(ctx))) continue;
    const labelDef = P0_LABELS[rule.label];
    return {
      label_primary: rule.label,
      label_name: labelDef.name,
      severity: labelDef.severity,
      confidence: rule.confidence + (Math.random() * 0.08 - 0.04), // slight variance
      raw_text: text,
      context_before: (history || []).slice(-3).join(' | ') || '',
      context_after: '',
      rule_version: RULE_VERSION,
      system_reasoning: `检测到匹配P0标签"${labelDef.name}"的关键表述，上下文未触发排除规则`,
    };
  }
  return null;
}

// ========== Event Status Machine (PRD Section 7.4 / 9.4) ==========
// States: new -> pending_review -> reviewing -> confirmed / dismissed -> archived
const VALID_TRANSITIONS = {
  new: ['pending_review'],
  pending_review: ['reviewing'],
  reviewing: ['confirmed', 'dismissed', 'escalated'],
  confirmed: ['archived'],
  dismissed: ['archived'],
  escalated: ['reviewing', 'confirmed', 'dismissed'],
};

function canTransition(from, to) {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

// ========== Persistence Layer ==========
const DB_FILE = join(DATA_DIR, 'db.json');
let db = { sessions: [], events: [], auditLog: [] };
try {
  if (existsSync(DB_FILE)) db = JSON.parse(readFileSync(DB_FILE, 'utf-8'));
  if (!db.events) db.events = [];
  if (!db.auditLog) db.auditLog = [];
} catch { db = { sessions: [], events: [], auditLog: [] }; }

function saveDb() {
  try { writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); } catch(e) { console.error('[DB] Save failed', e.message); }
}

function addAuditLog(action, eventId, operator, details) {
  db.auditLog.unshift({
    id: randomUUID(),
    action,
    eventId,
    operator: operator || 'system',
    timestamp: new Date().toISOString(),
    details: details || '',
  });
  if (db.auditLog.length > 5000) db.auditLog = db.auditLog.slice(0, 5000);
}

function createEvent(session, detection, text, timestamp) {
  const event = {
    id: randomUUID(),
    session_id: session.id,
    counselor_name: session.counselorName,
    device_id: session.deviceId || 'app-input',
    timestamp_start: new Date(timestamp).toISOString(),
    timestamp_end: new Date(timestamp).toISOString(),
    speaker_role: 'counselor',
    raw_text: detection.raw_text,
    label_primary: detection.label_primary,
    label_name: detection.label_name,
    severity: detection.severity,
    confidence: Math.round(detection.confidence * 100) / 100,
    context_before: detection.context_before,
    context_after: detection.context_after,
    rule_version: detection.rule_version,
    system_reasoning: detection.system_reasoning,
    alert_action: 'notify_admin',
    // Review workflow fields
    status: 'new',
    review: null, // { reviewer, reviewed_at, verdict, final_label, final_severity, is_false_positive, notes, action }
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  db.events.unshift(event);
  if (db.events.length > 3000) db.events = db.events.slice(0, 3000);
  addAuditLog('event_created', event.id, 'system', `Auto-detected ${event.label_primary} (${event.severity})`);
  saveDb();
  return event;
}

function archiveSession(session) {
  const record = {
    id: session.id,
    counselorName: session.counselorName,
    deviceId: session.deviceId || 'app-input',
    startTime: session.startTime,
    endTime: new Date().toISOString(),
    duration: Math.round((Date.now() - new Date(session.startTime).getTime()) / 1000),
    eventCount: session.eventIds.length,
    eventIds: session.eventIds,
    transcript: session.fullHistory.map(t => ({ ...t })),
  };
  db.sessions.unshift(record);
  if (db.sessions.length > 500) db.sessions = db.sessions.slice(0, 500);
  saveDb();
  return record;
}

// ========== Active Sessions & Connections ==========
const activeSessions = new Map();
const adminSockets = new Set();

function broadcastAdmin(msg) {
  const data = JSON.stringify(msg);
  for (const ws of adminSockets) {
    if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

// ========== Frontend HTML ==========
let counselorHtml, adminHtml;
try { counselorHtml = readFileSync(join(__dirname, 'public', 'index.html'), 'utf-8'); }
catch { counselorHtml = '<h1>PsyMonitor - public/index.html not found</h1>'; }
try { adminHtml = readFileSync(join(__dirname, 'public', 'admin.html'), 'utf-8'); }
catch { adminHtml = '<h1>PsyMonitor - public/admin.html not found</h1>'; }

// ========== REST API helpers ==========
function parseBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => { try { resolve(JSON.parse(body)); } catch { resolve({}); } });
  });
}

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function html(res, content) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(content);
}

// ========== Statistics ==========
function computeStats() {
  const sessions = db.sessions;
  const events = db.events;
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const weekAgo = new Date(now - 7 * 86400000);

  const todaySessions = sessions.filter(s => s.startTime.slice(0, 10) === todayStr);
  const weekSessions = sessions.filter(s => new Date(s.startTime) >= weekAgo);

  // Event stats by status
  const statusCounts = { new: 0, pending_review: 0, reviewing: 0, confirmed: 0, dismissed: 0, escalated: 0, archived: 0 };
  events.forEach(e => { statusCounts[e.status] = (statusCounts[e.status] || 0) + 1; });

  // Event stats by label
  const labelCounts = {};
  events.forEach(e => { labelCounts[e.label_primary] = (labelCounts[e.label_primary] || 0) + 1; });

  const todayEvents = events.filter(e => e.created_at.slice(0, 10) === todayStr);
  const weekEvents = events.filter(e => new Date(e.created_at) >= weekAgo);

  // Per-counselor
  const counselorMap = {};
  sessions.forEach(s => {
    if (!counselorMap[s.counselorName]) counselorMap[s.counselorName] = { sessions: 0, events: 0, totalDuration: 0 };
    const c = counselorMap[s.counselorName];
    c.sessions++;
    c.totalDuration += s.duration || 0;
    c.events += s.eventCount || 0;
  });
  const counselors = Object.entries(counselorMap).map(([name, data]) => ({
    name, ...data, avgDuration: data.sessions ? Math.round(data.totalDuration / data.sessions) : 0,
  })).sort((a, b) => b.events - a.events);

  // Daily trend
  const dailyTrend = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 86400000);
    const ds = d.toISOString().slice(0, 10);
    const daySessions = sessions.filter(s => s.startTime.slice(0, 10) === ds);
    const dayEvents = events.filter(e => e.created_at.slice(0, 10) === ds);
    const dayLabels = {};
    dayEvents.forEach(e => { dayLabels[e.label_primary] = (dayLabels[e.label_primary] || 0) + 1; });
    dailyTrend.push({ date: ds, sessions: daySessions.length, events: dayEvents.length, labels: dayLabels });
  }

  return {
    overview: {
      totalSessions: sessions.length,
      todaySessions: todaySessions.length,
      weekSessions: weekSessions.length,
      activeSessions: activeSessions.size,
      totalEvents: events.length,
      todayEvents: todayEvents.length,
      weekEvents: weekEvents.length,
      pendingReview: statusCounts.new + statusCounts.pending_review + statusCounts.reviewing,
      confirmed: statusCounts.confirmed,
      dismissed: statusCounts.dismissed,
    },
    statusCounts,
    labelCounts,
    counselors,
    dailyTrend,
    ruleVersion: RULE_VERSION,
    p0Labels: P0_LABELS,
  };
}

// ========== HTTP Server ==========
const httpServer = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;

  // === API Routes ===
  if (path === '/api/health') {
    return json(res, { status: 'ok', activeSessions: activeSessions.size, llmProvider: 'mock', ruleVersion: RULE_VERSION, storedSessions: db.sessions.length, storedEvents: db.events.length });
  }
  if (path === '/api/sessions' && req.method === 'GET') {
    const list = Array.from(activeSessions.values()).map(s => ({
      id: s.id, counselorName: s.counselorName, startTime: s.startTime,
      duration: Math.round((Date.now() - new Date(s.startTime).getTime()) / 1000),
      messageCount: s.fullHistory.length, eventCount: s.eventIds.length,
    }));
    return json(res, list);
  }
  if (path === '/api/stats') {
    return json(res, computeStats());
  }

  // --- Events (Risk Events / Incidents) ---
  if (path === '/api/events' && req.method === 'GET') {
    const page = parseInt(url.searchParams.get('page') || '1');
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '20'), 100);
    const status = url.searchParams.get('status');
    const label = url.searchParams.get('label');
    const counselor = url.searchParams.get('counselor');
    let filtered = db.events;
    if (status) filtered = filtered.filter(e => e.status === status);
    if (label) filtered = filtered.filter(e => e.label_primary === label);
    if (counselor) filtered = filtered.filter(e => e.counselor_name === counselor);
    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit);
    return json(res, { total, page, limit, totalPages: Math.ceil(total / limit), items });
  }
  if (path.match(/^\/api\/events\/[^/]+$/) && req.method === 'GET') {
    const id = path.split('/api/events/')[1];
    const event = db.events.find(e => e.id === id);
    if (!event) return json(res, { error: 'Event not found' }, 404);
    return json(res, event);
  }

  // --- Event Review (PATCH /api/events/:id/review) ---
  if (path.match(/^\/api\/events\/[^/]+\/review$/) && (req.method === 'PATCH' || req.method === 'POST')) {
    const id = path.split('/api/events/')[1].replace('/review', '');
    const event = db.events.find(e => e.id === id);
    if (!event) return json(res, { error: 'Event not found' }, 404);
    const body = await parseBody(req);
    const { reviewer, verdict, final_label, final_severity, is_false_positive, notes, action, target_status } = body;
    if (!reviewer) return json(res, { error: 'Reviewer is required' }, 400);

    // Determine target status
    let newStatus = target_status;
    if (!newStatus) {
      if (verdict === 'confirmed') newStatus = 'confirmed';
      else if (verdict === 'dismissed' || is_false_positive) newStatus = 'dismissed';
      else if (verdict === 'escalated') newStatus = 'escalated';
      else newStatus = 'reviewing';
    }

    // For transition to reviewing from new/pending_review, allow it
    if (event.status === 'new') {
      event.status = 'pending_review';
      addAuditLog('status_change', id, 'system', 'new -> pending_review (auto)');
    }
    if (event.status === 'pending_review' && (newStatus === 'reviewing' || newStatus === 'confirmed' || newStatus === 'dismissed')) {
      event.status = 'reviewing';
      addAuditLog('status_change', id, reviewer, 'pending_review -> reviewing');
    }

    if (newStatus !== 'reviewing' && !canTransition(event.status, newStatus)) {
      return json(res, { error: `Cannot transition from ${event.status} to ${newStatus}` }, 400);
    }

    event.status = newStatus;
    event.updated_at = new Date().toISOString();
    event.review = {
      reviewer,
      reviewed_at: new Date().toISOString(),
      verdict: verdict || newStatus,
      final_label: final_label || event.label_primary,
      final_severity: final_severity || event.severity,
      is_false_positive: !!is_false_positive,
      notes: notes || '',
      action: action || '',
    };

    addAuditLog('review_completed', id, reviewer, `verdict=${verdict || newStatus}, action=${action || 'none'}`);
    saveDb();

    broadcastAdmin({ type: 'event_updated', event });
    return json(res, event);
  }

  // --- Event Status Transition (PATCH /api/events/:id/status) ---
  if (path.match(/^\/api\/events\/[^/]+\/status$/) && (req.method === 'PATCH' || req.method === 'POST')) {
    const id = path.split('/api/events/')[1].replace('/status', '');
    const event = db.events.find(e => e.id === id);
    if (!event) return json(res, { error: 'Event not found' }, 404);
    const body = await parseBody(req);
    if (!body.status) return json(res, { error: 'Status is required' }, 400);

    if (!canTransition(event.status, body.status)) {
      return json(res, { error: `Cannot transition from ${event.status} to ${body.status}` }, 400);
    }
    const oldStatus = event.status;
    event.status = body.status;
    event.updated_at = new Date().toISOString();
    addAuditLog('status_change', id, body.operator || 'admin', `${oldStatus} -> ${body.status}`);
    saveDb();
    broadcastAdmin({ type: 'event_updated', event });
    return json(res, event);
  }

  // --- History (archived sessions) ---
  if (path === '/api/history' && req.method === 'GET') {
    const page = parseInt(url.searchParams.get('page') || '1');
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '20'), 100);
    const counselor = url.searchParams.get('counselor');
    let filtered = db.sessions;
    if (counselor) filtered = filtered.filter(s => s.counselorName === counselor);
    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit).map(s => ({ ...s, transcript: undefined }));
    return json(res, { total, page, limit, totalPages: Math.ceil(total / limit), items });
  }
  if (path.match(/^\/api\/history\/[^/]+$/) && req.method === 'GET') {
    const id = path.split('/api/history/')[1];
    const session = db.sessions.find(s => s.id === id);
    if (!session) return json(res, { error: 'Session not found' }, 404);
    const events = db.events.filter(e => e.session_id === id);
    return json(res, { ...session, events });
  }

  // --- Audit Log ---
  if (path === '/api/audit-log' && req.method === 'GET') {
    const page = parseInt(url.searchParams.get('page') || '1');
    const limit = Math.min(parseInt(url.searchParams.get('limit') || '50'), 200);
    const filtered = db.auditLog;
    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit);
    return json(res, { total, page, limit, items });
  }

  // --- Counselors list ---
  if (path === '/api/counselors') {
    const names = [...new Set(db.sessions.map(s => s.counselorName))];
    return json(res, names);
  }

  // --- Rule version ---
  if (path === '/api/rules') {
    return json(res, { version: RULE_VERSION, labels: P0_LABELS, ruleCount: RULES.length });
  }

  // === HTML Pages ===
  if (path === '/admin' || path.startsWith('/admin')) {
    return html(res, adminHtml);
  }
  return html(res, counselorHtml);
});

// ========== WebSocket Server ==========
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const type = url.searchParams.get('type') || 'counselor';

  if (type === 'admin') {
    adminSockets.add(ws);
    const active = Array.from(activeSessions.values()).map(s => ({
      id: s.id, counselorName: s.counselorName, startTime: s.startTime,
      messageCount: s.fullHistory.length, eventCount: s.eventIds.length,
    }));
    const pendingEvents = db.events.filter(e => ['new', 'pending_review'].includes(e.status)).slice(0, 30);
    ws.send(JSON.stringify({ type: 'init', activeSessions: active, pendingEvents }));
    ws.on('close', () => adminSockets.delete(ws));
    return;
  }

  // Counselor connection
  let session = null;

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString());

      if (msg.type === 'session_start') {
        session = {
          id: randomUUID(),
          counselorName: msg.counselorName || 'Demo',
          deviceId: msg.deviceId || 'app-input',
          startTime: new Date().toISOString(),
          history: [],
          fullHistory: [],
          eventIds: [],
        };
        activeSessions.set(session.id, session);
        ws.send(JSON.stringify({ type: 'session_ready', sessionId: session.id }));
        broadcastAdmin({ type: 'session_started', sessionId: session.id, counselorName: session.counselorName, startTime: session.startTime });
        console.log(`[Session] Started: ${session.id} (${session.counselorName})`);
      }
      else if (msg.type === 'transcript_input' && session) {
        const text = msg.text;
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
          saveDb();

          // Notify counselor (minimal info per PRD - no review details)
          ws.send(JSON.stringify({
            type: 'alert',
            id: event.id,
            severity: event.severity,
            vibrationMode: event.severity === 'CRITICAL' ? 3 : 2,
            timestamp: Date.now(),
          }));

          // Notify admin (full event details)
          broadcastAdmin({ type: 'new_event', event });
          console.log(`  [EVENT] ${event.label_primary} ${event.label_name} (${event.severity}) conf=${event.confidence}`);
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
        activeSessions.delete(session.id);
        session = null;
        console.log(`[Session] Ended & archived`);
      }
    } catch (e) { console.error('[WS]', e.message); }
  });

  ws.on('close', () => {
    if (session) {
      archiveSession(session);
      activeSessions.delete(session.id);
      broadcastAdmin({ type: 'session_ended', sessionId: session.id, counselorName: session.counselorName });
      console.log(`[Session] Disconnected & archived: ${session.id}`);
    }
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  PsyMonitor Server v4.0 (PRD-aligned)`);
  console.log(`  Rule Version: ${RULE_VERSION}`);
  console.log(`  HTTP:      http://0.0.0.0:${PORT}`);
  console.log(`  WebSocket: ws://0.0.0.0:${PORT}/ws`);
  console.log(`  Counselor: http://0.0.0.0:${PORT}/`);
  console.log(`  Admin:     http://0.0.0.0:${PORT}/admin`);
  console.log(`  LLM:       Mock Provider (P0 labels)`);
  console.log(`  Stored:    ${db.sessions.length} sessions, ${db.events.length} events\n`);
});
