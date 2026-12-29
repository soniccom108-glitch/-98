import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  ImagePlus,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  MessageCircle,
  RefreshCw,
  Server,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  canUseCloudApi,
  changeServerPassword,
  fetchActiveSessions,
  getApiBaseUrl,
  isNativeRuntime,
  regenerateRecoveryCode,
  revokeOtherSessionsApi,
  revokeSessionByIdApi,
  saveApiBaseUrl,
  updateMeProfile,
} from '../lib/api';
import {
  downloadJsonFile,
  formatDateAr,
  normalizePhoneForWhatsApp,
} from '../lib/format';
import {
  clearPin,
  getPinConfig,
  savePin,
  verifyPin,
} from '../lib/pinLock';
import {
  LICENSE_PLANS,
  activateLicenseForStore,
  buildBackupPayload,
  getAccounts,
  getAdminSettings,
  getDaysRemaining,
  getPlanSpec,
  isLicenseActive,
  saveAccounts,
  validateBackupPayload,
} from '../lib/storage';
import {
  createCloudBackup,
  listCloudBackups,
  restoreCloudBackupById,
} from '../lib/sync';
import {
  CloudBackupSummary,
  StoreAccount,
  StoreLedgerData,
  UserSessionInfo,
} from '../types/dinati';

interface BackupViewProps {
  account: StoreAccount;
  data: StoreLedgerData;
  onRestoreData: (next: StoreLedgerData) => void;
  onAccountUpdated: (next: StoreAccount) => void;
  onForceLogout?: () => void;
  onLockNow?: () => void;
  onPinConfigChanged?: () => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  account,
  data,
  onRestoreData,
  onAccountUpdated,
  onForceLogout,
  onLockNow,
  onPinConfigChanged,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [restorePreview, setRestorePreview] = useState<StoreLedgerData | null>(null);
  const [restoreMsg, setRestoreMsg] = useState<{ok: boolean; text: string} | null>(null);

  const [cloudLabel, setCloudLabel] = useState('');
  const [cloudBackups, setCloudBackups] = useState<CloudBackupSummary[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<{ok: boolean; text: string} | null>(null);

  // Account profile, branding & password management
  const [storeNameInput, setStoreNameInput] = useState(account.storeName);
  const [ownerNameInput, setOwnerNameInput] = useState(account.ownerName);
  const [phoneInput, setPhoneInput] = useState(account.phone);
  const [statementFooterInput, setStatementFooterInput] = useState(account.statementFooter || '');
  const [logoPreview, setLogoPreview] = useState<string | null>(account.logoDataUrl || null);
  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ok: boolean; text: string} | null>(null);

