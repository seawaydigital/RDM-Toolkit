import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { assertPrintable, unsupportedCharacters, wrapText } from '../src/utils/pdfText.js';

const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);

test('French and common punctuation print; other scripts are named, not turned into "?"', () => {
  assert.deepEqual(unsupportedCharacters(font, 'Étude « cœur » – “l’été” 5 €\nçà'), []);
  assert.deepEqual(unsupportedCharacters(font, 'Łódź ᐊ', 'Ł'), ['Ł', 'ź', 'ᐊ']);
  assert.doesNotThrow(() => assertPrintable(font, 'Draft', undefined, ''));
  assert.throws(() => assertPrintable(font, 'Łódź'), (e) => /Ł ź/.test(e.userMessage));
});

test('wraps long titles inside the page and keeps typed line breaks', () => {
  const title = 'Community perspectives on water quality monitoring in Northwestern Ontario';
  const lines = wrapText(font, `${title}\n\nA case study`, 26, 400);
  assert.ok(lines.length > 4);
  for (const line of lines) assert.ok(font.widthOfTextAtSize(line, 26) <= 400, line);
  assert.equal(lines.slice(0, -2).join(' '), title);
  assert.deepEqual(lines.slice(-2), ['', 'A case study']);
  const cut = wrapText(font, 'x'.repeat(200), 26, 400);
  assert.equal(cut.join(''), 'x'.repeat(200));
  assert.ok(cut.every((line) => font.widthOfTextAtSize(line, 26) <= 400));
});
