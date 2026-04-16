// ========== Admin Authentication ==========
// Simple token-based auth for admin endpoints

import { createHmac, randomBytes } from 'crypto';
import { config } from './config.mjs';
import { logger } from './logger.mjs';

// Active tokens: token -> { createdAt, expiresAt }
const activeTokens = new Map();

function generateToken() {
  const raw = randomBytes(32).toString('hex');
  const token = createHmac('sha256', config.adminTokenSecret).update(raw).digest('hex');
  const now = Date.now();
  activeTokens.set(token, {
    createdAt: now,
    expiresAt: now + config.tokenExpireHours * 3600 * 1000,
  });
  return token;
}

function validateToken(token) {
  if (!token) return false;
  const info = activeTokens.get(token);
  if (!info) return false;
  if (Date.now() > info.expiresAt) {
    activeTokens.delete(token);
    return false;
  }
  return true;
}

function revokeToken(token) {
  activeTokens.delete(token);
}

/**
 * Login with password, returns token
 */
export function login(password) {
  if (password !== config.adminPassword) {
    logger.warn('AUTH', 'Failed login attempt');
    return null;
  }
  const token = generateToken();
  logger.info('AUTH', 'Admin logged in');
  return token;
}

/**
 * Logout - revoke token
 */
export function logout(token) {
  revokeToken(token);
  logger.info('AUTH', 'Admin logged out');
}

/**
 * Check if request is authenticated
 * Returns true if valid, false otherwise
 */
export function isAuthenticated(req) {
  // Check Authorization header: Bearer <token>
  const authHeader = req.headers['authorization'];
  if (authHeader) {
    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer') {
      return validateToken(parts[1]);
    }
  }
  // Check query parameter (for WebSocket)
  const url = new URL(req.url, 'http://localhost');
  const tokenParam = url.searchParams.get('token');
  if (tokenParam) return validateToken(tokenParam);

  return false;
}

/**
 * Extract token from request
 */
export function getTokenFromRequest(req) {
  const authHeader = req.headers['authorization'];
  if (authHeader) {
    const parts = authHeader.split(' ');
    if (parts.length === 2 && parts[0] === 'Bearer') return parts[1];
  }
  const url = new URL(req.url, 'http://localhost');
  return url.searchParams.get('token');
}

// Cleanup expired tokens every 30 minutes
setInterval(() => {
  const now = Date.now();
  for (const [token, info] of activeTokens.entries()) {
    if (now > info.expiresAt) activeTokens.delete(token);
  }
}, 30 * 60 * 1000);
