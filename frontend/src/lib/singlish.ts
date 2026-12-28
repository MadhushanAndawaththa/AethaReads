// Phonetic typing: "mama gedhara yanavaa" -> "මම ගෙදර යනවා".
// Follows the common "Singlish" scheme (UCSC/Helakuru style): t = ට, th = ත, d = ඩ, dh = ද.

const CONSONANTS: Record<string, string> = {
  zdh: 'ඳ', thh: 'ථ', dhh: 'ධ', chh: 'ඡ',
  zd: 'ඬ', zg: 'ඟ', zb: 'ඹ', zn: 'ඤ',
  kh: 'ඛ', gh: 'ඝ', ch: 'ච', jh: 'ඣ', th: 'ත', dh: 'ද', ph: 'ඵ', bh: 'භ', sh: 'ශ', Sh: 'ෂ', gn: 'ඥ',
  k: 'ක', g: 'ග', c: 'ච', j: 'ජ', t: 'ට', T: 'ඨ', d: 'ඩ', D: 'ඪ', n: 'න', N: 'ණ', p: 'ප', b: 'බ', B: 'ඹ',
  m: 'ම', y: 'ය', r: 'ර', l: 'ල', L: 'ළ', v: 'ව', w: 'ව', s: 'ස', S: 'ෂ', h: 'හ', f: 'ෆ', K: 'ඛ', G: 'ඝ', P: 'ඵ',
};

// [independent letter, sign after a consonant]
const VOWELS: Record<string, [string, string]> = {
  aee: ['ඈ', 'ෑ'], aae: ['ඈ', 'ෑ'],
  aa: ['ආ', 'ා'], ae: ['ඇ', 'ැ'], ai: ['ඓ', 'ෛ'], au: ['ඖ', 'ෞ'], ii: ['ඊ', 'ී'], ie: ['ඊ', 'ී'], uu: ['ඌ', 'ූ'],
  ee: ['ඒ', 'ේ'], ea: ['ඒ', 'ේ'], oo: ['ඕ', 'ෝ'], oe: ['ඕ', 'ෝ'],
  a: ['අ', ''], A: ['ඇ', 'ැ'], i: ['ඉ', 'ි'], I: ['ඊ', 'ී'], u: ['උ', 'ු'], U: ['ඌ', 'ූ'], e: ['එ', 'ෙ'], E: ['ඒ', 'ේ'], o: ['ඔ', 'ො'], O: ['ඕ', 'ෝ'],
};

const HAL = '්';
const ZWJ = '\u200d';

function match<T>(table: Record<string, T>, text: string, at: number): [string, T] | null {
  for (let size = 3; size > 0; size--) {
    const part = text.slice(at, at + size);
    if (part.length === size && Object.prototype.hasOwnProperty.call(table, part)) return [part, table[part]];
  }
  return null;
}

export function singlishToSinhala(word: string): string {
  let out = '';
  let at = 0;
  while (at < word.length) {
    if (word[at] === 'x') { out += 'ං'; at++; continue; }
    if (word[at] === 'H') { out += 'ඃ'; at++; continue; }

    const consonant = match(CONSONANTS, word, at);
    if (consonant) {
      at += consonant[0].length;
      out += consonant[1];
      // Rakaransaya and yansaya: a following r or y joins the consonant (kra, kya).
      const joiner = word[at];
      if ((joiner === 'r' || joiner === 'y') && consonant[0] !== 'r' && consonant[0] !== 'y' && match(VOWELS, word, at + 1)) {
        out += HAL + ZWJ + (joiner === 'r' ? 'ර' : 'ය');
        at++;
      }
      const vowel = match(VOWELS, word, at);
      if (vowel) { out += vowel[1][1]; at += vowel[0].length; } else { out += HAL; }
      continue;
    }

    const vowel = match(VOWELS, word, at);
    if (vowel) { out += vowel[1][0]; at += vowel[0].length; continue; }
    out += word[at++];
  }
  return out;
}

/**
 * Converts the English-letter word that ends just before the caret, once it has been
 * finished with a space or punctuation. Returns null when there is nothing to convert.
 */
export function convertFinishedWord(text: string, caret: number): { text: string; caret: number } | null {
  if (caret < 2 || /[A-Za-z]/.test(text[caret - 1])) return null;
  const found = /[A-Za-z]+$/.exec(text.slice(0, caret - 1));
  if (!found) return null;
  // Leave links, image names and the like alone.
  if (/[@/:.\\\d_]$/.test(text.slice(0, found.index))) return null;
  const converted = singlishToSinhala(found[0]);
  return {
    text: text.slice(0, found.index) + converted + text.slice(caret - 1),
    caret: found.index + converted.length + 1,
  };
}
