import { SITE_NAME } from '@/lib/utils';

const RED = '#b13324';
const LEAF = '#f8e6bd';

/** One side of the tusker; the other is its mirror image. Red lines keep the parts apart. */
const half = (
  <>
    <path stroke={LEAF} strokeWidth="1.6" d="M28 16C22.5 9.8 13.5 7.2 4.8 8.7v26.8c8.3-1.5 16.2-.6 23.2 2.9z" />
    <path stroke={RED} strokeWidth="3.3" d="M22.8 41.5C23.2 47.5 18.5 51.5 10.3 49.5c6.5 9.3 20 6 19.2-8z" />
  </>
);

// Aetha is ඇතා, the tusker. The ears are the pages of an open book.
// public/icon.svg and the other icons there show the same drawing.
export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill={RED} />
      <g fill={LEAF} strokeLinejoin="round">
        {half}
        <g transform="matrix(-1 0 0 1 64 0)">{half}</g>
        <path stroke={RED} strokeWidth="3.3" d="M32 13c-1.7 0-2.7-1.5-5.3-1.5-4.2 0-7.3 3.4-7.3 8.3 0 5.4 3.7 8.9 5.2 13 1.2 3.3 1.5 6 1.8 9.5l1 10.5c.3 3.2 2.1 4.9 4.6 4.9s4.3-1.7 4.6-4.9l1-10.5c.3-3.5.6-6.2 1.8-9.5 1.5-4.1 5.2-7.6 5.2-13 0-4.9-3.1-8.3-7.3-8.3-2.6 0-3.6 1.5-5.3 1.5z" />
      </g>
      <g fill={RED}><circle cx="25.9" cy="26" r="1.75" /><circle cx="38.1" cy="26" r="1.75" /></g>
    </svg>
  );
}

export function Logo({ nameClass = '' }: { nameClass?: string }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className={`font-display text-2xl font-extrabold leading-none tracking-tight ${nameClass}`}>{SITE_NAME}</span>
    </span>
  );
}
