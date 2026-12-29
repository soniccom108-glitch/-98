import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { requireAuth, requireOwner, type AuthRequest } from './src/middleware/auth.ts';
import {
  createSessionRow,
  findUserByEmail,
  getAppSettingsRow,
  getLatestSubscriptionForUser,
  listActiveSessionsForUser,
  registerEmailUser,
  revokeOtherSessionsForUser,
  revokeSessionById,
  revokeSessionByTokenHash,
  updateUserPassword,
  updateUserProfile,
  updateUserRecoveryCodeHash,
} from './src/db/users.ts';
import {
  adminActivateSubscription,
  adminCancelSubscription,
  adminIssueRecoveryCode,
  adminListAccounts,
  adminListActivityLogs,
  adminListSubscriptionHistory,
  adminUpdateSupportPhone,
  applySyncAndFetchSnapshot,
  createCloudBackupRow,
  getCloudBackupRowById,
  listCloudBackupRows,
  listTransactionAuditLogs,
  OFFICIAL_PLAN_CONFIG,
  type SyncQueuePayloadItem,
} from './src/db/ledger.ts';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  generateOpaqueSessionToken,
  generateRecoveryCode,
  hashPasswordScrypt,
  isAllowedNativeOrigin,
  normalizeRecoveryCode,
  readCookie,
  setSessionCookie,
  sha256Hex,
  timingSafeHashEquals,
  verifyPasswordScrypt,
} from './src/lib/serverAuth.ts';
import type { SubscriptionRow, UserRow } from './src/db/schema.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));

// Strict CORS only for explicit native Android/Windows app origins (never wildcard '*' with auth).
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isAllowedNativeOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-Dinati-Client'
    );
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function serializeUser(user: UserRow) {
  return {
    id: String(user.id),
    uid: user.uid,
    email: user.email,
    storeName: user.storeName,
    ownerName: user.ownerName,
    phone: user.phone,
    role: user.role === 'owner' ? 'owner' : 'merchant',
    authProvider:
      user.authProvider === 'email' || user.authProvider === 'both' ? user.authProvider : 'google',
    hasPassword: Boolean(user.passwordHash),
    hasRecoveryCode: Boolean(user.recoveryCodeHash),
    logoDataUrl: user.logoDataUrl || null,
    statementFooter: user.statementFooter || '',
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function serializeSubscription(sub: SubscriptionRow | null) {
  if (!sub) return null;
  return {
    id: sub.id,
    plan: sub.plan,
    priceUsd: Number(sub.priceUsd),
    status: sub.status,
    startsAt: sub.startsAt.toISOString(),
    expiresAt: sub.expiresAt ? sub.expiresAt.toISOString() : null,
  };
}

function isNativeClientRequest(req: Request): boolean {
  const hdr = req.headers['x-dinati-client'];
  return typeof hdr === 'string' && hdr.toLowerCase() === 'native';
}

// Public non-sensitive app settings (support WhatsApp phone & version)
app.get('/api/public/settings', async (_req: Request, res: Response) => {
  try {
    const settings = await getAppSettingsRow();
    res.json({
      supportPhone: settings.supportPhone,
      appVersion: settings.appVersion,
    });
  } catch (error) {
    console.error('Failed to fetch public settings:', error);
    res.status(503).json({ error: 'تعذر تحميل إعدادات التطبيق.' });
  }
});

// Direct Email + Password Auth (works reliably everywhere without third-party auth blocking)
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const storeName = typeof body.storeName === 'string' ? body.storeName.trim() : '';
    const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';

    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'أدخل بريداً إلكترونياً صالحاً.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' });
      return;
    }
    if (!storeName) {
      res.status(400).json({ error: 'يرجى إدخال اسم المتجر.' });
      return;
    }

    const passwordHash = await hashPasswordScrypt(password);
    const recoveryCode = generateRecoveryCode();
    const recoveryCodeHash = sha256Hex(recoveryCode);

    const reg = await registerEmailUser({
      email,
      passwordHash,
      recoveryCodeHash,
      storeName,
      ownerName,
      phone,
    });

    if (reg.conflict) {
      res.status(409).json({
        error: 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.',
      });
      return;
    }

    const sessionToken = generateOpaqueSessionToken();
    const session = await createSessionRow({
      userId: reg.user.id,
      tokenHash: sha256Hex(sessionToken),
      userAgent: String(req.headers['user-agent'] || ''),
    });

    setSessionCookie(res, sessionToken);

    const [subscription, settings] = await Promise.all([
      getLatestSubscriptionForUser(reg.user.id),
      getAppSettingsRow(),
    ]);

    res.status(201).json({
      user: serializeUser(reg.user),
      subscription: serializeSubscription(subscription),
      supportPhone: settings.supportPhone,
      recoveryCode,
      currentSessionId: session.id,
      ...(isNativeClientRequest(req) ? { sessionToken } : {}),
    });
  } catch (error) {
    console.error('Direct email register failed:', error);
    res.status(500).json({ error: 'تعذر إنشاء الحساب حالياً.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!EMAIL_RE.test(email) || !password) {
      res.status(400).json({ error: 'أدخل البريد الإلكتروني وكلمة المرور.' });
      return;
    }

    const user = await findUserByEmail(email);
    if (!user || !user.passwordHash) {
      if (user && !user.passwordHash) {
        res.status(401).json({
          error:
            'هذا الحساب مسجل عبر Google فقط. ادخل بحساب Google ثم عيّن كلمة مرور من قسم الحساب والأجهزة.',
        });
        return;
      }
      res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
      return;
    }

    const valid = await verifyPasswordScrypt(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
      return;
    }

    const sessionToken = generateOpaqueSessionToken();
    const session = await createSessionRow({
      userId: user.id,
      tokenHash: sha256Hex(sessionToken),
      userAgent: String(req.headers['user-agent'] || ''),
    });

    setSessionCookie(res, sessionToken);

    const [subscription, settings] = await Promise.all([
      getLatestSubscriptionForUser(user.id),
      getAppSettingsRow(),
    ]);

    res.json({
      user: serializeUser(user),
      subscription: serializeSubscription(subscription),
      supportPhone: settings.supportPhone,
      currentSessionId: session.id,
      ...(isNativeClientRequest(req) ? { sessionToken } : {}),
    });
  } catch (error) {
    console.error('Direct email login failed:', error);
    res.status(500).json({ error: 'تعذر تسجيل الدخول حالياً.' });
  }
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token && !token.includes('.')) {
        await revokeSessionByTokenHash(sha256Hex(token));
      }
    }
    const cookieToken = readCookie(req, SESSION_COOKIE_NAME);
    if (cookieToken) {
      await revokeSessionByTokenHash(sha256Hex(cookieToken));
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout error:', error);
    clearSessionCookie(res);
    res.json({ ok: true });
  }
});

