import { afterEach, describe, expect, it, vi } from 'vitest';
import { translateHtml } from './translate';

/** Answers like the service: one piece for each line, in capital letters. */
const service = (change = (text: string) => text.toUpperCase()) => vi.fn<typeof fetch>().mockImplementation(async (_url, options) => {
  const lines = change((options!.body as URLSearchParams).get('q')!).split('\n');
  return new Response(JSON.stringify([lines.map((line, i) => [i < lines.length - 1 ? `${line}\n` : line, 'original'])]));
});

afterEach(() => vi.unstubAllGlobals());

describe('the translation of a chapter', () => {
  it('keeps headings, paragraphs and the lines of a poem', async () => {
    const fetchMock = service();
    vi.stubGlobal('fetch', fetchMock);
    const html = '<h2>One</h2>\n<p>First <em>line</em><br>\nsecond line</p><hr><ul><li>item</li></ul><p> </p>';
    expect(await translateHtml(html, 'si', 'en')).toBe('<h2>ONE</h2>\n<p>FIRST LINE<br>SECOND LINE</p><hr><ul><li>ITEM</li></ul><p> </p>');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends a long chapter in few requests', async () => {
    const fetchMock = service();
    vi.stubGlobal('fetch', fetchMock);
    const chapter = Array.from({ length: 100 }, (_, i) => `<p>${`word${i} `.repeat(12).trim()}</p>`).join('');
    expect(await translateHtml(chapter, 'en', 'ta')).toBe(chapter.toUpperCase().replaceAll('P>', 'p>'));
    expect(fetchMock.mock.calls.length).toBeLessThan(8);
  });

  it('asks line by line when the lines ran into each other', async () => {
    vi.stubGlobal('fetch', service((text) => text.toUpperCase().replaceAll('\n', ' ')));
    expect(await translateHtml('<p>one</p><p>two<br>three</p>', 'en', 'si')).toBe('<p>ONE</p><p>TWO<br>THREE</p>');
  });

  it('fails as a whole, and never brings in anything harmful', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 429 })));
    await expect(translateHtml('<p>one</p>', 'en', 'si')).rejects.toThrow();
    vi.stubGlobal('fetch', service(() => '<img src=x onerror=alert(1)>'));
    expect(await translateHtml('<p>one</p>', 'en', 'si')).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  });
});
