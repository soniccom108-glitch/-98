import React, {useRef} from 'react';

interface DinatiLogoProps {
  onSecretTrigger?: () => void;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export const DinatiLogo: React.FC<DinatiLogoProps> = ({
  onSecretTrigger,
  size = 'md',
  showText = true,
}) => {
  const clicksRef = useRef<number[]>([]);

  const handleClick = () => {
    if (!onSecretTrigger) return;
    const now = Date.now();
    // Keep clicks within a 2.5s window so 5 rapid taps open the secret admin panel
    clicksRef.current = [...clicksRef.current.filter((t) => now - t < 2500), now];
    if (clicksRef.current.length >= 5) {
      clicksRef.current = [];
      onSecretTrigger();
    }
  };

  const iconDim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const textClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <button
      type="button"
      onClick={handleClick}
      className="group flex items-center gap-2.5 text-start whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700 rounded-lg cursor-pointer select-none"
      aria-label="ديناتي"
    >
      <svg
        viewBox="0 0 64 64"
        className={`${iconDim} shrink-0 transition-transform duration-150 group-active:scale-95`}
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="14" fill="#047857" />
        <rect x="15" y="12" width="34" height="40" rx="5" fill="#FFFFFF" />
        <rect x="20" y="20" width="16" height="3.5" rx="1.75" fill="#047857" />
        <rect x="20" y="27" width="24" height="2.5" rx="1.25" fill="#CBD5E1" />
        <rect x="20" y="33" width="19" height="2.5" rx="1.25" fill="#CBD5E1" />
        <rect x="20" y="39" width="22" height="2.5" rx="1.25" fill="#CBD5E1" />
        <circle cx="44" cy="44" r="8.5" fill="#0F172A" />
        <path
          d="M40.3 44l2.4 2.4 5.1-5.1"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showText && (
        <span
          className={`font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 ${textClass}`}
        >
          ديناتي
        </span>
      )}
    </button>
  );
};