app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const recoveryCode =
      typeof body.recoveryCode === 'string' ? normalizeRecoveryCode(body.recoveryCode) : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!EMAIL_RE.test(email) || !recoveryCode || newPassword.length < 6) {
      res.status(400).json({
        error: 'أدخل البريد الإلكتروني ورمز الاستعادة وكلمة مرور جديدة من 6 أحرف على الأقل.',
      });
      return;
    }

    const user = await findUserByEmail(email);
    if (!user || !user.recoveryCodeHash) {
      res.status(401).json({ error: 'بيانات الاستعادة غير صحيحة أو لا يوجد رمز مفعّل لهذا الحساب.' });
      return;
    }

    const candidateHash = sha256Hex(recoveryCode);
    if (!timingSafeHashEquals(candidateHash, user.recoveryCodeHash)) {
      res.status(401).json({ error: 'رمز الاستعادة غير صحيح. تأكد منه أو اطلب رمزاً جديداً من الإدارة.' });
      return;
    }

    const passwordHash = await hashPasswordScrypt(newPassword);
    const nextRecoveryCode = generateRecoveryCode();
    const nextRecoveryHash = sha256Hex(nextRecoveryCode);

    const updatedUser = await updateUserPassword({
      userId: user.id,
      passwordHash,
      recoveryCodeHash: nextRecoveryHash,
    });

    // Security hardening: revoke all prior device sessions after password reset.
    await revokeOtherSessionsForUser(user.id);

    const sessionToken = generateOpaqueSessionToken();
    const session = await createSessionRow({
      userId: user.id,
      tokenHash: sha256Hex(sessionToken),
      userAgent: String(req.headers['user-agent'] || ''),
    });
    setSessionCookie(res, sessionToken);

    const [subscription, settings] = await Promise.all([
      getLatestSubscriptionForUser(user.id),
      getAppSettingsRow(),
    ]);

    res.json({
      user: serializeUser(updatedUser),
      subscription: serializeSubscription(subscription),
      supportPhone: settings.supportPhone,
      recoveryCode: nextRecoveryCode,
      currentSessionId: session.id,
      ...(isNativeClientRequest(req) ? { sessionToken } : {}),
    });
  } catch (error) {
    console.error('Password reset failed:', error);
    res.status(500).json({ error: 'تعذر إعادة تعيين كلمة المرور.' });
  }
});

