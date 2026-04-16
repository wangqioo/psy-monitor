// ========== Persistence Layer ==========
// JSON file storage with auto-backup

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, copyFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { config } from './config.mjs';
import { logger } from './logger.mjs';

// Ensure directories
if (!existsSync(config.dataDir)) mkdirSync(config.dataDir, { recursive: true });
if (!existsSync(config.backupDir)) mkdirSync(config.backupDir, { recursive: true });

const DB_FILE = join(config.dataDir, 'db.json');

// ========== State Machine (PRD Section 7.4 / 9.4) ==========
const VALID_TRANSITIONS = {
  new: ['pending_review'],
  pending_review: ['reviewing'],
  reviewing: ['confirmed', 'dismissed', 'escalated'],
  confirmed: ['archived'],
  dismissed: ['archived'],
  escalated: ['reviewing', 'confirmed', 'dismissed'],
};

// ========== Database ==========
let db = { sessions: [], events: [], auditLog: [] };

function loadDb() {
  try {
    if (existsSync(DB_FILE)) {
      db = JSON.parse(readFileSync(DB_FILE, 'utf-8'));
      if (!db.events) db.events = [];
      if (!db.sessions) db.sessions = [];
      if (!db.auditLog) db.auditLog = [];
      logger.info('DB', `Loaded: ${db.sessions.length} sessions, ${db.events.length} events, ${db.auditLog.length} audit entries`);
    }
  } catch (e) {
    logger.error('DB', 'Failed to load database, starting fresh', { error: e.message });
    db = { sessions: [], events: [], auditLog: [] };
  }
}

let saveTimer = null;
function saveDb() {
  // Debounce: batch rapid writes
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    } catch (e) {
      logger.error('DB', 'Save failed', { error: e.message });
    }
  }, 200);
}

// Force immediate save (for shutdown)
function saveDbSync() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  try {
    writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  } catch (e) {
    logger.error('DB', 'Sync save failed', { error: e.message });
  }
}

// ========== Backup ==========
let backupInterval = null;

function createBackup() {
  try {
    if (!existsSync(DB_FILE)) return;
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupFile = join(config.backupDir, `db-${ts}.json`);
    copyFileSync(DB_FILE, backupFile);
    logger.info('DB', `Backup created: db-${ts}.json`);

    // Cleanup old backups
    const files = readdirSync(config.backupDir)
      .filter(f => f.startsWith('db-') && f.endsWith('.json'))
      .sort()
      .reverse();
    for (const old of files.slice(config.maxBackups)) {
      unlinkSync(join(config.backupDir, old));
      logger.debug('DB', `Removed old backup: ${old}`);
    }
  } catch (e) {
    logger.error('DB', 'Backup failed', { error: e.message });
  }
}

function startBackupSchedule() {
  createBackup(); // immediate backup on start
  backupInterval = setInterval(createBackup, config.backupIntervalMinutes * 60 * 1000);
}

function stopBackupSchedule() {
  if (backupInterval) { clearInterval(backupInterval); backupInterval = null; }
}

// ========== Audit Log ==========
function addAuditLog(action, eventId, operator, details) {
  db.auditLog.unshift({
    id: randomUUID(),
    action,
    eventId,
    operator: operator || 'system',
    timestamp: new Date().toISOString(),
    details: details || '',
  });
  if (db.auditLog.length > config.maxAuditLog) db.auditLog = db.auditLog.slice(0, config.maxAuditLog);
}

// ========== Event CRUD ==========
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
    confidence: detection.confidence,
    context_before: detection.context_before,
    context_after: detection.context_after,
    rule_version: detection.rule_version,
    system_reasoning: detection.system_reasoning,
    alert_action: 'notify_admin',
    status: 'new',
    review: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  db.events.unshift(event);
  if (db.events.length > config.maxEvents) db.events = db.events.slice(0, config.maxEvents);
  addAuditLog('event_created', event.id, 'system', `Auto-detected ${event.label_primary} (${event.severity})`);
  saveDb();
  return event;
}

function getEvent(id) {
  return db.events.find(e => e.id === id) || null;
}

function getEvents({ page = 1, limit = 20, status, label, counselor } = {}) {
  let filtered = db.events;
  if (status) filtered = filtered.filter(e => e.status === status);
  if (label) filtered = filtered.filter(e => e.label_primary === label);
  if (counselor) filtered = filtered.filter(e => e.counselor_name === counselor);
  const total = filtered.length;
  limit = Math.min(limit, 100);
  const items = filtered.slice((page - 1) * limit, page * limit);
  return { total, page, limit, totalPages: Math.ceil(total / limit), items };
}

