// ========== Logger ==========
// Structured logging with levels and request tracking

import { config } from './config.mjs';

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const currentLevel = LEVELS[config.logLevel] ?? 1;

function formatTime() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function log(level, tag, message, extra) {
  if (LEVELS[level] < currentLevel) return;
  const prefix = `[${formatTime()}] [${level.toUpperCase()}] [${tag}]`;
  const extraStr = extra ? ' ' + JSON.stringify(extra) : '';
  console.log(`${prefix} ${message}${extraStr}`);
}

export const logger = {
  debug: (tag, msg, extra) => log('debug', tag, msg, extra),
  info:  (tag, msg, extra) => log('info', tag, msg, extra),
  warn:  (tag, msg, extra) => log('warn', tag, msg, extra),
  error: (tag, msg, extra) => log('error', tag, msg, extra),

  // HTTP request logger
  request(req, res, duration) {
    const url = req.url.split('?')[0];
    if (url === '/api/health') return; // skip health checks
    log('info', 'HTTP', `${req.method} ${url} ${res.statusCode} ${duration}ms`);
  },
};
