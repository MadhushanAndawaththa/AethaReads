import { expect, it } from 'vitest';
import { lines, paragraphs } from './paragraphs';

it('reads a paragraph line by line, and changes nothing in its text', () => {
  const root = document.createElement('div');
  root.innerHTML = '<p>One <em>two</em><br>\nthree<br>\n</p><p> </p><blockquote><p>four</p></blockquote>';
  const text = root.textContent;
  expect(paragraphs(root)).toHaveLength(2);
  for (let i = 0; i < 2; i++) expect(lines(root).map((line) => line.textContent?.trim())).toEqual(['One two', 'three', 'four']);
  expect(root.textContent).toBe(text);
  expect(root.querySelectorAll('br')).toHaveLength(2);
  expect(root.querySelector('em')?.textContent).toBe('two');
});
