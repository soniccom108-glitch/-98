import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  browserLocalPersistence,
  setPersistence,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const isFirebaseConfigured = Boolean(
  firebaseConfig &&
    firebaseConfig.projectId &&
    firebaseConfig.projectId !== 'remixed-project-id' &&
    firebaseConfig.apiKey
);

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// Persist Firebase session safely across reloads (Firebase SDK handles token refresh internally).
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback to default persistence if storage is restricted
  });
}

export function isInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isEmbeddedWebView(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  if (proto === 'capacitor:' || proto === 'app:' || proto === 'file:') return true;
  const ua = navigator.userAgent || '';
  return (
    /;\s*wv\)/i.test(ua) ||
    /\b(FBAN|FBAV|Instagram|Line|MicroMessenger|Telegram|WhatsApp)\b/i.test(ua)
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  );
}

/**
 * Signs in with Google reliably across desktop, iframes, mobile browsers, and PWAs.
 * - Prefers popup inside iframes and desktop browsers.
 * - Uses redirect directly on standalone mobile PWAs (outside iframes) where popups fail.
 * - Falls back automatically to redirect on mobile browsers if the popup is blocked.
 */
export async function signInWithGoogle(): Promise<'popup' | 'redirect'> {
  if (isEmbeddedWebView()) {
    throw new Error(
      'Google تمنع تسجيل الدخول داخل المتصفحات المدمجة أو تطبيق APK مباشرة. استخدم الدخول المباشر بالبريد الإلكتروني وكلمة المرور بالأسفل، أو افتح التطبيق من متصفح Chrome/Safari.'
    );
  }

  const inIframe = isInIframe();
  const isMobileUa =
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

  if (!inIframe && isMobileUa && isStandalonePwa()) {
    await signInWithRedirect(auth, googleAuthProvider);
    return 'redirect';
  }

  try {
    await signInWithPopup(auth, googleAuthProvider);
    return 'popup';
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    const shouldFallbackToRedirect =
      !inIframe &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/internal-error');

    if (shouldFallbackToRedirect) {
      await signInWithRedirect(auth, googleAuthProvider);
      return 'redirect';
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult(): Promise<User | null> {
  if (!isFirebaseConfigured || isInIframe()) return null;
  const result = await getRedirectResult(auth);
  return result?.user || null;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return cred.user;
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  if (displayName?.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
  }
  await sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export const logOutFirebase = () => signOut(auth);

/**
 * Fetches a fresh short-lived Firebase ID token on demand and sends it as a Bearer header.
 * Raw tokens are never persisted in localStorage.
 */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('يجب تسجيل الدخول أولاً.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export function formatFirebaseError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'تم إلغاء نافذة تسجيل الدخول.';
  }
  if (code === 'auth/popup-blocked') {
    return 'المتصفح منع نافذة تسجيل الدخول المنبثقة. اسمح بالنوافذ المنبثقة أو استخدم الدخول بالإيميل وكلمة المرور.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'هذا النطاق غير مصرّح له بتسجيل الدخول عبر Google. استخدم رابط الويب الرسمي أو سجّل الدخول مباشرة بالإيميل وكلمة المرور.';
  }
  if (
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/missing-initial-state' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return 'المتصفح على الجوال قيّد جلسة Google. جرّب فتح التطبيق بمتصفح Chrome أو استخدم الدخول المباشر بالإيميل وكلمة المرور.';
  }
  if (msg.toLowerCase().includes('disallowed_useragent')) {
    return 'Google تمنع تسجيل الدخول من داخل المتصفحات المدمجة. افتح الرابط في Chrome أو Safari، أو سجّل الدخول بالإيميل وكلمة المرور.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'هذا البريد مسجل بطريقة دخول أخرى. استخدم البريد الإلكتروني وكلمة المرور للدخول.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور غير مفعّل حالياً في إعدادات الحساب السحابي. استخدم تسجيل الدخول عبر Google أو فعّل مزود Email/Password من لوحة التحكم السحابية.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول مباشرة.';
  }
  if (code === 'auth/weak-password') {
    return 'كلمة المرور ضعيفة. اختر 6 أحرف أو أكثر.';
  }
  if (code === 'auth/invalid-email') {
    return 'صيغة البريد الإلكتروني غير صالحة.';
  }
  if (code === 'auth/too-many-requests') {
    return 'تم تجاوز عدد المحاولات المسموح بها. انتظر قليلاً ثم أعد المحاولة.';
  }
  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بخدمة الحسابات. تحقق من الإنترنت وأعد المحاولة.';
  }
  if (msg.toLowerCase().includes('failed to fetch')) {
    return 'تعذر الاتصال بالخادم حالياً. يمكنك المتابعة بالوضع المحلي وستتم المزامنة لاحقاً.';
  }
  return msg || 'حدث خطأ غير متوقع أثناء المصادقة.';
}
