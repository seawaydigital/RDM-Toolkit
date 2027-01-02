// Finding and replacing identifiers in free text, for De-identify Research
// Data. Pure functions, tested in tests/deidentifyText.test.mjs.

// A capitalised word in any script, so "Élise" and "José" count. The lookarounds
// stand in for \b, which only knows unaccented letters.
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';
const WORD = "\\p{Lu}[\\p{L}\\p{M}'’\\-]*\\p{L}";
const PARTICLE = '(?:van|von|de|der|den|du|des|da|dos|das|di|la|le|les|el|al|zu)';
const GAP = '[ \\t\\u00A0]+';
// Further parts of a name: an initial ("J."), or a word with any particles before it.
const MORE = `(?:${GAP}(?:\\p{Lu}\\.|(?:${PARTICLE}${GAP})*${WORD}))`;
const TITLE = '(?:Dr|Mr|Mrs|Ms|Mx|Prof|Professor|Elder|Chief|Mme|Mlle|M|Dre)';
// Words that start a sentence rather than a name. Without this, "Then Jane Doe"
// and "Jane Doe" would be coded as two people.
const NOT_FIRST = `(?!(?:The|Then|This|That|These|Those|There|When|Where|While|What|Who|Why|How|Which|In|On|At|After|Before|But|And|As|If|We|He|She|They|It|Our|My|His|Her|Their|Your|With|From|For|To|By|Since|Because|However|Also|Later|Today|Yesterday|Il|Elle|Ils|Elles|Nous|Vous|Et|Mais|Puis|Dans|Pour|Avec|Après|Avant|Quand)${END})`;
const NAME = [
  `${START}${TITLE}\\.?${GAP}${WORD}${MORE}*${END}`,
  `${START}${NOT_FIRST}${WORD}${MORE}*${GAP}(?:${PARTICLE}${GAP})*${WORD}${END}`,
  // A name split by a line wrap: one capitalised word each side.
  `${START}${NOT_FIRST}${WORD}[ \\t]*\\r?\\n[ \\t]*${WORD}${END}`,
].join('|');

const MONTH = '(?:jan(?:uary|vier)?|f[eé]v(?:rier)?|feb(?:ruary)?|mar(?:ch|s)?|apr(?:il)?|avr(?:il)?|may|mai|june?|juin|july?|juil(?:let)?|aug(?:ust)?|ao[uû]t|sept?(?:ember|embre)?|oct(?:ober|obre)?|nov(?:ember|embre)?|d[eé]c(?:ember|embre)?)';

export const DETECTION_PATTERNS = [
  { type: 'email', label: 'Email address', code: 'Email',
    regex: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu },
  { type: 'url', label: 'Web address', code: 'Link',
    regex: /(?:https?:\/\/|www\.)[^\s,;"'<>]+/gi },
  { type: 'sin', label: 'Possible Social Insurance Number', code: 'SIN',
    regex: /(?<!\d)\d{3}[-\s]?\d{3}[-\s]?\d{3}(?!\d)/g },
  { type: 'phone', label: 'Phone number', code: 'Phone',
    regex: /(?<![\d+])(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)?\d{3}[-.\s]?\d{4}(?!\d)|\+\d{1,3}(?:[-.\s]?\(?\d{1,4}\)?){2,5}(?!\d)/g },
  { type: 'postalcode', label: 'Postal code', code: 'PostalCode',
    regex: /\b[A-CEGHJ-NPR-TVXY]\d[A-CEGHJ-NPR-TV-Z][\s-]?\d[A-CEGHJ-NPR-TV-Z]\d\b/gi },
  { type: 'ip', label: 'IP address', code: 'IP',
    regex: /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.]*\d)/g },
  { type: 'date', label: 'Date', code: 'Date',
    regex: new RegExp([
      '(?<!\\d)\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}(?!\\d)',
      '(?<!\\d)\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}(?!\\d)',
      `${START}${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}(?!\\d)`,
      `(?<!\\d)\\d{1,2}(?:st|nd|rd|th|er)?\\s+(?:of\\s+)?${MONTH}\\.?,?\\s+\\d{4}(?!\\d)`,
    ].join('|'), 'giu') },
  { type: 'name', label: 'Possible name', code: 'Person',
    regex: new RegExp(NAME, 'gu') },
];

/**
 * Every match, in reading order, with no two overlapping. Patterns do overlap
 * (nine digits look like a SIN and, from the third digit, like a phone number).
 * Replacing both would cut the text in the wrong place and could leave part of
 * the number behind, so overlapping matches become one that covers them all.
 */
export function detectIdentifiers(text) {
  const found = [];
  DETECTION_PATTERNS.forEach((p, rank) => {
    for (const m of text.matchAll(p.regex)) {
      found.push({ index: m.index, end: m.index + m[0].length, type: p.type, label: p.label, code: p.code, rank });
    }
  });
  found.sort((a, b) => a.index - b.index || b.end - a.end || a.rank - b.rank);

  const merged = [];
  for (const item of found) {
    const last = merged[merged.length - 1];
    if (last && item.index < last.end) {
      const longer = item.end - item.index > last.end - last.index;
      if (longer) Object.assign(last, { type: item.type, label: item.label, code: item.code });
      last.end = Math.max(last.end, item.end);
    } else {
      merged.push({ ...item });
    }
  }
  return merged.map(({ index, end, type, label, code }) => ({
    id: `${type}@${index}`, index, text: text.slice(index, end), type, label, code,
  }));
}

/**
 * Replace `items` (from detectIdentifiers) in `text`. The same text always gets
 * the same code, numbered in reading order. Returns the new text and the
 * original → code pairs, which are empty when `coded` is false.
 */
export function replaceIdentifiers(text, items, { coded }) {
  const codes = new Map();
  const counts = {};
  let out = '';
  let at = 0;
  for (const item of [...items].sort((a, b) => a.index - b.index)) {
    let replacement = '[REDACTED]';
    if (coded) {
      if (!codes.has(item.text)) {
        counts[item.code] = (counts[item.code] ?? 0) + 1;
        codes.set(item.text, `${item.code}-${counts[item.code]}`);
      }
      replacement = codes.get(item.text);
    }
    out += text.slice(at, item.index) + replacement;
    at = item.index + item.text.length;
  }
  return { text: out + text.slice(at), pairs: [...codes] };
}
