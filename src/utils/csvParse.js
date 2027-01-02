// CSV reading and writing shared by CSV ↔ JSON, CSV Diff and File to Markdown.
// De-identify Research Data has its own stricter parser (deidentifyCsv.js).

const DELIMITERS = [',', ';', '\t'];

/**
 * Which separator the text uses, judged from its first row. Excel writes
 * semicolons when the computer's region uses a decimal comma (French Canada
 * among them), and ".tsv" files use tabs.
 */
export function detectDelimiter(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (inQuotes) continue;
    else if (ch === '\n' || ch === '\r') {
      if (DELIMITERS.some(d => counts[d] > 0)) break;
    } else if (ch in counts) counts[ch]++;
  }
  return DELIMITERS.reduce((best, d) => (counts[d] > counts[best] ? d : best), ',');
}

/**
 * Text → rows of cells. Quoted cells may contain the separator, doubled quotes
 * and line breaks. Rows with nothing in them are skipped.
 */
export function parseDelimited(text, delimiter = detectDelimiter(text)) {
  const src = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  const endRow = () => {
    row.push(cell);
    if (row.some(c => c !== '')) rows.push(row);
    row = [];
    cell = '';
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') inQuotes = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  if (inQuotes) {
    throw new Error('The data has a quoted cell that is never closed. Check for a stray " character.');
  }
  endRow();
  return rows;
}

function escapeCell(value) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * CSV → array of objects. Refuses input that would lose data: a repeated
 * column name (the second column would overwrite the first) and a row with
 * more cells than the header.
 */
export function csvToObjects(text) {
  const rows = parseDelimited(text);
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one data row.');
  const headers = rows[0].map(h => h.trim());
  const repeated = headers.find((h, i) => headers.indexOf(h) !== i);
  if (repeated !== undefined) {
    throw new Error(repeated === ''
      ? 'Two or more columns have no name. Give every column a name in the first row.'
      : `The column name "${repeated}" appears more than once. Rename one so neither column is lost.`);
  }
  return rows.slice(1).map((row, r) => {
    if (row.length > headers.length) {
      throw new Error(`Row ${r + 2} has ${row.length} cells, but the header has ${headers.length}. Check for an unquoted separator in that row.`);
    }
    return Object.fromEntries(headers.map((h, i) => [h, row[i] ?? '']));
  });
}

/**
 * JSON text → CSV. Every key that appears in any object becomes a column, and
 * nested objects and arrays are written as JSON text in their cell.
 */
export function jsonToCsv(text) {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('The JSON must be a list of objects, such as [{"name": "Alice"}].');
  }
  const keys = new Set();
  for (const item of data) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new Error('Every item in the list must be an object, such as {"name": "Alice"}.');
    }
    Object.keys(item).forEach(k => keys.add(k));
  }
  const columns = [...keys];
  const toText = v => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return [
    columns.map(escapeCell).join(','),
    ...data.map(obj => columns.map(k => escapeCell(toText(obj[k]))).join(',')),
  ].join('\n');
}

/**
 * Numbers in JSON text that JavaScript cannot hold exactly. JSON.parse rounds
 * them without saying so, so a long record number comes back changed.
 */
export function inexactJsonNumbers(text) {
  const found = [];
  const tokens = text.match(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g) ?? [];
  for (const t of tokens) {
    if (t[0] === '"') continue;
    const digits = t.replace(/[eE].*$/, '').replace(/[-.]/g, '').replace(/^0+/, '').replace(/0+$/, '');
    if (digits.length <= 15) continue;
    const back = String(Number(t)).replace(/[eE].*$/, '').replace(/[-.]/g, '').replace(/^0+/, '').replace(/0+$/, '');
    if (back !== digits) found.push(t);
  }
  return found;
}