  // Device PIN lock management
  const [pinEnabled, setPinEnabled] = useState(() => Boolean(getPinConfig(account.id)));
  const [pinCurrentInput, setPinCurrentInput] = useState('');
  const [pinNewInput, setPinNewInput] = useState('');
  const [pinMsg, setPinMsg] = useState<{ok: boolean; text: string} | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOthersOnPass, setRevokeOthersOnPass] = useState(true);
  const [passBusy, setPassBusy] = useState(false);
  const [passMsg, setPassMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [shownRecoveryCode, setShownRecoveryCode] = useState<string | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  // Active devices & sessions
  const [sessions, setSessions] = useState<UserSessionInfo[]>([]);
  const [sessionsBusy, setSessionsBusy] = useState(false);
  const [sessionsMsg, setSessionsMsg] = useState<{ok: boolean; text: string} | null>(null);

  // Server URL config for standalone Android / Windows builds
  const [serverOpen, setServerOpen] = useState(isNativeRuntime() && !getApiBaseUrl());
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl());
  const [serverUrlMsg, setServerUrlMsg] = useState<{ok: boolean; text: string} | null>(null);

  const [licenseInput, setLicenseInput] = useState('');
  const [licenseMsg, setLicenseMsg] = useState<{ok: boolean; text: string} | null>(null);

  const adminSettings = getAdminSettings();
  const supportPhone = normalizePhoneForWhatsApp(adminSettings.supportPhone);
  const planSpec = getPlanSpec(account.licensePlan);
  const daysLeft = getDaysRemaining(account.licenseExpiresAt, account.licensePlan);
  const activeSub = isLicenseActive(account);
  const cloudReady = canUseCloudApi() && account.authMode === 'cloud';

  useEffect(() => {
    setStoreNameInput(account.storeName);
    setOwnerNameInput(account.ownerName);
    setPhoneInput(account.phone);
    setStatementFooterInput(account.statementFooter || '');
    setLogoPreview(account.logoDataUrl || null);
    setPinEnabled(Boolean(getPinConfig(account.id)));
  }, [
    account.id,
    account.storeName,
    account.ownerName,
    account.phone,
    account.statementFooter,
    account.logoDataUrl,
  ]);

  const loadBackups = useCallback(async () => {
    if (!cloudReady) return;
    setCloudBusy(true);
    const res = await listCloudBackups(account);
    setCloudBusy(false);
    if (res.ok) {
      setCloudBackups(res.backups);
    } else if (res.error) {
      setCloudMsg({ok: false, text: res.error});
    }
  }, [cloudReady, account]);

  const loadSessions = useCallback(async () => {
    if (!cloudReady) return;
    setSessionsBusy(true);
    try {
      const list = await fetchActiveSessions();
      setSessions(list);
    } catch (err) {
      setSessionsMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر تحميل الأجهزة النشطة.',
      });
    } finally {
      setSessionsBusy(false);
    }
  }, [cloudReady]);

  useEffect(() => {
    void loadBackups();
    void loadSessions();
  }, [loadBackups, loadSessions]);

  const latestDailyBackup = cloudBackups.find((b) => b.kind === 'daily_auto') || null;

  const handleExport = () => {
    const payload = buildBackupPayload(account, data);
    downloadJsonFile(
      `dinati-v2-backup-${account.username}-${new Date().toISOString().slice(0, 10)}.json`,
      payload
    );
    setRestoreMsg({ok: true, text: 'تم تنزيل ملف النسخة الاحتياطية بنجاح.'});
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreMsg(null);
    setRestorePreview(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = validateBackupPayload(parsed);
      if (!res.valid || !res.data) {
        setRestoreMsg({ok: false, text: res.error || 'ملف غير صالح.'});
        return;
      }
      setRestorePreview(res.data);
    } catch {
      setRestoreMsg({ok: false, text: 'تعذر قراءة الملف. تأكد أنه بصيغة JSON سليمة.'});
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmRestore = () => {
    if (!restorePreview) return;
    onRestoreData(restorePreview);
    setRestorePreview(null);
    setRestoreMsg({ok: true, text: 'تمت استعادة البيانات بنجاح.'});
  };

  const handleCreateCloudBackup = async () => {
    setCloudBusy(true);
    setCloudMsg(null);
    const res = await createCloudBackup(
      account,
      data,
      cloudLabel || `نسخة ${new Date().toISOString().slice(0, 10)}`
    );
    setCloudBusy(false);
    if (!res.ok) {
      setCloudMsg({ok: false, text: res.error || 'تعذر رفع النسخة السحابية.'});
      return;
    }
    setCloudLabel('');
    setCloudMsg({ok: true, text: 'تم حفظ النسخة الاحتياطية في السحابة بأمان.'});
    await loadBackups();
  };

  const handleRestoreCloud = async (backupId: string) => {
    setCloudBusy(true);
    setCloudMsg(null);
    const res = await restoreCloudBackupById(account, backupId);
    setCloudBusy(false);
    if (!res.ok || !res.data) {
      setCloudMsg({ok: false, text: res.error || 'تعذرت الاستعادة من السحابة.'});
      return;
    }
    setRestorePreview(res.data);
    setCloudMsg({ok: true, text: 'تم تحميل النسخة السحابية للمعاينة — اضغط تأكيد الاستعادة.'});
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setProfileMsg({ok: false, text: 'يرجى اختيار صورة بصيغة PNG أو JPG أو WEBP.'});
      return;
    }
    try {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.src = objectUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('invalid image'));
      });
      URL.revokeObjectURL(objectUrl);

      const maxDim = 240;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      setLogoPreview(dataUrl);
      setProfileMsg({ok: true, text: 'تم تجهيز الشعار — اضغط «حفظ البيانات والشعار» لتثبيته.'});
    } catch {
      setProfileMsg({ok: false, text: 'تعذر قراءة الصورة. جرّب صورة أخرى.'});
    } finally {
      if (logoFileRef.current) logoFileRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeNameInput.trim()) {
      setProfileMsg({ok: false, text: 'يرجى إدخال اسم المتجر.'});
      return;
    }
    setProfileBusy(true);
    setProfileMsg(null);
    try {
      if (cloudReady) {
        const updated = await updateMeProfile({
          storeName: storeNameInput.trim(),
          ownerName: ownerNameInput.trim(),
          phone: phoneInput.trim(),
          logoDataUrl: logoPreview,
          statementFooter: statementFooterInput.trim(),
        });
        onAccountUpdated({
          ...account,
          storeName: updated.storeName,
          ownerName: updated.ownerName,
          phone: updated.phone,
          logoDataUrl: updated.logoDataUrl ?? null,
          statementFooter: updated.statementFooter ?? '',
          updatedAt: updated.updatedAt,
        });
      } else {
        const nextAcc: StoreAccount = {
          ...account,
          storeName: storeNameInput.trim(),
          ownerName: ownerNameInput.trim(),
          phone: phoneInput.trim(),
          logoDataUrl: logoPreview,
          statementFooter: statementFooterInput.trim(),
          updatedAt: new Date().toISOString(),
        };
        const all = getAccounts().map((a) => (a.id === account.id ? nextAcc : a));
        saveAccounts(all);
        onAccountUpdated(nextAcc);
      }
      setProfileMsg({ok: true, text: 'تم حفظ بيانات المتجر والشعار وتذييل الكشوف بنجاح.'});
    } catch (err) {
      setProfileMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر تحديث بيانات المتجر.',
      });
    } finally {
      setProfileBusy(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    if (pinEnabled) {
      const ok = await verifyPin(account.id, pinCurrentInput);
      if (!ok) {
        setPinMsg({ok: false, text: 'رمز القفل الحالي غير صحيح.'});
        return;
      }
    }
    const res = await savePin(account.id, pinNewInput, true);
    if (!res.ok) {
      setPinMsg({ok: false, text: res.error || 'تعذر حفظ رمز القفل.'});
      return;
    }
    setPinEnabled(true);
    setPinCurrentInput('');
    setPinNewInput('');
    setPinMsg({ok: true, text: 'تم تفعيل رمز القفل السريع لهذا الجهاز بنجاح.'});
    onPinConfigChanged?.();
  };

  const handleDisablePin = async () => {
    setPinMsg(null);
    const ok = await verifyPin(account.id, pinCurrentInput);
    if (!ok) {
      setPinMsg({ok: false, text: 'أدخل رمز القفل الحالي لإلغاء التفعيل.'});
      return;
    }
    clearPin(account.id);
    setPinEnabled(false);
    setPinCurrentInput('');
    setPinNewInput('');
    setPinMsg({ok: true, text: 'تم إلغاء قفل رمز PIN عن هذا الجهاز.'});
    onPinConfigChanged?.();
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    if (newPassword.length < 8) {
      setPassMsg({ok: false, text: 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.'});
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPassMsg({ok: false, text: 'كلمتا المرور غير متطابقتين.'});
      return;
    }
    setPassBusy(true);
    try {
      const res = await changeServerPassword({
        currentPassword: account.hasPassword ? currentPassword : '',
        newPassword,
        revokeOthers: revokeOthersOnPass,
      });
      onAccountUpdated({
        ...account,
        authProvider: res.user.authProvider,
        hasPassword: res.user.hasPassword,
        hasRecoveryCode: res.user.hasRecoveryCode,
        updatedAt: res.user.updatedAt,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      if (res.recoveryCode) {
        setShownRecoveryCode(res.recoveryCode);
        setCopiedRecovery(false);
      }
      setPassMsg({
        ok: true,
        text: account.hasPassword
          ? 'تم تحديث كلمة المرور بنجاح.'
          : 'تم تعيين كلمة المرور بنجاح — يمكنك الآن الدخول بها أو عبر Google.',
      });
      if (revokeOthersOnPass) {
        void loadSessions();
      }
    } catch (err) {
      setPassMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور.',
      });
    } finally {
      setPassBusy(false);
    }
  };

  const handleRegenerateRecovery = async () => {
    setRecoveryBusy(true);
    setPassMsg(null);
    try {
      const code = await regenerateRecoveryCode();
      setShownRecoveryCode(code);
      setCopiedRecovery(false);
      onAccountUpdated({...account, hasRecoveryCode: true});
      setPassMsg({
        ok: true,
        text: 'تم توليد رمز استعادة جديد — احفظه في مكان آمن لأن الرمز السابق أُلغي.',
      });
    } catch (err) {
      setPassMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر توليد رمز استعادة جديد.',
      });
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleCopyRecovery = async () => {
    if (!shownRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(shownRecoveryCode);
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 1800);
    } catch {
      setPassMsg({ok: false, text: 'تعذر النسخ التلقائي — حدد الرمز وانسخه يدوياً.'});
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setSessionsBusy(true);
    setSessionsMsg(null);
    try {
      const res = await revokeSessionByIdApi(sessionId);
      if (res.revokedCurrent) {
        onForceLogout?.();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSessionsMsg({ok: true, text: 'تم إنهاء جلسة الجهاز بنجاح.'});
    } catch (err) {
      setSessionsMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر إنهاء الجلسة.',
      });
    } finally {
      setSessionsBusy(false);
    }
  };

  const handleRevokeOthers = async () => {
    setSessionsBusy(true);
    setSessionsMsg(null);
    try {
      const count = await revokeOtherSessionsApi();
      setSessionsMsg({
        ok: true,
        text: count > 0 ? `تم تسجيل الخروج من ${count} جهاز آخر.` : 'لا توجد أجهزة أخرى نشطة.',
      });
      await loadSessions();
    } catch (err) {
      setSessionsMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'تعذر إنهاء الجلسات الأخرى.',
      });
    } finally {
      setSessionsBusy(false);
    }
  };

  const handleSaveServerUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const res = saveApiBaseUrl(serverUrlInput);
    if (!res.ok) {
      setServerUrlMsg({ok: false, text: res.error || 'رابط غير صالح.'});
      return;
    }
    setServerUrlInput(res.value);
    setServerUrlMsg({
      ok: true,
      text: res.value
        ? 'تم حفظ رابط الخادم السحابي لهذا الجهاز بنجاح.'
        : 'تمت إعادة الضبط لاستخدام الخادم الافتراضي.',
    });
  };

  const handleActivate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = activateLicenseForStore(account.id, licenseInput);
    setLicenseMsg({ok: res.ok, text: res.message});
    if (res.ok && res.updatedAccount) {
      onAccountUpdated(res.updatedAccount);
      setLicenseInput('');
    }
  };

  const buildWaPlanHref = (planName: string, priceUsd: number) => {
    const text = encodeURIComponent(
      `مرحباً، أرغب في تفعيل باقة «${planName}» ($${priceUsd}) لتطبيق ديناتي 2.0 لمتجر «${account.storeName}» (${account.email || account.username}).`
    );
    return supportPhone ? `https://wa.me/${supportPhone}?text=${text}` : `https://wa.me/?text=${text}`;
  };

  return (
    <div className="space-y-6 dinati-enter max-w-6xl">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cloud Backup & Recovery */}
        <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6] flex items-center gap-2">
                <Cloud className="h-5 w-5 text-gold-600 dark:text-gold-400" />
                <span>النسخ الاحتياطي السحابي والاستعادة</span>
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                مزامنة فورية مع نسخة يومية تلقائية تحمي سجلاتك عند حذف التطبيق أو تغيير الجهاز.
              </p>
            </div>
          </div>

          {!cloudReady ? (
            <div className="rounded-lg border border-amber-200 dark:border-gold-500/30 bg-amber-50 dark:bg-forest-950/70 p-4 text-xs leading-relaxed text-amber-900 dark:text-gold-300">
              سجّل الدخول بحسابك السحابي (عبر البريد الإلكتروني وكلمة المرور أو Google) لتفعيل
              المزامنة الفورية والنسخ اليومي التلقائي. يمكنك حالياً استخدام النسخ المحلي JSON بأمان.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-slate-50 dark:bg-forest-950/70 border border-slate-200 dark:border-forest-800/80 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-gold-300">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>النسخ اليومي التلقائي مفعّل</span>
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {latestDailyBackup
                    ? `آخر نسخة يومية: ${formatDateAr(latestDailyBackup.createdAt.slice(0, 10))}`
                    : 'ستُحفظ تلقائياً عند أول مزامنة اليوم'}
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={cloudLabel}
                  onChange={(e) => setCloudLabel(e.target.value)}
                  placeholder="وصف النسخة (مثال: نهاية الشهر)"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                />
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => void handleCreateCloudBackup()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-sm font-bold text-white dark:text-obsidian whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <CloudUpload className="h-4 w-4" />
                  <span>نسخ الآن</span>
                </button>
              </div>

              {cloudBackups.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  لا توجد نسخ سحابية محفوظة بعد.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-forest-900 max-h-60 overflow-y-auto">
                  {cloudBackups.map((b) => (
                    <div
                      key={b.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-[#f5f1e6] truncate">
                          {b.label}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                          <span
                            className={
                              b.kind === 'daily_auto'
                                ? 'text-emerald-700 dark:text-gold-400 font-sans font-medium'
                                : 'text-slate-600 dark:text-slate-300 font-sans'
                            }
                          >
                            {b.kind === 'daily_auto' ? 'يومية تلقائية' : 'يدوية'}
                          </span>
                          {' · '}
                          {formatDateAr(b.createdAt.slice(0, 10))} · {b.customerCount} عميل ·{' '}
                          {b.transactionCount} حركة
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={() => void handleRestoreCloud(b.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-gold-500/40 px-2.5 py-1.5 text-slate-700 dark:text-gold-300 hover:bg-slate-100 dark:hover:bg-forest-900 shrink-0 cursor-pointer"
                      >
                        <CloudDownload className="h-3.5 w-3.5" />
                        <span>استعادة</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {cloudMsg && (
            <p
              className={`text-xs font-medium ${
                cloudMsg.ok
                  ? 'text-emerald-700 dark:text-gold-300'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {cloudMsg.text}
            </p>
          )}
        </section>

        {/* Local JSON Backup */}
        <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-5">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6]">
              النسخ الاحتياطي المحلي (JSON)
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              ملف محلي مستقل يمكنك حفظه أو استيراده في أي جهاز يعمل بتطبيق ديناتي.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 py-4 border-y border-slate-200 dark:border-forest-800 text-center">
            <div>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-gold-300">
                {data.customers.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">عميل</p>
            </div>
            <div>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-gold-300">
                {data.transactions.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">حركة</p>
            </div>
            <div>
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-gold-300">
                {data.currencies.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">عملة</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2.5 text-sm font-bold text-white dark:text-obsidian hover:bg-forest-800 dark:hover:bg-gold-400 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>تحميل نسخة JSON</span>
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
              id="dinati-restore-input"
            />
            <label
              htmlFor="dinati-restore-input"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-forest-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-forest-900 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>استعادة من ملف JSON</span>
            </label>
          </div>

          {restoreMsg && (
            <p
              className={`text-xs font-medium ${
                restoreMsg.ok
                  ? 'text-emerald-700 dark:text-gold-300'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {restoreMsg.text}
            </p>
          )}
        </section>
      </div>

      {/* Restore preview confirmation bar */}
      {restorePreview && (
        <div className="rounded-xl border border-amber-300 dark:border-gold-500/50 bg-amber-50 dark:bg-forest-950 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            <p className="font-bold text-amber-900 dark:text-gold-300">
              معاينة النسخة قبل الاستعادة:
            </p>
            <p className="text-xs text-amber-800 dark:text-slate-300 tabular-nums mt-0.5">
              {restorePreview.customers.length} عميل · {restorePreview.transactions.length} حركة ·{' '}
              {restorePreview.currencies.length} عملة. سيتم تحديث بيانات هذا المتجر الحالية.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={confirmRestore}
              className="rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-xs font-bold text-white dark:text-obsidian cursor-pointer"
            >
              تأكيد الاستعادة
            </button>
            <button
              type="button"
              onClick={() => setRestorePreview(null)}
              className="rounded-lg border border-amber-300 dark:border-forest-700 px-3 py-2 text-xs text-amber-900 dark:text-slate-300 cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Store Branding (Logo & Statement Footer) + Quick Device PIN Lock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6] flex items-center gap-2">
              <ImagePlus className="h-5 w-5 text-gold-600 dark:text-gold-400" />
              <span>هوية المتجر والشعار وتذييل الكشوف</span>
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              يظهر شعار المتجر وملاحظة التذييل تلقائياً على إيصالات الدفع وكشوف الحساب (PDF / A4).
            </p>
          </div>

          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-xl border border-slate-200 dark:border-gold-500/30 bg-slate-50 dark:bg-obsidian flex items-center justify-center overflow-hidden shrink-0">
                {logoPreview ? (
                  <img src={logoPreview} alt="شعار المتجر" className="h-full w-full object-cover" />
                ) : (
                  <Store className="h-6 w-6 text-slate-400" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={logoFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleLogoFileChange(e)}
                  className="hidden"
                  id="dinati-logo-input"
                />
                <label
                  htmlFor="dinati-logo-input"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-gold-500/40 px-3 py-2 text-xs font-medium text-slate-700 dark:text-gold-300 hover:bg-slate-50 dark:hover:bg-forest-900 cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{logoPreview ? 'تغيير الشعار' : 'رفع شعار المتجر'}</span>
                </label>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={() => setLogoPreview(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 px-2.5 py-2 text-xs text-red-600 dark:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>إزالة</span>
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                تذييل كشوف الحساب وإيصالات الدفع
              </label>
              <input
                type="text"
                maxLength={400}
                value={statementFooterInput}
                onChange={(e) => setStatementFooterInput(e.target.value)}
                placeholder="مثال: شكراً لتعاملكم معنا — الدفع نقداً أو عبر حوالة"
                className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
              />
            </div>

            <button
              type="submit"
              disabled={profileBusy}
              className="rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-xs font-bold text-white dark:text-obsidian cursor-pointer disabled:opacity-60"
            >
              {profileBusy ? 'جاري الحفظ...' : 'حفظ الهوية والشعار'}
            </button>

            {profileMsg && (
              <p
                className={`text-xs font-medium ${
                  profileMsg.ok
                    ? 'text-emerald-700 dark:text-gold-300'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {profileMsg.text}
              </p>
            )}
          </form>
        </section>

        {/* Quick Device PIN Lock */}
        <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6] flex items-center gap-2">
                <Lock className="h-5 w-5 text-gold-600 dark:text-gold-400" />
                <span>قفل التطبيق السريع (PIN)</span>
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                يحمي دفتر المحل عند ترك الموبايل أو الكمبيوتر مفتوحاً (يُحفظ مشفّراً محلياً فقط).
              </p>
            </div>
            {pinEnabled && onLockNow && (
              <button
                type="button"
                onClick={onLockNow}
                className="rounded-lg border border-gold-500/40 px-3 py-1.5 text-xs font-semibold text-gold-700 dark:text-gold-300 hover:bg-forest-900/10 dark:hover:bg-forest-900 cursor-pointer whitespace-nowrap"
              >
                قفل الآن
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleSavePin(e)} className="space-y-3">
            {pinEnabled && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  رمز القفل الحالي
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={6}
                  value={pinCurrentInput}
                  onChange={(e) => setPinCurrentInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-[#f5f1e6] text-start"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {pinEnabled ? 'رمز القفل الجديد (4–6 أرقام)' : 'اختر رمز قفل (4–6 أرقام)'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                value={pinNewInput}
                onChange={(e) => setPinNewInput(e.target.value.replace(/\D/g, ''))}
                placeholder="4 إلى 6 أرقام"
                className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-[#f5f1e6] text-start"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-xs font-bold text-white dark:text-obsidian cursor-pointer"
              >
                {pinEnabled ? 'تغيير رمز القفل' : 'تفعيل القفل السريع'}
              </button>
              {pinEnabled && (
                <button
                  type="button"
                  onClick={() => void handleDisablePin()}
                  className="rounded-lg border border-red-200 dark:border-red-900 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 cursor-pointer"
                >
                  إلغاء القفل
                </button>
              )}
            </div>

            {pinMsg && (
              <p
                className={`text-xs font-medium ${
                  pinMsg.ok
                    ? 'text-emerald-700 dark:text-gold-300'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {pinMsg.text}
              </p>
            )}
          </form>
        </section>
      </div>

      {/* Account Profile & Password Management + Active Sessions (Cloud Only) */}
      {cloudReady && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Account & Password */}
          <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-6">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6] flex items-center gap-2">
                <Store className="h-5 w-5 text-gold-600 dark:text-gold-400" />
                <span>إدارة الحساب وكلمة المرور</span>
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                {account.email} ·{' '}
                <span className="font-sans">
                  {account.authProvider === 'both'
                    ? 'دخول بالإيميل + Google'
                    : account.authProvider === 'email'
                      ? 'دخول مباشر بالإيميل'
                      : 'دخول عبر Google'}
                </span>
              </p>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    اسم المتجر
                  </label>
                  <input
                    type="text"
                    required
                    value={storeNameInput}
                    onChange={(e) => setStoreNameInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    اسم صاحب المتجر
                  </label>
                  <input
                    type="text"
                    value={ownerNameInput}
                    onChange={(e) => setOwnerNameInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm text-slate-900 dark:text-[#f5f1e6]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[180px]">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    رقم الهاتف / واتساب
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                </div>
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="rounded-lg bg-forest-700 dark:bg-forest-800 px-4 py-2 text-sm font-semibold text-white dark:text-gold-300 hover:bg-forest-800 dark:hover:bg-forest-700 cursor-pointer disabled:opacity-60"
                >
                  {profileBusy ? 'جاري الحفظ...' : 'حفظ البيانات'}
                </button>
              </div>
              {profileMsg && (
                <p
                  className={`text-xs font-medium ${
                    profileMsg.ok
                      ? 'text-emerald-700 dark:text-gold-300'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {profileMsg.text}
                </p>
              )}
            </form>

            <form
              onSubmit={(e) => void handleUpdatePassword(e)}
              className="pt-5 border-t border-slate-200 dark:border-forest-800 space-y-3"
            >
              <h4 className="text-sm font-bold text-slate-900 dark:text-[#f5f1e6] flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-gold-600 dark:text-gold-400" />
                <span>
                  {account.hasPassword
                    ? 'تغيير كلمة المرور'
                    : 'إضافة كلمة مرور للدخول المباشر بالإيميل'}
                </span>
              </h4>

              {account.hasPassword && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    كلمة المرور الحالية
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    كلمة المرور الجديدة (8 أحرف فأكثر)
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    تأكيد كلمة المرور
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    minLength={8}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={revokeOthersOnPass}
                  onChange={(e) => setRevokeOthersOnPass(e.target.checked)}
                  className="rounded border-slate-300 dark:border-forest-700"
                />
                <span>إنهاء جميع الجلسات على الأجهزة الأخرى</span>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={passBusy}
                  className="rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-xs font-bold text-white dark:text-obsidian cursor-pointer disabled:opacity-60"
                >
                  {passBusy
                    ? 'جاري الحفظ...'
                    : account.hasPassword
                      ? 'تحديث كلمة المرور'
                      : 'تعيين كلمة المرور'}
                </button>
                <button
                  type="button"
                  disabled={recoveryBusy}
                  onClick={() => void handleRegenerateRecovery()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-gold-500/40 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-gold-300 hover:bg-slate-50 dark:hover:bg-forest-900 cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{recoveryBusy ? 'جاري التوليد...' : 'توليد رمز استعادة جديد'}</span>
                </button>
              </div>

              {shownRecoveryCode && (
                <div className="rounded-lg border border-amber-300 dark:border-gold-500/50 bg-amber-50 dark:bg-forest-950 p-3 space-y-2 text-xs">
                  <p className="font-semibold text-amber-900 dark:text-gold-300">
                    رمز الاستعادة الجديد (يظهر مرة واحدة فقط — احتفظ به بأمان):
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <code
                      dir="ltr"
                      className="rounded-md border border-amber-300 dark:border-gold-500/40 bg-white dark:bg-obsidian px-3 py-1.5 font-mono text-sm font-bold tracking-wider text-slate-900 dark:text-gold-300 select-all"
                    >
                      {shownRecoveryCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyRecovery()}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-gold-500/40 px-2.5 py-1.5 text-amber-900 dark:text-gold-300 cursor-pointer"
                    >
                      {copiedRecovery ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedRecovery ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                </div>
              )}

              {passMsg && (
                <p
                  className={`text-xs font-medium ${
                    passMsg.ok
                      ? 'text-emerald-700 dark:text-gold-300'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {passMsg.text}
                </p>
              )}
            </form>
          </section>

          {/* Active Devices & Sessions */}
          <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6] flex items-center gap-2">
                    <Laptop className="h-5 w-5 text-gold-600 dark:text-gold-400" />
                    <span>الأجهزة والجلسات النشطة</span>
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    راقب الأجهزة المسجّلة بحسابك وأنهِ أي جهاز لا تحتاجه فوراً.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={sessionsBusy}
                  onClick={() => void loadSessions()}
                  className="p-2 rounded-lg border border-slate-200 dark:border-forest-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-forest-900 cursor-pointer"
                  aria-label="تحديث قائمة الأجهزة"
                >
                  <RefreshCw className={`h-4 w-4 ${sessionsBusy ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {sessions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  لا توجد جلسات متصفح مسجلة حالياً لهذا الحساب.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-forest-900 max-h-72 overflow-y-auto">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-[#f5f1e6] truncate">
                          {s.deviceLabel || 'جهاز غير معروف'}
                          {s.isCurrent && (
                            <span className="font-normal text-emerald-700 dark:text-gold-400">
                              {' '}
                              · الجهاز الحالي
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          آخر نشاط: {formatDateAr(s.lastActiveAt.slice(0, 10))}{' '}
                          {s.lastActiveAt.slice(11, 16)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={sessionsBusy}
                        onClick={() => void handleRevokeSession(s.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/70 px-2.5 py-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>إنهاء</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sessionsMsg && (
                <p
                  className={`text-xs font-medium ${
                    sessionsMsg.ok
                      ? 'text-emerald-700 dark:text-gold-300'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {sessionsMsg.text}
                </p>
              )}
            </div>

            {sessions.length > 1 && (
              <div className="pt-4 border-t border-slate-200 dark:border-forest-800">
                <button
                  type="button"
                  disabled={sessionsBusy}
                  onClick={() => void handleRevokeOthers()}
                  className="w-full rounded-lg border border-red-200 dark:border-red-900/70 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer disabled:opacity-60"
                >
                  إنهاء كل الجلسات الأخرى
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Collapsible Server URL Config for Android (APK) / Windows (EXE) */}
      <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-5">
        <button
          type="button"
          onClick={() => setServerOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-3 text-start cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Server className="h-4 w-4 text-gold-600 dark:text-gold-400 shrink-0" />
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-[#f5f1e6]">
                ربط نسخ الأندرويد والويندوز بنفس الخادم السحابي
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {getApiBaseUrl()
                  ? `متصل بالعنوان: ${getApiBaseUrl()}`
                  : 'يستخدم خادم التطبيق الافتراضي (مخصص لنسخ APK / EXE)'}
              </p>
            </div>
          </div>
          {serverOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          )}
        </button>

        {serverOpen && (
          <form
            onSubmit={handleSaveServerUrl}
            className="mt-4 pt-4 border-t border-slate-200 dark:border-forest-800 space-y-2.5 max-w-2xl"
          >
            <label className="block text-xs text-slate-600 dark:text-slate-400">
              رابط الخادم المنشور (HTTPS) — اتركه فارغاً لاستخدام الخادم الافتراضي على الويب
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                dir="ltr"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://your-dinati-server.run.app"
                className="flex-1 min-w-[220px] rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
              />
              <button
                type="submit"
                className="rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-xs font-bold text-white dark:text-obsidian cursor-pointer"
              >
                حفظ الرابط
              </button>
            </div>
            {serverUrlMsg && (
              <p
                className={`text-xs font-medium ${
                  serverUrlMsg.ok
                    ? 'text-emerald-700 dark:text-gold-300'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {serverUrlMsg.text}
              </p>
            )}
          </form>
        )}
      </section>

      {/* Subscription Status & Official Dinati 2.0 Plans ($13 / $35 / $220 / $399) */}
      <section className="rounded-xl border border-slate-200 dark:border-forest-800 bg-white dark:bg-charcoal p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-forest-800">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f1e6]">
              حالة الاشتراك والباقات الرسمية
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              الدفع يتم خارج التطبيق — يتحقق المالك من التحويل ويفعّل الاشتراك يدوياً.
            </p>
          </div>
          <div className="text-end text-xs space-y-1">
            <p className="font-semibold text-slate-900 dark:text-gold-300">
              {planSpec?.nameAr || 'غير مفعّل'} ·{' '}
              <span className={activeSub ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                {activeSub ? 'نشط' : 'منتهي / ملغى'}
              </span>
            </p>
            <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {account.licensePlan === 'lifetime'
                ? 'صلاحية دائمة — لا ينتهي أبداً'
                : account.licenseExpiresAt
                  ? `حتى ${formatDateAr(account.licenseExpiresAt.slice(0, 10))} (${daysLeft} يوم)`
                  : '—'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {LICENSE_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                plan.recommended
                  ? 'border-gold-500/60 bg-forest-950/5 dark:bg-forest-950'
                  : 'border-slate-200 dark:border-forest-800 bg-slate-50/60 dark:bg-obsidian/60'
              }`}
            >
              <div>
                <p className="font-display text-base font-bold text-slate-900 dark:text-[#f5f1e6]">
                  {plan.nameAr}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-forest-700 dark:text-gold-400">
                  ${plan.priceUsd}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {plan.durationLabelAr} · {plan.subtitleAr}
                </p>
              </div>
              <a
                href={buildWaPlanHref(plan.nameAr, plan.priceUsd)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-forest-700 dark:bg-forest-800 py-2 text-xs font-semibold text-white dark:text-gold-300 hover:bg-forest-800 dark:hover:bg-forest-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>طلب عبر واتساب</span>
              </a>
            </div>
          ))}
        </div>

        {/* Manual License Key Activation (for local/offline mode) */}
        {account.authMode !== 'cloud' && (
          <form onSubmit={handleActivate} className="pt-4 border-t border-slate-200 dark:border-forest-800 space-y-2 max-w-lg">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              تفعيل بمفتاح ترخيص يدوي (الوضع المحلي)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={licenseInput}
                onChange={(e) => setLicenseInput(e.target.value)}
                placeholder="DNT-MO-XXXX-XXXX-XXXX"
                className="flex-1 rounded-lg border border-slate-300 dark:border-forest-800 bg-white dark:bg-obsidian px-3 py-2 text-sm font-mono text-slate-900 dark:text-[#f5f1e6] text-start"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-forest-700 dark:bg-gold-500 px-4 py-2 text-sm font-bold text-white dark:text-obsidian whitespace-nowrap cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                <span>تفعيل</span>
              </button>
            </div>
            {licenseMsg && (
              <p
                className={`text-xs font-medium ${
                  licenseMsg.ok
                    ? 'text-emerald-700 dark:text-gold-300'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {licenseMsg.text}
              </p>
            )}
          </form>
        )}
      </section>
    </div>
  );
};
