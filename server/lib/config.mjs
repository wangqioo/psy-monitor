// ========== Configuration ==========
// Reads from .env file and environment variables

import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = join(__dirname, '..');

// Load .env file
const envPath = join(SERVER_ROOT, '.env');
if (existsSync(envPath)) {
  const lines = readFileSync(envPath, 'utf-8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

export const config = {
  port: parseInt(process.env.PORT || '3005'),
  host: process.env.HOST || '0.0.0.0',

  // Admin authentication
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  adminTokenSecret: process.env.ADMIN_TOKEN_SECRET || 'psy-monitor-secret-key',
  tokenExpireHours: parseInt(process.env.TOKEN_EXPIRE_HOURS || '24'),

  // Data
  dataDir: join(SERVER_ROOT, 'data'),
  backupDir: join(SERVER_ROOT, 'data', 'backups'),
  maxEvents: parseInt(process.env.MAX_EVENTS || '5000'),
  maxSessions: parseInt(process.env.MAX_SESSIONS || '1000'),
  maxAuditLog: parseInt(process.env.MAX_AUDIT_LOG || '10000'),

  // Backup
  backupIntervalMinutes: parseInt(process.env.BACKUP_INTERVAL_MINUTES || '60'),
  maxBackups: parseInt(process.env.MAX_BACKUPS || '48'),

  // Logging
  logLevel: process.env.LOG_LEVEL || 'info', // debug, info, warn, error

  // Server info
  serverRoot: SERVER_ROOT,
  version: '4.1.0',
};