// Current authenticated user profile, subscription, and support phone
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const [subscription, settings] = await Promise.all([
      getLatestSubscriptionForUser(user.id),
      getAppSettingsRow(),
    ]);
    res.json({
      user: serializeUser(user),
      subscription: serializeSubscription(subscription),
      supportPhone: settings.supportPhone,
      currentSessionId: req.sessionId || null,
    });
  } catch (error) {
    console.error('Failed to load /api/me:', error);
    res.status(500).json({ error: 'تعذر تحميل بيانات الحساب.' });
  }
});

app.put('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const updated = await updateUserProfile(user.id, {
      storeName: typeof body.storeName === 'string' ? body.storeName : undefined,
      ownerName: typeof body.ownerName === 'string' ? body.ownerName : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      defaultCurrencyCode:
        typeof body.defaultCurrencyCode === 'string' ? body.defaultCurrencyCode : undefined,
      logoDataUrl:
        body.logoDataUrl === null
          ? null
          : typeof body.logoDataUrl === 'string'
            ? body.logoDataUrl
            : undefined,
      statementFooter:
        typeof body.statementFooter === 'string' ? body.statementFooter : undefined,
    });
    res.json({ user: serializeUser(updated) });
  } catch (error) {
    console.error('Failed to update /api/me:', error);
    res.status(500).json({ error: 'تعذر تحديث بيانات المتجر.' });
  }
});

// Transaction Audit Trail scoped strictly to the signed-in store
app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const limit = Number(req.query['limit'] || 150);
    const logs = await listTransactionAuditLogs(req.dbUser!.id, Number.isFinite(limit) ? limit : 150);
    res.json({ logs });
  } catch (error) {
    console.error('Failed to load audit logs:', error);
    res.status(500).json({ error: 'تعذر تحميل سجل تعديلات الحركات.' });
  }
});

// Set or change password for the current authenticated account (allows Google users to add direct email login)
app.post('/api/me/password', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const revokeOthers = Boolean(body.revokeOthers);

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.' });
      return;
    }

    if (user.passwordHash) {
      const ok = await verifyPasswordScrypt(currentPassword, user.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
        return;
      }
    }

    const passwordHash = await hashPasswordScrypt(newPassword);
    const shouldIssueRecovery = !user.recoveryCodeHash;
    const recoveryCode = shouldIssueRecovery ? generateRecoveryCode() : undefined;

    const updated = await updateUserPassword({
      userId: user.id,
      passwordHash,
      recoveryCodeHash: recoveryCode ? sha256Hex(recoveryCode) : undefined,
    });

    if (revokeOthers) {
      await revokeOtherSessionsForUser(user.id, req.sessionId);
    }

    res.json({
      ok: true,
      user: serializeUser(updated),
      ...(recoveryCode ? { recoveryCode } : {}),
    });
  } catch (error) {
    console.error('Failed to update password:', error);
    res.status(500).json({ error: 'تعذر تحديث كلمة المرور.' });
  }
});

// Regenerate a one-time recovery code while authenticated
app.post('/api/me/recovery-code', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const recoveryCode = generateRecoveryCode();
    await updateUserRecoveryCodeHash(user.id, sha256Hex(recoveryCode));
    res.json({ ok: true, recoveryCode });
  } catch (error) {
    console.error('Failed to regenerate recovery code:', error);
    res.status(500).json({ error: 'تعذر توليد رمز استعادة جديد.' });
  }
});

