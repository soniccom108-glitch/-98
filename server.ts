import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { requireAuth, requireOwner, type AuthRequest } from './src/middleware/auth.ts';
import {
  getAppSettingsRow,
  getLatestSubscriptionForUser,
  updateUserProfile,
} from './src/db/users.ts';
import {
  adminActivateSubscription,
  adminCancelSubscription,
  adminListAccounts,
  adminListActivityLogs,
  adminListSubscriptionHistory,
  adminUpdateSupportPhone,
  applySyncAndFetchSnapshot,
  createCloudBackupRow,
  getCloudBackupRowById,
  listCloudBackupRows,
  OFFICIAL_PLAN_CONFIG,
  type SyncQueuePayloadItem,
} from './src/db/ledger.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));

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

// Current authenticated user profile, subscription, and support phone
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const [subscription, settings] = await Promise.all([
      getLatestSubscriptionForUser(user.id),
      getAppSettingsRow(),
    ]);
    res.json({
      user: {
        id: String(user.id),
        uid: user.uid,
        email: user.email,
        storeName: user.storeName,
        ownerName: user.ownerName,
        phone: user.phone,
        role: user.role === 'owner' ? 'owner' : 'merchant',
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
      subscription: subscription
        ? {
            id: subscription.id,
            plan: subscription.plan,
            priceUsd: Number(subscription.priceUsd),
            status: subscription.status,
            startsAt: subscription.startsAt.toISOString(),
            expiresAt: subscription.expiresAt ? subscription.expiresAt.toISOString() : null,
          }
        : null,
      supportPhone: settings.supportPhone,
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
    });
    res.json({
      user: {
        id: String(updated.id),
        uid: updated.uid,
        email: updated.email,
        storeName: updated.storeName,
        ownerName: updated.ownerName,
        phone: updated.phone,
        role: updated.role === 'owner' ? 'owner' : 'merchant',
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Failed to update /api/me:', error);
    res.status(500).json({ error: 'تعذر تحديث بيانات المتجر.' });
  }
});

// Cloud synchronization endpoint (last-write-wins + tombstones, strictly scoped to req.dbUser)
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
