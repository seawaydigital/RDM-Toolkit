// Text drawn with a PDF's built-in fonts (Helvetica).

/**
 * Characters `font` has no shape for, each once. pdf-lib prints "?" in their
 * place without an error, so "Łódź" came out as "?ód?" on a finished document.
 */
export function unsupportedCharacters(font, ...texts) {
  const supported = new Set(font.getCharacterSet());
  const missing = new Set();
  for (const char of texts.join('')) {
    if (!/\s/.test(char) && !supported.has(char.codePointAt(0))) missing.add(char);
  }
  return [...missing];
}

/** Throws a message for the user, marked with `userMessage`, if any text cannot be printed. */
export function assertPrintable(font, ...texts) {
  const missing = unsupportedCharacters(font, ...texts.filter(Boolean));
  if (missing.length === 0) return;
  const shown = missing.slice(0, 8).join(' ');
  const error = new Error(
    `The font this tool uses has no ${missing.length === 1 ? 'character' : 'characters'} for: ${shown}`
    + `${missing.length > 8 ? ' …' : ''}. English and French text works; most other scripts do not. `
    + 'Change the text, or add it in your word processor before you export the PDF.',
  );
  error.userMessage = error.message;
  throw error;
}

/** Splits `text` into lines no wider than `maxWidth`, keeping its own line breaks. */
export function wrapText(font, text, size, maxWidth) {
  const fits = (s) => font.widthOfTextAtSize(s, size) <= maxWidth;
  const lines = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (let word of paragraph.trim().split(/\s+/)) {
      if (line && fits(`${line} ${word}`)) { line += ` ${word}`; continue; }
      if (line) lines.push(line);
      // A single word wider than the page is cut rather than run off the edge.
      while (!fits(word) && word.length > 1) {
        let end = word.length - 1;
        while (end > 1 && !fits(word.slice(0, end))) end -= 1;
        lines.push(word.slice(0, end));
        word = word.slice(end);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}
