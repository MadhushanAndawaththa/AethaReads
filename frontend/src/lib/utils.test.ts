import { describe, expect, it, vi } from 'vitest';
import { createTranslator } from './i18n';
import type { Novel } from './types';
import { beginning, blurb, extent, jsonLd, newId, plainText, readingTime, safeNext, storyPath, toLocalInput } from './utils';

const novel = (more: Partial<Novel>) => ({ slug: 'rain', novel_type: 'web_novel', status: 'ongoing', chapter_count: 3, description: '', ...more }) as Novel;

describe('utils', () => {
  it('gives share cards the words of a text, not its HTML', () => {
    expect(plainText('<p>&#34;Don&#39;t go,&#34; he <em>said</em>.</p>\n<p>3 &lt; 4 &amp; 5</p>')).toBe('"Don\'t go," he said. 3 < 4 & 5');
    expect(plainText('<p>Write &amp;lt; for &lt;</p>')).toBe('Write &lt; for <');
  });

  it('cannot break out of a script tag', () => {
    const out = jsonLd({ name: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('<');
    expect(JSON.parse(out).name).toContain('</script>');
  });
  it('keeps a scheduled time unchanged through the form field', () => {
    const date = new Date('2026-05-01T18:30:00.000Z');
    expect(new Date(toLocalInput(date)).getTime()).toBe(date.getTime());
  });
  it('formats reading time', () => {
    const t = createTranslator('en');
    expect(readingTime(90, t)).toBe('1 min read');
    expect(readingTime(24_000, t)).toBe('2 hr read');
  });
  it('opens a work that is one text at its text, and never one that may go on', () => {
    expect(storyPath(novel({ status: 'completed', chapter_count: 1 }))).toBe('/novel/rain/1');
    expect(storyPath(novel({ status: 'ongoing', chapter_count: 1 }))).toBe('/novel/rain');
    expect(storyPath(novel({ status: 'completed', chapter_count: 2 }))).toBe('/novel/rain');
  });
  it('says how long a work is, or what it is', () => {
    const t = createTranslator('en');
    expect(extent(novel({}), t)).toBe('3 chapters');
    expect(extent(novel({ novel_type: 'poetry', status: 'completed', chapter_count: 1 }), t)).toBe('Poem');
    expect(extent(novel({ chapter_count: 0 }), t)).toBe('Novel');
  });
  it('shows the first lines of a poem without half a word at the end', () => {
    expect(blurb({ description: 'About a bus.' })).toBe('About a bus.');
    expect(blurb({ description: 'About rain.', opening: 'වැස්ස එනකොට\nඅම්මා මතක් වෙනවා.' })).toBe('වැස්ස එනකොට\nඅම්මා මතක් වෙනවා.');
    const cut = `- ${'one two\n'.repeat(40)}`.slice(0, 240); // ends with "one tw"
    expect(blurb({ description: '', opening: cut })).toBe(`- ${'one two\n'.repeat(29)}one…`);
    expect(beginning('The last bus to Kandy', 21)).toBe('The last bus to Kandy');
    expect(beginning('The last bus to Kandy', 15)).toBe('The last bus…');
  });
  it('goes on to places on this site only', () => {
    expect(safeNext('/novel/bus/3?from=home#comments')).toBe('/novel/bus/3?from=home#comments');
    expect(safeNext(null)).toBe('/');
    for (const evil of ['https://evil.example', '//evil.example', '/\t/evil.example', '\\\\evil.example', '/\\evil.example', '/..//evil.example', 'javascript:alert(1)']) {
      expect(safeNext(evil), evil).toBe('/');
    }
  });
  it('makes ids on older phones and without HTTPS too', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.map(() => Math.random() * 256) });
    const ids = Array.from({ length: 50 }, newId);
    vi.unstubAllGlobals();
    expect(new Set(ids).size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
