import { describe, expect, it } from 'vitest';
import { languageOf, pickVoice, speechPieces } from './speech';

const voice = (name: string, lang: string, isDefault = false) => ({ name, lang, default: isDefault }) as SpeechSynthesisVoice;

describe('reading aloud', () => {
  it('knows the language of a text by its letters', () => {
    expect(languageOf('අන්තිම bus එක ගියා')).toBe('si');
    expect(languageOf('கடைசி பேருந்து')).toBe('ta');
    expect(languageOf('The last bus')).toBe('en');
    expect(languageOf('… 14 —')).toBeNull();
  });

  it('cuts long text at sentences, then commas, then words, and loses nothing', () => {
    const text = 'One. "Two!" Three, which is quite a bit longer, has commas; and four never stops for any reason at all until the very end.';
    const pieces = speechPieces(text, 40);
    expect(pieces.every((piece) => piece.length <= 40)).toBe(true);
    expect(pieces.slice(0, 2)).toEqual(['One. "Two!" Three,', 'which is quite a bit longer,']);
    expect(pieces.join(' ')).toBe(text);
  });

  it('has nothing to say for signs alone', () => {
    expect(speechPieces('* * *')).toEqual([]);
    expect(speechPieces('…')).toEqual([]);
  });

  it('prefers a Sri Lankan voice, then a natural one', () => {
    const voices = [voice('Tamil India Natural', 'ta-IN'), voice('Tamil Sri Lanka', 'ta_LK'), voice('Robot', 'en-US', true), voice('English Natural', 'en-GB')];
    expect(pickVoice(voices, 'ta')?.name).toBe('Tamil Sri Lanka');
    expect(pickVoice(voices, 'en')?.name).toBe('English Natural');
    expect(pickVoice(voices, 'si')).toBeNull();
  });
});