// Device / Session management
app.get('/api/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const sessions = await listActiveSessionsForUser(req.dbUser!.id, req.sessionId);
    res.json({ sessions });
  } catch (error) {
    console.error('Failed to list sessions:', error);
    res.status(500).json({ error: 'تعذر تحميل الأجهزة النشطة.' });
  }
});

app.delete('/api/sessions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const sessionId = String(req.params['id'] || '').trim();
    if (!sessionId) {
      res.status(400).json({ error: 'معرّف الجلسة غير صالح.' });
      return;
    }
    const revoked = await revokeSessionById(req.dbUser!.id, sessionId);
    if (!revoked) {
      res.status(404).json({ error: 'الجلسة غير موجودة.' });
      return;
    }
    if (req.sessionId && sessionId === req.sessionId) {
      clearSessionCookie(res);
    }
    res.json({ ok: true, revokedCurrent: Boolean(req.sessionId && sessionId === req.sessionId) });
  } catch (error) {
    console.error('Failed to revoke session:', error);
    res.status(500).json({ error: 'تعذر إنهاء الجلسة.' });
  }
});

app.post('/api/sessions/revoke-others', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const count = await revokeOtherSessionsForUser(req.dbUser!.id, req.sessionId);
    res.json({ ok: true, revokedCount: count });
  } catch (error) {
    console.error('Failed to revoke other sessions:', error);
    res.status(500).json({ error: 'تعذر إنهاء الجلسات الأخرى.' });
  }
});

// Cloud synchronization endpoint (last-write-wins + tombstones + automatic daily cloud backup)
app.post('/api/sync', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const safeItems: SyncQueuePayloadItem[] = rawItems
      .filter(
        (item: unknown): item is SyncQueuePayloadItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          ['profile', 'currency', 'customer', 'transaction'].includes(
            String((item as SyncQueuePayloadItem).entity)
          ) &&
          ['upsert', 'delete'].includes(String((item as SyncQueuePayloadItem).operation)) &&
          typeof (item as SyncQueuePayloadItem).entityId === 'string'
      )
      .slice(0, 1000);

    const snapshot = await applySyncAndFetchSnapshot(user, safeItems);
    res.json(snapshot);
  } catch (error) {
    console.error('Failed to sync ledger:', error);
    res.status(500).json({ error: 'تعذر إتمام المزامنة السحابية.' });
  }
});

// Cloud backups
app.get('/api/backups', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const backups = await listCloudBackupRows(req.dbUser!.id);
    res.json({ backups });
  } catch (error) {
    console.error('Failed to list backups:', error);
    res.status(500).json({ error: 'تعذر تحميل قائمة النسخ الاحتياطية.' });
  }
});

app.post('/api/backups', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const label = typeof body.label === 'string' ? body.label : 'نسخة سحابية يدوية';
    const payload = body.payload as Record<string, unknown> | undefined;
    if (
      !payload ||
      !Array.isArray(payload.customers) ||
      !Array.isArray(payload.transactions) ||
      !Array.isArray(payload.currencies)
    ) {
      res.status(400).json({ error: 'بيانات النسخة الاحتياطية غير صالحة.' });
      return;
    }

    const backup = await createCloudBackupRow({
      userId: req.dbUser!.id,
      label,
      payload: {
        customers: payload.customers,
        transactions: payload.transactions,
        currencies: payload.currencies,
      },
    });
    res.status(201).json({ backup });
  } catch (error) {
    console.error('Failed to create backup:', error);
    res.status(500).json({ error: 'تعذر حفظ النسخة الاحتياطية.' });
  }
});

app.get('/api/backups/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const backupId = String(req.params['id'] || '').trim();
    if (!backupId) {
      res.status(400).json({ error: 'معرّف النسخة غير صالح.' });
      return;
    }
    const row = await getCloudBackupRowById(req.dbUser!.id, backupId);
    if (!row) {
      res.status(404).json({ error: 'لم يتم العثور على النسخة المطلوبة.' });
      return;
    }
    res.json({ payload: row.payload });
  } catch (error) {
    console.error('Failed to fetch backup:', error);
    res.status(500).json({ error: 'تعذر قراءة النسخة الاحتياطية.' });
  }
});

// Owner Admin Center routes (strictly enforced server-side)
app.get('/api/admin/accounts', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  try {
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : '';
    const accounts = await adminListAccounts(search);
    res.json({ accounts });
  } catch (error) {
    console.error('Failed to list admin accounts:', error);
    res.status(500).json({ error: 'تعذر تحميل قائمة الحسابات.' });
  }
});

