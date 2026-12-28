import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import type { UserRow } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: UserRow;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'رمز الجلسة مفقود.' });
    return;
  }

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
    next();
  } catch (error) {
    console.error('Failed to sync authenticated user with DB:', error);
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
