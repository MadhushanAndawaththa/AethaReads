import { describe, expect, it } from 'vitest';
import { getChapterEditorialError } from './chapterEditorialValidation';

const text = 'එක දවසක් උදේ මම පාරට බැස්සා, ඒත් කවුරුත් හිටියේ නැහැ.';

describe('getChapterEditorialError', () => {
  it('accepts ordinary prose, including hearts and comparisons', () => {
    expect(getChapterEditorialError({ title: 'One', content: `${text} I <3 you, only = once`, status: 'published' })).toBeNull();
  });
  it('lets drafts be short', () => {
    expect(getChapterEditorialError({ title: 'One', content: 'x', status: 'draft' })).toBeNull();
  });
  it.each([
    ['', text, 'published', undefined],
    ['One', 'short', 'published', undefined],
    ['One', `${text}<script>x</script>`, 'published', undefined],
    ['One', text, 'scheduled', undefined],
    ['One', text, 'scheduled', '2001-01-01T10:00'],
  ] as const)('rejects %s / %s', (title, content, status, publishAt) => {
    expect(getChapterEditorialError({ title, content, status, publishAt })).not.toBeNull();
  });
});
