import { deflateRawSync } from 'zlib';
import { describe, expect, it } from 'vitest';
import { readDocx, readOldFontPaste } from './docx';

/** A zip archive like the ones Word (packed) and some other programs (not packed) write. */
function zip(files: Record<string, string>, packed = true): ArrayBuffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = packed ? deflateRawSync(Buffer.from(text)) : Buffer.from(text);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(packed ? 8 : 0, 8);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(4, 28); // an extra field, which the reader has to skip
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(packed ? 8 : 0, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(at, 42);
    parts.push(local, Buffer.from(name), Buffer.alloc(4), data);
    index.push(central, Buffer.from(name));
    at += 34 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...index, end])).buffer;
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const word = (body: string, styles = '', packed = true) => zip({
  '[Content_Types].xml': '<Types/>',
  'word/document.xml': `<?xml version="1.0"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`,
  'word/styles.xml': `<w:styles ${W}>${styles}</w:styles>`,
}, packed);
const run = (text: string, format = '') => `<w:r><w:rPr>${format}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const font = (name: string) => `<w:rFonts w:ascii="${name}" w:hAnsi="${name}"/>`;
const p = (...runs: string[]) => `<w:p>${runs.join('')}</w:p>`;

const STYLES = `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi"/></w:rPr></w:rPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Old"><w:name w:val="Old Sinhala"/><w:basedOn w:val="Normal"/><w:rPr>${font('FMAbhaya')}</w:rPr></w:style>`;

describe('a chapter from a Word file', () => {
  // Shaped like a file saved by Word 16: it cuts sentences into pieces wherever the font changes.
  const chapter = `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${run('පළමු', font('Nirmala UI'))}${run(' ')}${run('පරිච්ඡේදය', font('Nirmala UI'))}</w:p>`
    + p(run('She said '), run('never', '<w:b/>'), run(' again', '<w:i/>'), run(', and meant it.'))
    + p(run('- '), run('ඔයා', font('Nirmala UI')), run(' එනවද?'))
    + p(run('* * *'))
    + p('<w:r><w:t>First line</w:t></w:r><w:r><w:br/><w:t>second line</w:t></w:r>')
    + p()
    + p(run('hqfkiafldaj ', font('FMAbhaya')), run('ú', font('FMAbhaya')), run('iska', font('FMAbhaya')))
    + p(run('tzf;fk;', font('Bamini')))
    + '<w:p><w:pPr><w:pStyle w:val="Old"/></w:pPr><w:r><w:t>uu f.or hkjd</w:t></w:r></w:p>'
    + '<w:tbl><w:tr><w:tc>' + p(run('In a table &amp; safe')) + '</w:tc></w:tr></w:tbl>'
    + `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${run('Later')}</w:p>`
    + p('<w:del><w:r><w:delText>gone</w:delText></w:r></w:del>', `<w:ins>${run('kept')}</w:ins>`);

  it('keeps paragraphs, stress and scene breaks, and changes old fonts to Unicode', async () => {
    expect(await readDocx(word(chapter, STYLES))).toEqual({
      title: 'පළමු පරිච්ඡේදය',
      font: 'FMAbhaya',
      text: ['She said **never** *again*, and meant it.', '- ඔයා එනවද?', '---', 'First line\nsecond line', 'යුනෙස්කෝව විසින්', 'வணக்கம்',
        'මම ගෙදර යනවා', 'In a table & safe', '## Later', 'kept'].join('\n\n'),
    });
  });

  it('reads files that are not packed', async () => {
    expect((await readDocx(word(chapter, STYLES, false))).title).toBe('පළමු පරිච්ඡේදය');
  });

  it('ignores bold when everything is bold', async () => {
    expect((await readDocx(word(p(run('All of it', '<w:b/>')) + p(run('is bold', '<w:b/>'))))).text).toBe('All of it\n\nis bold');
  });

  it('finds the separate bold switch for Sinhala', async () => {
    const { text } = await readDocx(word(p(run('එදා '), run('කවුරුත්', '<w:bCs/>'), run(' ආවේ නැහැ. '), run('Nobody at all came', '<w:bCs/>'))));
    expect(text).toBe('එදා **කවුරුත්** ආවේ නැහැ. Nobody at all came');
  });

  it('takes every paragraph of a poem for a line, and an empty one for the end of a verse', async () => {
    const poem = p(run('වැස්ස')) + p(run('එනකොට')) + p() + p() + p(run('මම ගෙදර')) + p(run('***')) + p(run('නැහැ'));
    expect((await readDocx(word(poem), true)).text).toBe('වැස්ස\nඑනකොට\n\nමම ගෙදර\n\n---\n\nනැහැ');
    expect((await readDocx(word(poem))).text).toBe('වැස්ස\n\nඑනකොට\n\nමම ගෙදර\n\n---\n\nනැහැ');
    // Lines broken with Shift and Enter: here a paragraph is a verse.
    const verses = p('<w:r><w:t>One</w:t><w:br/><w:t>two</w:t></w:r>') + p(run('three'));
    expect((await readDocx(word(verses), true)).text).toBe('One\ntwo\n\nthree');
  });

  it('refuses other files', async () => {
    await expect(readDocx(new TextEncoder().encode('%PDF-1.7 not a Word file').buffer as ArrayBuffer)).rejects.toThrow();
    await expect(readDocx(zip({ 'xl/workbook.xml': '<workbook/>' }))).rejects.toThrow();
  });
});

describe('text copied from Word', () => {
  const copied = (font: string, text: string) => `<html><head><style>p.MsoNormal, li.MsoNormal {margin:0; font-family:"Calibri",sans-serif;}</style></head>
    <body lang=EN-US><p class=MsoNormal><span style='font-size:14.0pt;font-family:"${font}"'>${text}<o:p></o:p></span></p><p class=MsoNormal>Next&nbsp;one</p></body></html>`;

  it('changes the old fonts', () => {
    expect(readOldFontPaste(copied('FMAbhaya', 'uu f.or\nhkjd'))).toEqual({ title: '', text: 'මම ගෙදර යනවා\n\nNext one', font: 'FMAbhaya' });
  });

  it('keeps the lines of a poem together', () => {
    const line = (text: string) => `<p class=MsoNormal><span style='font-family:"FMAbhaya"'>${text}<o:p></o:p></span></p>\n`;
    const html = `<html><body>\n${line('uu')}${line('f.or')}${line('<o:p>&nbsp;</o:p>')}${line('hkjd')}</body></html>`;
    expect(readOldFontPaste(html, true)?.text).toBe('මම\nගෙදර\n\nයනවා');
    expect(readOldFontPaste(html)?.text).toBe('මම\n\nගෙදර\n\nයනවා');
  });

  it('leaves every other text to the browser', () => {
    expect(readOldFontPaste(copied('Nirmala UI', 'මම ගෙදර යනවා'))).toBeNull();
    expect(readOldFontPaste('<p>FM radio and Bamini, the singer</p>')).toBeNull();
    expect(readOldFontPaste('')).toBeNull();
  });
});