app.post(
  '/api/admin/users/:id/recovery-code',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response) => {
    try {
      const targetUserId = Number(req.params['id']);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'معرّف الحساب غير صالح.' });
        return;
      }
      const result = await adminIssueRecoveryCode({
        actor: req.dbUser!,
        targetUserId,
      });
      if (result.notFound) {
        res.status(404).json({ error: 'الحساب غير موجود.' });
        return;
      }
      res.json({
        ok: true,
        recoveryCode: result.recoveryCode,
        storeName: result.storeName,
        email: result.email,
      });
    } catch (error) {
      console.error('Failed to issue recovery code:', error);
      res.status(500).json({ error: 'تعذر إصدار رمز استعادة.' });
    }
  }
);

app.post(
  '/api/admin/subscriptions/activate',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const targetUserId = Number(body.targetUserId);
      const plan = String(body.plan || '') as keyof typeof OFFICIAL_PLAN_CONFIG;
      const notes = typeof body.notes === 'string' ? body.notes : '';

      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'معرّف الحساب غير صالح.' });
        return;
      }
      if (!(plan in OFFICIAL_PLAN_CONFIG)) {
        res.status(400).json({ error: 'الباقة المحددة غير صالحة.' });
        return;
      }

      const result = await adminActivateSubscription({
        actor: req.dbUser!,
        targetUserId,
        plan,
        notes,
      });
      if (result.notFound) {
        res.status(404).json({ error: 'الحساب غير موجود.' });
        return;
      }
      res.json({ ok: true, subscriptionId: result.subscriptionId });
    } catch (error) {
      console.error('Failed to activate subscription:', error);
      res.status(500).json({ error: 'تعذر تفعيل الاشتراك.' });
    }
  }
);

app.post(
  '/api/admin/subscriptions/:id/cancel',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response) => {
    try {
      const subId = String(req.params['id'] || '').trim();
      const notes = typeof req.body?.notes === 'string' ? req.body.notes : '';
      if (!subId) {
        res.status(400).json({ error: 'معرّف الاشتراك غير صالح.' });
        return;
      }
      const result = await adminCancelSubscription({
        actor: req.dbUser!,
        subscriptionId: subId,
        notes,
      });
      if (result.notFound) {
        res.status(404).json({ error: 'الاشتراك غير موجود.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to cancel subscription:', error);
      res.status(500).json({ error: 'تعذر إلغاء الاشتراك.' });
    }
  }
);

app.get(
  '/api/admin/subscriptions/history',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response) => {
    try {
      const userIdParam = req.query['userId'];
      const parsedUserId =
        typeof userIdParam === 'string' && userIdParam.trim() ? Number(userIdParam) : undefined;
      const history = await adminListSubscriptionHistory(
        parsedUserId && Number.isInteger(parsedUserId) ? parsedUserId : undefined
      );
      res.json({ history });
    } catch (error) {
      console.error('Failed to list subscription history:', error);
      res.status(500).json({ error: 'تعذر تحميل سجل الاشتراكات.' });
    }
  }
);

app.get('/api/admin/logs', requireAuth, requireOwner, async (req: AuthRequest, res: Response) => {
  try {
    const limit = Number(req.query['limit'] || 100);
    const logs = await adminListActivityLogs(Number.isFinite(limit) ? limit : 100);
    res.json({ logs });
  } catch (error) {
    console.error('Failed to list admin logs:', error);
    res.status(500).json({ error: 'تعذر تحميل سجل النشاط.' });
  }
});

app.put(
  '/api/admin/settings',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response) => {
    try {
      const supportPhone = typeof req.body?.supportPhone === 'string' ? req.body.supportPhone : '';
      const saved = await adminUpdateSupportPhone(req.dbUser!, supportPhone);
      res.json({ ok: true, supportPhone: saved });
    } catch (error) {
      console.error('Failed to update admin settings:', error);
      res.status(500).json({ error: 'تعذر حفظ رقم التواصل.' });
    }
  }
);

// Reject unknown API routes with clean JSON 404
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'المسار المطلوب غير موجود.' });
});

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dinati 2.0 server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
