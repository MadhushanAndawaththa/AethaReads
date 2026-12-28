import { hash } from './Cover';

// So that people can be told apart in a conversation, also where two names begin with the same
// letter. All of them are dark enough for a white letter (at least 5:1).
const COLOURS = ['#b32d20', '#96600a', '#4a7a1f', '#0f766e', '#1f6799', '#5b4bb0', '#94357c'];

/** A person's photo, or the first letter of their name. */
export function Avatar({ name, src, className = 'h-9 w-9 text-sm' }: { name: string; src?: string; className?: string }) {
  const shape = `shrink-0 rounded-full ${className}`;
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className={`${shape} object-cover`} />
    : <span aria-hidden="true" style={{ background: COLOURS[hash(name) % COLOURS.length] }} className={`${shape} flex items-center justify-center font-bold text-white`}>{[...name][0]?.toUpperCase() ?? '?'}</span>;
}
