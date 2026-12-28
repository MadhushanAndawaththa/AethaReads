const PATHS = {
  search: 'M21 21l-5-5m2-5a7 7 0 11-14 0 7 7 0 0114 0z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 19l-7-7 7-7',
  forward: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  home: 'M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-7H9v7H4a1 1 0 01-1-1z',
  grid: 'M4 4h6v7H4zM14 4h6v4h-6zM14 12h6v8h-6zM4 15h6v5H4z',
  book: 'M12 6C10 4.5 7 4 3 4v15c4 0 7 0.5 9 2 2-1.5 5-2 9-2V4c-4 0-7 0.5-9 2zm0 0v15',
  pen: 'M4 20l1-5L16 4l4 4L9 19zM13 7l4 4',
  chart: 'M5 20v-7M12 20V4M19 20v-11',
  flag: 'M5 21V4h13l-3 4.5L18 13H5',
  share: 'M12 15V3m0 0L8 7m4-4l4 4M5 12v8h14v-8',
  download: 'M12 3v12m0 0l-4-4m4 4l4-4M5 20h14',
  check: 'M5 13l4 4L19 7',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  text: 'M4 18L9 6l5 12M5.7 14h6.6M15 18l3-7 3 7M16 16h4',
  gear: 'M12 15.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM10.3 3h3.4l.5 2.6 1.7 1 2.5-.9 1.7 3-2 1.7v2l2 1.7-1.7 3-2.5-.9-1.7 1-.5 2.6h-3.4l-.5-2.6-1.7-1-2.5.9-1.7-3 2-1.7v-2l-2-1.7 1.7-3 2.5.9 1.7-1z',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.5-6 8-6s8 2 8 6',
  heart: 'M12 20l-7.5-7.5a4.8 4.8 0 016.8-6.8l.7.7.7-.7a4.8 4.8 0 016.8 6.8z',
  comment: 'M4 5h16v11H10l-5 4v-4H4z',
  bell: 'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4',
  bookmark: 'M6 3h12v18l-6-4.5L6 21z',
  listen: 'M4 15v-3a8 8 0 0116 0v3M4 14h3v6H5a1 1 0 01-1-1zM20 14h-3v6h2a1 1 0 001-1z',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  eye: 'M2.5 12C4.5 8 8 5.5 12 5.5s7.5 2.5 9.5 6.5c-2 4-5.5 6.5-9.5 6.5S4.5 16 2.5 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  open: 'M3 19V5h6l2 3h10v3M3 19l3-8h16l-3 8z',
  picture: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'h-5 w-5', filled = false }: { name: IconName; className?: string; filled?: boolean }) {
  return (
    <svg className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
