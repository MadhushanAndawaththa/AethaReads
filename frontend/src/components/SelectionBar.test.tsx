import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSelection, SelectionBar } from './SelectionBar';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));
vi.mock('./AuthProvider', () => ({ useAuth: () => ({ user: null, whoIsHere: async () => null }) }));

let root: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="text"><p>The <em>last</em> bus left at teh corner.</p><p>Nobody was in it.</p></div><p id="other">Not the story.</p>';
  root = document.getElementById('text')!;
});

function select(from: Node, start: number, to: Node, end: number) {
  const range = document.createRange();
  range.setStart(from, start);
  range.setEnd(to, end);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('words selected in a chapter', () => {
  it('come with the words around them', () => {
    const [first] = root.querySelectorAll('p');
    const rest = first.lastChild!; // " bus left at teh corner."
    select(rest, 13, rest, 16);
    expect(readSelection(root)).toEqual({ text: 'teh', around: { before: 'The last bus left at ', after: ' corner.' } });
  });

  it('lose the spaces that a finger took along', () => {
    const rest = root.querySelector('p')!.lastChild!;
    select(rest, 12, rest, 17);
    expect(readSelection(root)).toEqual({ text: 'teh', around: { before: 'The last bus left at ', after: ' corner.' } });
  });

  it('may be a whole paragraph, picked with three quick clicks', () => {
    const [first, second] = root.querySelectorAll('p');
    select(first.firstChild!, 0, second, 0);
    expect(readSelection(root)).toEqual({ text: 'The last bus left at teh corner.', around: { before: '', after: '' } });
  });

  it('can be shared but not corrected over two paragraphs', () => {
    const [first, second] = root.querySelectorAll('p');
    select(first.lastChild!, 17, second.firstChild!, 6);
    expect(readSelection(root)?.around).toBeNull();
  });

  it('count only inside the chapter, and only when they are few', () => {
    const other = document.getElementById('other')!.firstChild!;
    select(other, 0, other, 3);
    expect(readSelection(root)).toBeNull();
    root.querySelector('p')!.textContent = 'long '.repeat(100);
    const text = root.querySelector('p')!.firstChild!;
    select(text, 0, text, 400);
    expect(readSelection(root)).toBeNull();
    window.getSelection()!.removeAllRanges();
    expect(readSelection(root)).toBeNull();
  });
});

describe('the bar for selected words', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('also appears for words that were selected before the page was ready', () => {
    const rest = root.querySelector('p')!.lastChild!;
    select(rest, 13, rest, 16);
    vi.runAllTimers(); // the browser has told everybody about the selection already
    render(<SelectionBar text={{ current: root }} chapterId="c1" path="/novel/the-last-bus/1" novelTitle="The Last Bus" author="Writer" canCorrect />);
    act(() => { vi.runAllTimers(); });
    expect(screen.getByText('Point out a mistake')).toBeInTheDocument();
  });
});
