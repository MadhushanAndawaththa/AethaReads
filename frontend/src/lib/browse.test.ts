import { describe, expect, it } from 'vitest';
import { browseUrl, kindUrl } from './browse';

describe('addresses of story lists', () => {
  it('names only what was chosen', () => {
    expect(browseUrl({})).toBe('/browse');
    expect(browseUrl({ genre: 'drama', language: '' })).toBe('/browse?genre=drama');
    expect(browseUrl({ genre: 'drama' }, 1)).toBe('/browse?genre=drama');
    expect(browseUrl({ genre: 'drama' }, 3)).toBe('/browse?genre=drama&page=3');
    expect(new URL(browseUrl({ tag: 'වැස්ස & හුළඟ' }), 'http://x').searchParams.get('tag')).toBe('වැස්ස & හුළඟ');
  });

  it('drops the filters that poems do not have, and keeps the rest', () => {
    const chosen = { language: 'si', genre: 'drama', length: 'short', status: 'ongoing', sort: 'rating' };
    expect(kindUrl(chosen, 'poetry')).toBe('/browse?language=si&type=poetry');
    expect(kindUrl({ ...chosen, sort: 'popular' }, 'poetry')).toBe('/browse?language=si&sort=popular&type=poetry');
    expect(new URL(kindUrl(chosen, 'short_story'), 'http://x').searchParams.get('sort')).toBe('rating');
    expect(new URL(kindUrl(chosen, 'short_story'), 'http://x').searchParams.get('genre')).toBe('drama');
    expect(new URL(kindUrl({ ...chosen, type: 'poetry' }), 'http://x').searchParams.has('type')).toBe(false);
  });
});
