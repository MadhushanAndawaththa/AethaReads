import { describe, expect, it } from 'vitest';
import { convertFinishedWord, singlishToSinhala } from './singlish';

describe('singlishToSinhala', () => {
  it.each([
    ['mama', 'මම'],
    ['gedhara', 'ගෙදර'],
    ['yanavaa', 'යනවා'],
    ['amma', 'අම්ම'],
    ['aadharaya', 'ආදරය'],
    ['lankaava', 'ලන්කාව'],
    ['laxkaava', 'ලංකාව'],
    ['kaema', 'කැම'],
    ['puthaa', 'පුතා'],
    ['kolaba', 'කොලබ'],
    ['kozdha', 'කොඳ'],
    ['kramaya', 'ක්\u200dරමය'],
    ['vaakyaya', 'වාක්\u200dයය'],
    ['paara', 'පාර'],
    ['oyaa', 'ඔයා'],
    ['eeka', 'ඒක'],
    ['mal', 'මල්'],
  ])('%s', (input, expected) => {
    expect(singlishToSinhala(input)).toBe(expected);
  });
});

describe('convertFinishedWord', () => {
  it('waits until the word is finished', () => {
    expect(convertFinishedWord('mama', 4)).toBeNull();
  });
  it('converts the word before the caret and keeps the text after it', () => {
    expect(convertFinishedWord('mama  යනවා', 5)).toEqual({ text: 'මම  යනවා', caret: 3 });
  });
  it('keeps Markdown around the word', () => {
    expect(convertFinishedWord('**mama**', 7)?.text).toBe('**මම**');
  });
  it('leaves web addresses alone', () => {
    expect(convertFinishedWord('https://aetha.lk ', 17)).toBeNull();
  });
});
