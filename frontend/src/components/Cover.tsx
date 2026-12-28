import type { ReactNode } from 'react';

// Stories without a picture get a cover drawn from their title. The colours come
// from temple murals and dyed cloth, the shapes from moonstones, lotus-petal
// borders, Dumbara weaving and the "diya rela" wave line.
const PALETTES = [
  { ground: '#8c1c13', ink: '#f8e6bd', mark: '#d9a02b' },
  { ground: '#1d3f38', ink: '#f1e8cc', mark: '#cfa64c' },
  { ground: '#d8a033', ink: '#35120b', mark: '#8c1c13' },
  { ground: '#25284f', ink: '#f3e3c4', mark: '#d4614a' },
  { ground: '#e9d8b0', ink: '#4c1710', mark: '#b07c22' },
  { ground: '#43203a', ink: '#f5d9ca', mark: '#dd7c52' },
];

/** Rough width of a word in ems. */
function wordWidth(word: string): number {
  let width = 0;
  for (const char of word) {
    if (/[\u0b80-\u0bff]/.test(char)) width += char === '\u0bcd' ? 0 : 0.87;
    else if (/[\u0d80-\u0dff]/.test(char)) width += /[\u0dca\u0dd2-\u0dd6]/.test(char) ? 0 : 0.85;
    else width += 0.6;
  }
  return width;
}

/** The same number for the same text, every time and everywhere. */
export function hash(text: string): number {
  let value = 7;
  for (const char of text) value = (value * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return value;
}

const petal = (x: number, y: number, w: number, h: number) =>
  `M${x} ${y} C${x - w} ${y - h * 0.45} ${x - w * 0.35} ${y - h * 0.8} ${x} ${y - h} C${x + w * 0.35} ${y - h * 0.8} ${x + w} ${y - h * 0.45} ${x} ${y}Z`;

const MOTIFS: ((mark: string) => ReactNode)[] = [
  // Moonstone
  (mark) => (
    <g fill="none" stroke={mark}>
      {[38, 31, 24, 14, 8].map((r, i) => <circle key={r} cx="30" cy="82" r={r} strokeWidth={i === 1 ? 0.6 : 1.2} />)}
      {Array.from({ length: 15 }, (_, i) => (
        <path key={i} transform={`rotate(${-84 + i * 12} 30 82)`} d={petal(30, 57, 2.4, 6)} fill={mark} stroke="none" />
      ))}
    </g>
  ),
  // Lotus petals
  (mark) => (
    <g fill={mark}>
      {Array.from({ length: 6 }, (_, i) => <path key={i} d={petal(5 + i * 10, 81, 5.4, 17)} />)}
      {Array.from({ length: 7 }, (_, i) => <path key={i} d={petal(i * 10, 81, 4, 10)} fillOpacity="0.55" />)}
      <rect y="61" width="60" height="0.8" />
    </g>
  ),
  // Dumbara weave
  (mark) => (
    <g fill={mark}>
      <rect y="55" width="60" height="1" /><rect y="74" width="60" height="1" />
      {Array.from({ length: 5 }, (_, i) => {
        const x = 6 + i * 12;
        return (
          <g key={i}>
            <path d={`M${x} 58l6 7-6 7-6-7z`} />
            <path d={`M${x} 62l2.6 3-2.6 3-2.6-3z`} fill="#0003" />
            <path d={`M${x + 6} 58l1.8 2.2-1.8 2.2-1.8-2.2zM${x + 6} 67.6l1.8 2.2-1.8 2.2-1.8-2.2z`} fillOpacity="0.7" />
          </g>
        );
      })}
    </g>
  ),
  // Waves
  (mark) => (
    <g fill="none" stroke={mark} strokeWidth="1.1">
      {[56, 62, 68, 74].map((y, row) => (
        <path key={y} strokeOpacity={1 - row * 0.18} d={`M${row % 2 ? -5 : 0} ${y}` + 'c0 -5 8 -5 8 0 c0 3 -4.5 3 -4.5 0.5 m4.5 -0.5'.repeat(9)} />
      ))}
    </g>
  ),
];

interface CoverProps {
  title: string;
  author?: string;
  src?: string;
  className?: string;
  /** Set for covers visible without scrolling. */
  eager?: boolean;
}

export function Cover({ title, author, src, className = '', eager = false }: CoverProps) {
  const frame = `relative block aspect-[3/4] overflow-hidden rounded bg-[var(--bg-secondary)] ${className}`;
  if (src) {
    return (
      <span className={frame}>
        {/* Covers are already resized to 600x800 on upload; a plain img also accepts older external links. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" width={600} height={800} loading={eager ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-cover" />
      </span>
    );
  }

  const seed = hash(title);
  const { ground, ink, mark } = PALETTES[seed % PALETTES.length];
  const length = [...title].length;
  // Small enough for the longest word to fit on one line; Tamil and Sinhala letters are wide.
  const widest = Math.max(...title.split(/\s+/).map(wordWidth), 1);
  const size = Math.max(6, Math.min(length > 34 ? 9 : length > 18 ? 11.5 : 14.5, 82 / widest));
  return (
    <span className={frame} style={{ background: ground, color: ink, containerType: 'inline-size' }} aria-hidden="true">
      <svg viewBox="0 0 60 80" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        {MOTIFS[(seed >>> 5) % MOTIFS.length](mark)}
      </svg>
      <span className="absolute inset-x-0 top-0 flex flex-col px-[8%] pt-[10%]">
        <span className="font-display font-bold" style={{ fontSize: `${size}cqw`, lineHeight: 1.12, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>
          {title}
        </span>
        {author && <span className="mt-[5%] truncate font-sans" style={{ fontSize: '6cqw' }}>{author}</span>}
      </span>
    </span>
  );
}
