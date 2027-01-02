import test from 'node:test';
import assert from 'node:assert/strict';
import { csvToMarkdown, pdfTextToHtml, rtfToText, simplifyMarkdown, textToHtml } from '../src/utils/toMarkdown.js';

test('plain text keeps anything that looks like a tag', () => {
  assert.equal(textToHtml('if x<5 then <P03> said\nmore\n\n\nnext'),
    '<p>if x&lt;5 then &lt;P03&gt; said more</p><p>next</p>');
});

test('simplifying a table keeps hyphens, dates and phone numbers', () => {
  const table = csvToMarkdown('name,date,phone\nAnne-Marie,2026-01-05,807-555-0142\nx,-3,"a|b"');
  assert.equal(simplifyMarkdown(table),
    'name | date | phone\nAnne-Marie | 2026-01-05 | 807-555-0142\nx | -3 | a\\|b');
});

test('RTF: text inside groups, accents, Unicode escapes and skipped tables', () => {
  const rtf = String.raw`{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Calibri;}}{\colortbl;\red0\green0\blue0;}{\*\generator Word;}{\info{\author Jane}}`
    + String.raw`\pard{\b Bold} plain {\i caf\'e9}\par{\rtlch\ltrch He said \ldblquote yes\rdblquote . \u233?t\u233?}\par 50% \{set\}}`;
  assert.equal(rtfToText(rtf), 'Bold plain café\n\nHe said “yes”. été\n\n50% {set}');
});

test('PDF text: a page in one size has no headings', () => {
  const item = (str, x, y, height = 12, width = str.length * 6) => ({ str, height, width, transform: [1, 0, 0, 1, x, y] });
  assert.equal(pdfTextToHtml([item('First line', 50, 700), item('Second line', 50, 680)]),
    '<p>First line</p><p>Second line</p>');
  assert.equal(pdfTextToHtml([item('Title', 50, 720, 20), item('Body text that is longer', 50, 690)]),
    '<h2>Title</h2><p>Body text that is longer</p>');
});

test('PDF text: runs of one word are joined, and gaps become spaces', () => {
  const run = (str, x, width) => ({ str, height: 12, width, transform: [1, 0, 0, 1, x, 700] });
  assert.equal(pdfTextToHtml([run('of', 50, 12), run('fi', 62, 9), run('ce', 71, 12), run('hours', 95, 30)]), '<p>office hours</p>');
});
