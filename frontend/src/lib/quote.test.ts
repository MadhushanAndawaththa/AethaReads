import { describe, expect, it } from 'vitest';
import { fitsPicture, layOut, QUOTE_HEIGHT } from './quote';

/** Every letter is half as wide as it is tall. */
const ctx = () => {
  const fake = { font: '', measureText: (text: string) => ({ width: text.length * parseInt(fake.font, 10) * 0.5 }) };
  return fake as unknown as CanvasRenderingContext2D;
};
const verses = (count: number, line = 'Rain on the roof') => Array.from({ length: count }, () => Array(4).fill(line).join('\n')).join('\n\n');

describe('a text as a picture', () => {
  it('has a short line in large letters', () => {
    expect(layOut(ctx(), 'The last bus left.', 'serif')).toMatchObject({ size: 76, lines: ['The last bus left.'], height: QUOTE_HEIGHT });
  });

  it('keeps the lines and the verses of a poem', () => {
    const { lines, size, height } = layOut(ctx(), verses(3), 'serif');
    expect(lines.filter(Boolean)).toHaveLength(12);
    expect(lines.indexOf('')).toBe(4);
    expect(lines.lastIndexOf('')).toBe(9);
    expect(size).toBeGreaterThanOrEqual(40);
    expect(height).toBe(QUOTE_HEIGHT);
  });

  it('grows taller for a long poem, before the letters get too small', () => {
    const { size, height, tall } = layOut(ctx(), verses(6), 'serif');
    expect(height).toBeGreaterThan(QUOTE_HEIGHT);
    expect(size).toBeGreaterThanOrEqual(24);
    expect(tall).toBeLessThan(height);
  });

  it('is offered for what still reads well in one', () => {
    const html = (lines: number) => `<p>${Array(lines).fill('Rain on the roof').join('<br>')}</p>`;
    expect(fitsPicture(html(14))).toBe(true);
    expect(fitsPicture(html(40))).toBe(false);
    expect(fitsPicture(`<p>${'word '.repeat(300)}</p>`)).toBe(false);
  });
});
