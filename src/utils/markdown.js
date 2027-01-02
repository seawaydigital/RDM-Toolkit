import DOMPurify from 'dompurify';

// The Markdown renderer behind Markdown Preview and File to Markdown's preview.
// It covers headings, paragraphs, lists, quotes, fenced code, tables, rules and
// inline marks. Raw HTML in the source passes through to sanitizeMarkdownHtml(),
// which every caller must use before the result reaches the page.

export function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// (address "optional title"). The address may hold one level of brackets, as in
// https://en.wikipedia.org/wiki/Metadata_(disambiguation).
const TARGET = String.raw`\(((?:[^()\s]|\([^()\s]*\))+)(?:\s[^)]*)?\)`;

// Code and links are set aside before the emphasis marks are read, so an
// underscore or asterisk inside either one is left as it is. \u0000 cannot
// come from a text file the tools accept.
function renderInline(source) {
  const kept = [];
  const keep = html => `\u0000${kept.push(html) - 1}\u0000`;
  const text = source
    .replace(/\u0000/g, '')
    .replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, ticks, code) => keep(`<code>${escapeHtml(code.trim())}</code>`))
    .replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_, char) => keep(escapeHtml(char)))
    .replace(new RegExp(`!\\[([^\\]]*)\\]${TARGET}`, 'g'), (_, alt, src) => keep(`<img alt="${escapeHtml(alt)}" src="${escapeHtml(src)}"/>`))
    .replace(new RegExp(`\\[([^\\]]+)\\]${TARGET}`, 'g'), (_, label, href) => `${keep(`<a href="${escapeHtml(href)}">`)}${label}${keep('</a>')}`)
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![\p{L}\p{N}_])__(.+?)__(?![\p{L}\p{N}_])/gu, '<strong>$1</strong>')
    .replace(/\*(?!\s)(.+?)(?<!\s)\*/g, '<em>$1</em>')
    .replace(/(?<![\p{L}\p{N}_])_(?!\s)(.+?)(?<!\s)_(?![\p{L}\p{N}_])/gu, '<em>$1</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>');
  const restore = value => value.replace(/\u0000(\d+)\u0000/g, (_, i) => restore(kept[i]));
  return restore(text);
}

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function renderList(items) {
  const ordered = /\d/.test(items[0].marker);
  const base = items[0].indent;
  let html = '';
  for (let i = 0; i < items.length;) {
    const { text } = items[i];
    let next = i + 1;
    while (next < items.length && items[next].indent > base) next += 1;
    const nested = next > i + 1 ? renderList(items.slice(i + 1, next)) : '';
    html += `<li>${renderInline(text)}${nested}</li>`;
    i = next;
  }
  return ordered ? `<ol>${html}</ol>` : `<ul>${html}</ul>`;
}

const splitRow = line => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  .split(/(?<!\\)\|/).map(cell => renderInline(cell.trim()));

/**
 * Markdown → HTML (not yet sanitized). `headingOffset` lowers every heading by
 * that many levels, so a preview inside a page does not add a second h1 to it;
 * data-level keeps the original level for styling.
 */
export function renderMarkdown(source, { headingOffset = 0 } = {}) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;

  const startsBlock = at => /^\s{0,3}(```|~~~|#{1,6}\s|>)/.test(lines[at]) || RULE.test(lines[at]) || ITEM.test(lines[at]);

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i += 1; continue; }

    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
      i += 1;
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const shown = Math.min(6, level + headingOffset);
      out.push(`<h${shown}${headingOffset ? ` data-level="${level}"` : ''}>${renderInline(heading[2])}</h${shown}>`);
      i += 1;
      continue;
    }

    if (RULE.test(line)) { out.push('<hr/>'); i += 1; continue; }

    if (/^\s{0,3}>/.test(line)) {
      const quoted = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) quoted.push(lines[i++].replace(/^\s{0,3}>\s?/, ''));
      out.push(`<blockquote>${renderMarkdown(quoted.join('\n'), { headingOffset })}</blockquote>`);
      continue;
    }

    if (ITEM.test(line)) {
      const items = [];
      while (i < lines.length && lines[i].trim() !== '') {
        const item = lines[i].match(ITEM);
        if (item && !RULE.test(lines[i])) items.push({ indent: item[1].length, marker: item[2], text: item[3] });
        else if (startsBlock(i)) break;
        else items[items.length - 1].text += `\n${lines[i].trim()}`;
        i += 1;
      }
      out.push(renderList(items));
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_RULE.test(lines[i + 1])) {
      const head = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') rows.push(splitRow(lines[i++]));
      out.push(`<table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${
        rows.map(row => `<tr>${head.map((_, c) => `<td>${row[c] ?? ''}</td>`).join('')}</tr>`).join('')
      }</tbody></table>`);
      continue;
    }

    const paragraph = [];
    while (i < lines.length && lines[i].trim() !== '' && !(paragraph.length && startsBlock(i))) paragraph.push(lines[i++]);
    // Two spaces or a backslash at the end of a line ask for a line break.
    out.push(`<p>${renderInline(paragraph.join('\n')).replace(/(?: {2,}|\\)\n/g, '<br/>')}</p>`);
  }
  return out.join('\n');
}

// Every link opens in a new tab that gets no handle on this one. Setting this
// after sanitizing means raw HTML in the source cannot ask for rel="opener".
if (typeof DOMPurify.addHook === 'function') {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

/** Sanitized HTML from renderMarkdown(), as TrustedHTML where the browser has it. */
export function sanitizeMarkdownHtml(html) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'strong', 'em', 'del', 'code', 'pre',
      'ul', 'ol', 'li', 'blockquote', 'hr', 'a', 'img', 'br', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'data-level'],
    ALLOW_DATA_ATTR: false,
    FORCE_BODY: true,
    RETURN_TRUSTED_TYPE: true,
    // Only https, http, mailto, tel and relative addresses; no javascript: or data:
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });
}
