import React, { useState } from 'react';
import { Delete, Lock, LogOut } from 'lucide-react';
import { verifyPin } from '../lib/pinLock';
import { DinatiLogo } from './DinatiLogo';

interface PinLockOverlayProps {
  storeId: string;
  storeName: string;
  pinLength: number;
  onUnlock: () => void;
  onSwitchAccount: () => void;
}

export const PinLockOverlay: React.FC<PinLockOverlayProps> = ({
  storeId,
  storeName,
  pinLength,
  onUnlock,
  onSwitchAccount,
}) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [busy, setBusy] = useState(false);

  const attemptVerify = async (value: string) => {
    setBusy(true);
    setError('');
    const ok = await verifyPin(storeId, value);
    setBusy(false);
    if (ok) {
      setDigits('');
      setAttempts(0);
      onUnlock();
      return;
    }
    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);
    setDigits('');
    setError(
      nextAttempts >= 5
        ? 'تم إدخال رمز خاطئ عدة مرات. تأكد من الرمز أو بدّل الحساب.'
        : 'رمز القفل غير صحيح.'
    );
  };

  const handleDigit = (d: string) => {
    if (busy || digits.length >= 6) return;
    const next = digits + d;
    setDigits(next);
    setError('');
    if (next.length === pinLength) {
      void attemptVerify(next);
    }
  };

  const handleBackspace = () => {
    if (busy) return;
    setDigits((prev) => prev.slice(0, -1));
    setError('');
  };

  const dotsCount = Math.max(4, Math.min(6, pinLength || 4));

  return (
    <div className="no-print fixed inset-0 z-[100] bg-obsidian text-[#f5f1e6] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto">
      <div className="w-full max-w-xs space-y-6 sm:space-y-7 text-center dinati-enter my-auto">
        <div className="flex flex-col items-center gap-3">
          <DinatiLogo size="md" />
          <div className="inline-flex items-center gap-1.5 text-xs text-gold-400">
            <Lock className="h-3.5 w-3.5" />
            <span>{storeName} مقفل لحماية الحسابات</span>
          </div>
        </div>

        {/* PIN Dots */}
        <div className="flex items-center justify-center gap-3" dir="ltr">
          {Array.from({ length: dotsCount }).map((_, idx) => (
            <span
              key={idx}
              className={`h-3.5 w-3.5 rounded-full border transition-all ${
                idx < digits.length
                  ? 'bg-gold-400 border-gold-400 scale-110'
                  : 'border-forest-700 bg-charcoal'
              }`}
            />
          ))}
        </div>

        {error && <p className="text-xs text-red-400 font-medium">{error}</p>}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-3 max-w-[260px] mx-auto" dir="ltr">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy}
              onClick={() => handleDigit(n)}
              className="h-14 rounded-xl border border-forest-800 bg-charcoal hover:bg-forest-900 font-mono text-xl font-bold text-[#f5f1e6] active:scale-95 transition cursor-pointer touch-manipulation select-none"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={() => void attemptVerify(digits)}
            className="h-14 rounded-xl border border-gold-500/40 bg-forest-950 hover:bg-forest-900 text-xs font-bold text-gold-300 cursor-pointer touch-manipulation select-none"
          >
            فتح
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDigit('0')}
            className="h-14 rounded-xl border border-forest-800 bg-charcoal hover:bg-forest-900 font-mono text-xl font-bold text-[#f5f1e6] active:scale-95 transition cursor-pointer touch-manipulation select-none"
          >
            0
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleBackspace}
            className="h-14 rounded-xl border border-forest-800 bg-charcoal hover:bg-forest-900 flex items-center justify-center text-slate-300 cursor-pointer touch-manipulation select-none"
            aria-label="حذف رقم"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onSwitchAccount}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-gold-300 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>تسجيل الخروج / تبديل الحساب</span>
        </button>
      </div>
    </div>
  );
};
