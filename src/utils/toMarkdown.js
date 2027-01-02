import { parseDelimited } from './csvParse.js';
import { escapeHtml } from './markdown.js';

// The text conversions behind File to Markdown that need no browser API.

/** Blank lines separate paragraphs; the text itself is never read as HTML. */
export function textToHtml(text) {
  return text.replace(/\r\n?/g, '\n').split(/\n\s*\n+/)
    .filter(block => block.trim())
    .map(block => `<p>${escapeHtml(block.trim()).replace(/\n/g, ' ')}</p>`)
    .join('');
}

export function csvToMarkdown(text) {
  const rows = parseDelimited(text);
  if (rows.length === 0) return '';
  // Escape backslashes first, then pipes: a cell ending in a backslash would
  // otherwise escape the column delimiter that follows it.
  // A Markdown table row is one line, so a line break in a cell becomes a space.
  const cell = value => value.trim().replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s*[\r\n]+\s*/g, ' ');
  const line = cells => `| ${cells.map(cell).join(' | ')} |`;
  return [line(rows[0]), `| ${rows[0].map(() => '---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}

/** Plain-text style: tables become one line of cells per row, images a marker. */
export function simplifyMarkdown(md) {
  return md
    .split('\n')
    .filter(line => !/^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(line) && !/^-{3,}$/.test(line))
    .map(line => (/^\|.*\|$/.test(line) ? line.slice(1, -1).trim() : line))
    .join('\n')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '[image]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Groups that hold document machinery, not text.
const RTF_SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'headerl',
  'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'generator', 'listtable', 'listoverridetable',
  'rsidtbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'fldinst', 'nonshppict']);
const RTF_TEXT = { par: '\n\n', sect: '\n\n', page: '\n\n', row: '\n', line: '\n', cell: ' | ', tab: ' ',
  emdash: '\u2014', endash: '\u2013', lquote: '\u2018', rquote: '\u2019', ldblquote: '\u201c', rdblquote: '\u201d', bullet: '\u2022' };
// Windows-1252 bytes 0x80-0x9F, which Latin-1 would turn into control characters.
const CP1252 = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
const cp1252 = byte => (byte >= 0x80 && byte <= 0x9f ? CP1252[byte - 0x80] : String.fromCharCode(byte));

/** The text of an RTF file. Word puts nearly every run of text in a { group }. */
export function rtfToText(rtf) {
  const token = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/g;
  let state = { skip: false, uc: 1 };
  const stack = [];
  let toSkip = 0; // fallback characters that follow a \u escape
  let out = '';
  const emit = (text) => {
    const shown = text.slice(Math.min(toSkip, text.length));
    toSkip -= text.length - shown.length;
    if (!state.skip) out += shown;
  };
  for (const [, word, number, hex, symbol, brace, text] of rtf.matchAll(token)) {
    if (brace === '{') { stack.push({ ...state }); toSkip = 0; }
    else if (brace === '}') { state = stack.pop() ?? state; toSkip = 0; }
    else if (word) {
      if (RTF_SKIP.has(word)) state.skip = true;
      else if (word === 'uc') state.uc = Number(number ?? 1);
      else if (word === 'u') {
        if (!state.skip) out += String.fromCharCode((Number(number) + 0x10000) % 0x10000);
        toSkip = state.uc;
      } else if (RTF_TEXT[word] && !state.skip) out += RTF_TEXT[word];
    } else if (hex) emit(cp1252(parseInt(hex, 16)));
    else if (symbol === '*') state.skip = true;
    else if (symbol === '~') emit('\u00a0');
    else if (symbol === '\\' || symbol === '{' || symbol === '}') emit(symbol);
    else if (text) emit(text);
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * One page of pdf.js text items → HTML. A line counts as a heading when its type
 * is clearly larger than the size most of the page's characters are set in.
 */
export function pdfTextToHtml(items) {
  const lines = new Map();
  const charsAtSize = new Map();
  for (const item of items) {
    if (!item.str) continue;
    const [, , , , x, baseline] = item.transform;
    const y = Math.round(baseline / 5) * 5;
    const size = item.height || 0;
    const line = lines.get(y) ?? { text: '', size: 0, end: null };
    lines.set(y, line);
    // pdf.js splits a line into runs. Join them as they are, and add a space only
    // where the page leaves a gap, or one word can come out as two.
    if (line.end !== null && x - line.end > (size || 10) * 0.15 && !/\s$/.test(line.text) && !/^\s/.test(item.str)) line.text += ' ';
    line.text += item.str;
    line.end = x + (item.width || 0);
    line.size = Math.max(line.size, size);
    const chars = item.str.trim().length;
    if (chars) charsAtSize.set(Math.round(size), (charsAtSize.get(Math.round(size)) ?? 0) + chars);
  }
  const body = [...charsAtSize].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;
  return [...lines].sort((a, b) => b[0] - a[0])
    .filter(([, line]) => line.text.trim())
    .map(([, line]) => {
      const tag = line.size > body * 1.2 ? 'h2' : 'p';
      return `<${tag}>${escapeHtml(line.text.trim())}</${tag}>`;
    })
    .join('');
}