function canTransition(from, to) {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

function updateEventStatus(id, newStatus, operator) {
  const event = getEvent(id);
  if (!event) return { error: 'Event not found', code: 404 };
  if (!canTransition(event.status, newStatus)) {
    return { error: `Cannot transition from ${event.status} to ${newStatus}`, code: 400 };
  }
  const old = event.status;
  event.status = newStatus;
  event.updated_at = new Date().toISOString();
  addAuditLog('status_change', id, operator || 'admin', `${old} -> ${newStatus}`);
  saveDb();
  return { event };
}

function reviewEvent(id, body) {
  const event = getEvent(id);
  if (!event) return { error: 'Event not found', code: 404 };

  const { reviewer, verdict, final_label, final_severity, is_false_positive, notes, action, target_status } = body;
  if (!reviewer) return { error: 'Reviewer is required', code: 400 };

  let newStatus = target_status;
  if (!newStatus) {
    if (verdict === 'confirmed') newStatus = 'confirmed';
    else if (verdict === 'dismissed' || is_false_positive) newStatus = 'dismissed';
    else if (verdict === 'escalated') newStatus = 'escalated';
    else newStatus = 'reviewing';
  }

  // Auto-advance through intermediate states
  if (event.status === 'new') {
    event.status = 'pending_review';
    addAuditLog('status_change', id, 'system', 'new -> pending_review (auto)');
  }
  if (event.status === 'pending_review' && ['reviewing', 'confirmed', 'dismissed'].includes(newStatus)) {
    event.status = 'reviewing';
    addAuditLog('status_change', id, reviewer, 'pending_review -> reviewing');
  }

  if (newStatus !== 'reviewing' && !canTransition(event.status, newStatus)) {
    return { error: `Cannot transition from ${event.status} to ${newStatus}`, code: 400 };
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
  return { event };
}

// ========== Session CRUD ==========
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
  if (db.sessions.length > config.maxSessions) db.sessions = db.sessions.slice(0, config.maxSessions);
  saveDb();
  return record;
}

function getSessions({ page = 1, limit = 20, counselor } = {}) {
  let filtered = db.sessions;
  if (counselor) filtered = filtered.filter(s => s.counselorName === counselor);
  const total = filtered.length;
  limit = Math.min(limit, 100);
  const items = filtered.slice((page - 1) * limit, page * limit).map(s => ({ ...s, transcript: undefined }));
  return { total, page, limit, totalPages: Math.ceil(total / limit), items };
}

function getSession(id) {
  const session = db.sessions.find(s => s.id === id);
  if (!session) return null;
  const events = db.events.filter(e => e.session_id === id);
  return { ...session, events };
}

function getCounselors() {
  return [...new Set(db.sessions.map(s => s.counselorName))];
}

// ========== Audit Log Query ==========
function getAuditLog({ page = 1, limit = 50 } = {}) {
  limit = Math.min(limit, 200);
  const total = db.auditLog.length;
  const items = db.auditLog.slice((page - 1) * limit, page * limit);
  return { total, page, limit, items };
}

// ========== Statistics ==========
function computeStats(activeSessions) {
  const sessions = db.sessions;
  const events = db.events;
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const weekAgo = new Date(now - 7 * 86400000);

  const todaySessions = sessions.filter(s => s.startTime.slice(0, 10) === todayStr);
  const weekSessions = sessions.filter(s => new Date(s.startTime) >= weekAgo);

  const statusCounts = { new: 0, pending_review: 0, reviewing: 0, confirmed: 0, dismissed: 0, escalated: 0, archived: 0 };
  events.forEach(e => { statusCounts[e.status] = (statusCounts[e.status] || 0) + 1; });

  const labelCounts = {};
  events.forEach(e => { labelCounts[e.label_primary] = (labelCounts[e.label_primary] || 0) + 1; });

  const todayEvents = events.filter(e => e.created_at.slice(0, 10) === todayStr);
  const weekEvents = events.filter(e => new Date(e.created_at) >= weekAgo);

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

  const dailyTrend = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 86400000);
    const ds = d.toISOString().slice(0, 10);
    dailyTrend.push({
      date: ds,
      sessions: sessions.filter(s => s.startTime.slice(0, 10) === ds).length,
      events: events.filter(e => e.created_at.slice(0, 10) === ds).length,
      labels: events.filter(e => e.created_at.slice(0, 10) === ds).reduce((acc, e) => { acc[e.label_primary] = (acc[e.label_primary] || 0) + 1; return acc; }, {}),
    });
  }

  return {
    overview: {
      totalSessions: sessions.length,
      todaySessions: todaySessions.length,
      weekSessions: weekSessions.length,
      activeSessions: activeSessions?.size || 0,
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
    ruleVersion: 'P0-V1.0',
    p0Labels: import('./rules.mjs').then(m => m.P0_LABELS),
  };
}

// Initialize
loadDb();

export {
  db,
  saveDbSync,
  addAuditLog,
  createEvent,
  getEvent,
  getEvents,
  canTransition,
  updateEventStatus,
  reviewEvent,
  archiveSession,
  getSessions,
  getSession,
  getCounselors,
  getAuditLog,
  computeStats,
  startBackupSchedule,
  stopBackupSchedule,
};
