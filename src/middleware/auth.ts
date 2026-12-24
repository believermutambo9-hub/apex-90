import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const DEFAULT_ADMIN_EMAILS = ['believermutambo8@gmail.com'];

function getAllowedAdminEmails(): Set<string> {
  const raw = String(process.env.ADMIN_EMAILS || '').trim();
  const list = raw
    ? raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    : DEFAULT_ADMIN_EMAILS;
  return new Set(list);
}

export function isAdminUser(user?: DecodedIdToken | null): boolean {
  if (!user) return false;
  if (user.admin === true || (user as { role?: string }).role === 'admin') {
    return true;
  }
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return false;
  return user.email_verified === true && getAllowedAdminEmails().has(email);
}

async function verifyBearerToken(req: Request): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  return adminAuth.verifyIdToken(token);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    return next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const decoded = await verifyBearerToken(req);
    if (decoded) req.user = decoded;
  } catch {
    // Non-blocking: ignore invalid optional token
  }
  return next();
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Admin authentication required.' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
    req.user = decodedToken;
    if (!isAdminUser(decodedToken)) {
      return res.status(403).json({ error: 'Forbidden: Authorized administrator access required.' });
    }
    return next();
  } catch (error) {
    console.error('Error verifying admin Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
