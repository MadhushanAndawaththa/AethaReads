// Before Unicode, Sinhala and Tamil were typed as English letters that a special font
// drew as Sinhala or Tamil. Many writers still have their stories in such Word files.
// Without the font they read "uu f.or hkjd", so the text is changed to Unicode here.
//
// Sinhala: the FM fonts (FM Abhaya and its family). The key table is adapted from
//   Pandukabhaya, https://github.com/akuruAI/pandukabhaya, Copyright (c) 2024 akuruAI, and
//   legacy-fonts-to-unicode, https://github.com/osamamumtaz01/legacy-fonts-to-unicode,
//   Copyright (c) 2026 Osama Mumtaz.
// Tamil: Bamini. The key table is adapted from
//   aril, https://github.com/digital-tamil/aril, by Sanjaiyan Parthipan.
// All three are used under the MIT License:
//   Permission is hereby granted, free of charge, to any person obtaining a copy of this
//   software and associated documentation files (the "Software"), to deal in the Software
//   without restriction, including without limitation the rights to use, copy, modify,
//   merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
//   permit persons to whom the Software is furnished to do so, subject to the following
//   conditions: The above copyright notice and this permission notice shall be included in
//   all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
//   WITHOUT WARRANTY OF ANY KIND.

export type LegacyFont = 'fm' | 'bamini';

