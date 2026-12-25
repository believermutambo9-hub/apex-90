import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

function getAllowedAdminEmails(): Set<string> {
  const raw = String(process.env.ADMIN_EMAILS || '').trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

function shouldCheckRevokedTokens(): boolean {
  return String(process.env.FIREBASE_CHECK_REVOKED || '').trim().toLowerCase() === 'true';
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

function classifyAuthError(error: unknown): { code: string; message: string } {
  const rawCode =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  if (rawCode === 'auth/id-token-expired') {
    return {
      code: 'token_expired',
      message: 'Unauthorized: Session token has expired. Please sign in again.',
    };
  }
  if (rawCode === 'auth/id-token-revoked') {
    return {
      code: 'token_revoked',
      message: 'Unauthorized: Session token has been revoked. Please sign in again.',
    };
  }
  return {
    code: 'invalid_token',
    message: 'Unauthorized: Invalid authentication token.',
  };
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  return token || null;
}

async function verifyIdToken(token: string): Promise<DecodedIdToken> {
  return adminAuth.verifyIdToken(token, shouldCheckRevokedTokens());
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Missing token', code: 'missing_token' });
  }

  try {
    req.user = await verifyIdToken(token);
    return next();
  } catch (error) {
    const authErr = classifyAuthError(error);
    console.warn(`Firebase ID token verification failed (${authErr.code})`);
    return res.status(401).json({ error: authErr.message, code: authErr.code });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) => {
  const token = extractBearerToken(req);
  if (!token) return next();
  try {
    req.user = await verifyIdToken(token);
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
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized: Admin authentication required.',
      code: 'missing_token',
    });
  }

  try {
    const decodedToken = await verifyIdToken(token);
    req.user = decodedToken;
    if (!isAdminUser(decodedToken)) {
      return res.status(403).json({
        error: 'Forbidden: Authorized administrator access required.',
        code: 'forbidden',
      });
    }
    return next();
  } catch (error) {
    const authErr = classifyAuthError(error);
    console.warn(`Admin Firebase ID token verification failed (${authErr.code})`);
    return res.status(401).json({ error: authErr.message, code: authErr.code });
  }
};
