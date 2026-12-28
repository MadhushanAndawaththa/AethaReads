import { describe, expect, it } from 'vitest';
import { legacyFont, legacyToUnicode } from './legacyFonts';

describe('old Sinhala and Tamil fonts', () => {
  it('knows them by name', () => {
    for (const name of ['FMAbhaya', 'FM Abhaya x', '"FMMalithi x"', 'fm-bindumathi']) expect(legacyFont(name), name).toBe('fm');
    for (const name of ['Bamini', 'Baamini', 'TAMu_Bamini']) expect(legacyFont(name), name).toBe('bamini');
    for (const name of ['Iskoola Pota', 'Nirmala UI', 'Arial', 'Fm', 'FM', '', undefined]) expect(legacyFont(name), name).toBeNull();
  });

  it('reads FM Abhaya', () => {
    const cases: Record<string, string> = {
      'uu f.or hkjd': 'මම ගෙදර යනවා',
      wdhqfndajka: 'ආයුබෝවන්',
      "o<od ud,s.dj msysgd we;s uykqjr k.rhu hqfkiafldaj úiska f,dal Wreuhla f,i kï lr we;'":
        'දළදා මාලිගාව පිහිටා ඇති මහනුවර නගරයම යුනෙස්කෝව විසින් ලෝක උරුමයක් ලෙස නම් කර ඇත.',
      'm%ñ;slrK mÍlaIK ;lafiare lsÍu i|yd Ndú;d lrk ixLHdk l%ufõo oelafjk': 'ප්‍රමිතිකරණ පරීක්ෂණ තක්සේරු කිරීම සඳහා භාවිතා කරන සංඛ්‍යාන ක්‍රමවේද දැක්වෙන',
    };
    for (const [typed, meant] of Object.entries(cases)) expect(legacyToUnicode(typed, 'fm')).toBe(meant);
  });

  it('reads Bamini', () => {
    const cases: Record<string, string> = { 'jkpo;': 'தமிழ்', 'tzf;fk;': 'வணக்கம்', 'nts;sk;': 'வெள்ளம்', 'nfhOk;G': 'கொழும்பு' };
    for (const [typed, meant] of Object.entries(cases)) expect(legacyToUnicode(typed, 'bamini')).toBe(meant);
  });
});
