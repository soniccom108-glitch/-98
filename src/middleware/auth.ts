import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { findValidSessionByTokenHash, getOrCreateUser } from '../db/users.ts';
import type { UserRow } from '../db/schema.ts';
import {
  SESSION_COOKIE_NAME,
  isCsrfSafeRequest,
  readCookie,
  sha256Hex,
} from '../lib/serverAuth.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: UserRow;
  sessionId?: string;
  authMethod?: 'google' | 'session';
}

function isJwtShape(token: string): boolean {
  const parts = token.split('.');
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

/**
 * Unified auth middleware:
 * 1) Supports HttpOnly session cookies for direct email/password logins (CSRF-checked on mutations)
 * 2) Supports Authorization: Bearer <idToken> for Google/Firebase accounts
 * 3) Supports Authorization: Bearer <opaqueSessionToken> for native Android/Windows cross-origin clients
 */
export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'رمز الجلسة مفقود.' });
      return;
    }

    if (isJwtShape(token)) {
      let decoded: DecodedIdToken;
      try {
        decoded = await adminAuth.verifyIdToken(token);
      } catch (error) {
        console.error('Error verifying Firebase ID token:', error);
        res.status(401).json({ error: 'انتهت صلاحية الجلسة أو أنها غير صالحة.' });
        return;
      }

      try {
        const dbUser = await getOrCreateUser({
          uid: decoded.uid,
          email: decoded.email || `${decoded.uid}@dinati.local`,
          emailVerified: Boolean(decoded.email_verified),
          displayName: decoded.name,
        });
        req.user = decoded;
        req.dbUser = dbUser;
        req.authMethod = 'google';
        next();
        return;
      } catch (error) {
        console.error('Failed to sync Google user with DB:', error);
        res.status(503).json({ error: 'تعذر الوصول إلى قاعدة البيانات حالياً.' });
        return;
      }
    }

    // Opaque session token (native Android/Windows cross-origin Bearer session)
    try {
      const hit = await findValidSessionByTokenHash(sha256Hex(token));
      if (!hit) {
        res.status(401).json({ error: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.' });
        return;
      }
      req.dbUser = hit.user;
      req.sessionId = hit.sessionId;
      req.authMethod = 'session';
      next();
      return;
    } catch (error) {
      console.error('Failed to verify bearer session:', error);
      res.status(503).json({ error: 'تعذر الوصول إلى قاعدة البيانات حالياً.' });
      return;
    }
  }

  // Cookie-authenticated session (direct email/password login on web/PWA)
  const cookieToken = readCookie(req, SESSION_COOKIE_NAME);
  if (!cookieToken) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
    return;
  }

  if (!isCsrfSafeRequest(req)) {
    res.status(403).json({ error: 'تم رفض الطلب لأسباب أمنية.' });
    return;
  }

  try {
    const hit = await findValidSessionByTokenHash(sha256Hex(cookieToken));
    if (!hit) {
      res.status(401).json({ error: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.' });
      return;
    }
    req.dbUser = hit.user;
    req.sessionId = hit.sessionId;
    req.authMethod = 'session';
    next();
  } catch (error) {
    console.error('Failed to verify cookie session:', error);
    res.status(503).json({ error: 'تعذر الوصول إلى قاعدة البيانات حالياً.' });
  }
};

export const requireOwner = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.dbUser || req.dbUser.role !== 'owner') {
    res.status(403).json({ error: 'وصول مرفوض — صلاحية المالك مطلوبة.' });
    return;
  }
  next();
};