/** The old encoding a font uses, or null for every font that shows real letters. */
export function legacyFont(name: string | null | undefined): LegacyFont | null {
  const plain = (name ?? '').replace(/["'\s_-]/g, '').toLowerCase();
  if (/^fm[a-z]/.test(plain)) return 'fm';
  return /baa?mini/.test(plain) ? 'bamini' : null;
}

export function legacyToUnicode(text: string, font: LegacyFont): string {
  return font === 'fm' ? fmToUnicode(text) : baminiToUnicode(text);
}

// ── FM Abhaya ─────────────────────────────────────────────
const ZWJ = '\u200d';
const AL = '්';
const JOIN = AL + ZWJ;
// Stand-ins for signs that are typed in another place than where Unicode puts them.
const KOMBUVA = '\ue000'; // ෙ, typed before its consonant
const REPAYA = '\ue001'; // typed after its consonant
const PREFIX = '\ue002'; // turns the next letter into its sanyaka or touching form

const FM: Record<string, string> = {
  // consonants
  l: 'ක', L: 'ඛ', '.': 'ග', '>': 'ඝ', X: 'ඞ', Õ: 'ඟ', p: 'ච', P: 'ඡ', c: 'ජ', '®': 'ඣ', CO: 'ඣ', '[': 'ඤ', Ø: 'ඤ',
  '{': 'ඥ', '×': 'ඥ', g: 'ට', G: 'ඨ', v: 'ඩ', V: 'ඪ', K: 'ණ', '~': 'ඬ', ';': 'ත', ':': 'ථ', o: 'ද', O: 'ධ', k: 'න',
  '|': 'ඳ', '\\': 'ඳ', m: 'ප', M: 'ඵ', n: 'බ', N: 'භ', u: 'ම', U: 'ඹ', h: 'ය', r: 'ර', ',': 'ල', j: 'ව', Y: 'ශ',
  I: 'ෂ', i: 'ස', y: 'හ', '<': 'ළ', '*': 'ෆ', '`': PREFIX,
  // vowels; the others are put together in FM_JOINED
  w: 'අ', b: 'ඉ', B: 'ඊ', W: 'උ', R: 'ඍ', Ì: 'ඏ', Ï: 'ඐ', t: 'එ', T: 'ඔ', '´': 'ඕ',
  // half letters and touching letters
  C: `ක${JOIN}`, F: `ත${JOIN}`, J: `න${JOIN}`, Ë: `ක${JOIN}ෂ`, '†': `ත${JOIN}ථ`, '…': `ත${JOIN}ව`, '‡': `න${JOIN}ද`,
  '„': `ද${JOIN}ව`, Š: `ද${JOIN}ධ`, ø: `ද${JOIN}ර`, 'ˆ': `න${JOIN}දා`, '‹': `ද${JOIN}ධි`, '‰': `ද${JOIN}වි`,
  '“': `ර${JOIN}ණ`, '›': `ශ${JOIN}රී`, H: `${JOIN}ය`, '%': `${JOIN}ර`, _: REPAYA, œ: `${JOIN}ය${REPAYA}`, '¾': `ර${AL}`,
  // signs
  f: KOMBUVA, a: AL, A: AL, d: 'ා', e: 'ැ', E: 'ෑ', s: 'ි', S: 'ී', q: 'ු', '=': 'ු', Q: 'ූ', '+': 'ූ', D: 'ෘ',
  '!': 'ෟ', x: 'ං', '#': 'ඃ', '½': 'ඃ', ' ‘': 'ි', ' ’': 'ී', re: 'රු', rE: 'රූ', '/': 'රැ', '?': 'රෑ',
  // a letter and its sign in one key
  '¢': 'ඳි', '£': 'ඳී', '§': 'දී', '¨': 'ලු', ª: 'ඳූ', '¯': 'ඣි', ˉ: 'ඣි', '°': 'ඣී', '±': 'දැ', À: 'ඨි', Á: 'ඨී', Â: 'ඡී',
  Ä: 'ඛ්', Å: 'ඛි', Æ: 'ලූ', Ç: 'ඛී', È: 'දි', É: 'ච්', Ê: 'ජ්', Í: 'රී', Î: 'ඪි', Ð: 'ඪී', Ñ: 'චි', Ò: 'ථී', Ó: 'ථි',
  Ô: 'ජී', Ö: 'චී', Ù: 'ඞ්', Ú: 'ඵී', Ü: 'ට්', Ý: 'ඵි', Þ: 'දා', ß: 'රි', à: 'ටී', á: 'ටි', â: 'ඩ්', ã: 'ඞී', ä: 'ඩි',
  å: 'ඬ්', ç: 'ඬි', è: 'ධ්', é: 'ඬී', ê: 'ධි', ë: 'ධී', ì: 'බි', í: 'බ්', î: 'බී', ï: 'ම්', ð: 'ජි', ñ: 'මි', ò: 'ඹ්',
  ó: 'මී', ô: 'ඹි', õ: 'ව්', ö: 'ඹී', '÷': 'ඳු', ù: 'වී', ú: 'වි', û: 'ඤු', ü: 'ඤූ', ý: 'ඡි', þ: 'ඡ්', ÿ: 'දු', '¥': 'දූ',
  ƒ: 'ඳැ', Œ: 'ණී', '‚': 'ණි', '¿': 'ළු',
  // punctuation: its usual keys are letters in these fonts
  "'": '.', '"': ',', $: '/', '&': ')', '(': ':', ')': '*', '@': '?', ']': '%', '^': '(', '}': '=', '¦': ';', æ: '!',
  '¬': '+', '«': '×', '∙': '×', '\u00ad': '÷', '−': '÷', '¡': '•', '²': '•', '¤': '–', '³': '⋆', '˜': '"', '—': '"',
  '™': '{', š: '}', Z: '’', z: '‘', '•': 'x', µ: 'i', '¶': 'v', '¸': 'I', '¹': 'V', º: 'X',
};

const escaped = (key: string) => key.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
const FM_KEY = new RegExp(Object.keys(FM).sort((a, b) => b.length - a.length).map(escaped).join('|'), 'g');

// Old files sometimes hold the control codes behind these Windows characters.
const WINDOWS: Record<number, string> = {
  0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ',
  0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ',
};

const LETTER = '[\u0d9a-\u0dc6]';
const SIGN = '[\u0dca\u0dcf-\u0ddf\u0df2\u0df3]';
const CLUSTER = `${LETTER}(?:${JOIN}${LETTER})*`;
const PREFIXED: Record<string, string> = {
  ග: 'ඟ', ජ: 'ඦ', ඡ: 'ඦ', ඩ: 'ඬ', ද: 'ඳ', ධ: `ද${JOIN}ධ`, ව: `ද${JOIN}ව`, ඨ: `ට${JOIN}ඨ`,
};
const FM_ORDER: [RegExp, string][] = [
  [new RegExp(`(${SIGN}+)(${JOIN}[යර])`, 'g'), '$2$1'],
  [new RegExp(`(${CLUSTER})((?:${SIGN}|[ංඃ])*)${REPAYA}`, 'g'), `ර${JOIN}$1$2`],
  [new RegExp(`${KOMBUVA}${KOMBUVA}(${CLUSTER})`, 'g'), '$1ෛ'],
  [new RegExp(`${KOMBUVA}(${CLUSTER})`, 'g'), '$1ෙ'],
  [new RegExp(`${KOMBUVA}එ`, 'g'), 'ඓ'],
  [new RegExp(KOMBUVA, 'g'), 'ෙ'],
  [new RegExp(REPAYA, 'g'), ''],
];
const FM_JOINED: [string, string][] = [
  ['ෘෘ', 'ෲ'], ['අා', 'ආ'], ['අැ', 'ඇ'], ['අෑ', 'ඈ'], ['උෟ', 'ඌ'], ['ඍෘ', 'ඎ'], [`එ${AL}`, 'ඒ'], ['ඔෟ', 'ඖ'], [`ඔ${AL}`, 'ඕ'],
];

function fmToUnicode(text: string): string {
  let out = text
    .replace(/[\u0080-\u009f]/g, (code) => WINDOWS[code.charCodeAt(0)] ?? code)
    .replace(FM_KEY, (key) => FM[key])
    .replace(new RegExp(`${PREFIX}(${LETTER}?)`, 'g'), (_, letter: string) => PREFIXED[letter] ?? letter);
  for (const [found, order] of FM_ORDER) out = out.replace(found, order);
  for (const [parts, whole] of FM_JOINED) out = out.replaceAll(parts, whole);
  return out.normalize('NFC'); // joins ෙ with ් ා ෟ
}

// ── Bamini ────────────────────────────────────────────────
const PULLI = '்';
const BAMINI_LETTER: Record<string, string> = {
  f: 'க', q: 'ங', r: 'ச', '[': 'ஜ', Q: 'ஞ', l: 'ட', z: 'ண', j: 'த', e: 'ந', d: 'ன', g: 'ப', k: 'ம', a: 'ய', u: 'ர',
  y: 'ல', s: 'ள', t: 'வ', o: 'ழ', w: 'ற', '`': 'ஹ', '\\': 'ஷ', ']': 'ஸ',
};
const BAMINI_SYLLABLE: Record<string, string> = {
  F: 'கு', R: 'சு', L: 'டு', Z: 'ணு', J: 'து', E: 'நு', D: 'னு', G: 'பு', K: 'மு', A: 'யு', U: 'ரு', Y: 'லு', S: 'ளு',
  O: 'ழு', W: 'று', T: 'வு', $: 'கூ', '#': 'சூ', '^': 'டூ', '%': 'மூ', '&': 'ரூ', '*': 'ழூ', b: 'டி', B: 'டீ',
};
const BAMINI_AFTER: Record<string, string> = { h: 'ா', p: 'ி', P: 'ீ', ';': PULLI, '{': 'ு', _: 'ூ', '+': 'ூ' };
const BAMINI_BEFORE: Record<string, string> = { n: 'ெ', N: 'ே', i: 'ை' };
const BAMINI_OTHER: Record<string, string> = {
  m: 'அ', M: 'ஆ', ',': 'இ', '<': 'ஈ', c: 'உ', C: 'ஊ', v: 'எ', V: 'ஏ', I: 'ஐ', x: 'ஒ', X: 'ஓ', '/': 'ஃ', '=': 'ஸ்ரீ',
  H: 'ர்', '>': ',', '@': ';', '–': '-',
};

function baminiToUnicode(text: string): string {
  let out = '';
  let at = 0;
  const has = (table: Record<string, string>, key: string | undefined): key is string => key !== undefined && Object.hasOwn(table, key);
  /** The letter at a place; `plain` when it can still take a vowel sign. */
  const letter = (from: number): { text: string; plain: boolean; end: number } | null => {
    const key = text[from];
    if (text.startsWith('f;\\', from)) return { text: 'க்ஷ', plain: true, end: from + 3 };
    // ா drawn before ி ீ ் is the old shape of ர
    if (key === 'h' && 'pP;'.includes(text[from + 1] || ' ')) return { text: 'ர', plain: true, end: from + 1 };
    if (has(BAMINI_LETTER, key)) return { text: BAMINI_LETTER[key], plain: true, end: from + 1 };
    if (has(BAMINI_SYLLABLE, key)) return { text: BAMINI_SYLLABLE[key], plain: false, end: from + 1 };
    return null;
  };

  while (at < text.length) {
    const key = text[at];
    if (has(BAMINI_BEFORE, key)) {
      const base = letter(at + 1);
      if (!base?.plain) {
        out += BAMINI_BEFORE[key];
        at++;
        continue;
      }
      const next = text[base.end];
      let sign = BAMINI_BEFORE[key];
      at = base.end;
      if (key !== 'i' && next === 'h') {
        sign = key === 'n' ? 'ொ' : 'ோ';
        at++;
      } else if (key === 'n' && next === 's' && !has(BAMINI_AFTER, text[base.end + 1])) {
        // The second half of ௌ looks like ள. With a sign of its own it is ள, as in வெள்ளம்.
        sign = 'ௌ';
        at++;
      }
      out += base.text + sign;
      continue;
    }
    if (text.startsWith('xs', at)) {
      out += 'ஔ';
      at += 2;
      continue;
    }
    const base = letter(at);
    if (!base) {
      out += BAMINI_AFTER[key] ?? BAMINI_OTHER[key] ?? key;
      at++;
      continue;
    }
    at = base.end;
    const next = text[at];
    if (!base.plain) {
      const long = base.text.endsWith('ு') && (next === 'h' || next === '}' || next === '+');
      out += long ? `${base.text.slice(0, -1)}ூ` : base.text;
      if (long) at++;
    } else if (base.text === 'ஞ' && next === 'c') {
      const long = text[at + 1] === '}';
      out += base.text + (long ? 'ூ' : 'ு');
      at += long ? 2 : 1;
    } else if (has(BAMINI_AFTER, next) && !(next === 'h' && 'pP;'.includes(text[at + 1] || ' '))) {
      out += base.text + BAMINI_AFTER[next];
      at++;
    } else {
      out += base.text;
    }
  }
  return out.normalize('NFC');
}
