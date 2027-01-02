import { PDFName, PDFDict, PDFArray, PDFRef, PDFStream, PDFRawStream, PDFNumber, PDFString, PDFHexString } from '@cantoo/pdf-lib';
import { stripJpegMetadata } from './jpegMetadata.js';

// Everything in a PDF, other than the visible page content, that can carry
// the author's identity or tool history. The Info dictionary is the one most
// people know; XMP (/Metadata) is the one Word, Acrobat and LibreOffice
// actually fill in, and pdf-lib's setAuthor('') never touches it.
//
// IMPORTANT: pdf-lib serialises every indirect object in its context whether
// or not anything still references it. Deleting the catalog KEY alone leaves
// the XMP stream bytes in the output (verified 2026-09-18). So each removal
// also walks the subtree and deletes the indirect objects themselves.

const CATALOG_CARRIERS = [
  ['Metadata', 'XMP metadata stream'],
  ['PieceInfo', 'application PieceInfo'],
];
const PAGE_CARRIERS = ['PieceInfo', 'Thumb'];

// Photos are the other place identity hides. A JPEG is stored in a PDF as a
// DCTDecode stream holding the original file byte for byte, so the camera's
// EXIF (GPS position, serial number, capture time), XMP and IPTC come with it.
// Image dictionaries can also carry their own /Metadata XMP stream.
// JPEGs behind a second filter (e.g. [/FlateDecode /DCTDecode]) and JPEG 2000
// (/JPXDecode) images are not rewritten.

function isPlainJpeg(stream) {
  const filter = stream.dict.get(PDFName.of('Filter'));
  if (filter === PDFName.of('DCTDecode')) return true;
  return filter instanceof PDFArray && filter.size() === 1 && filter.get(0) === PDFName.of('DCTDecode');
}

/** Every image XObject held by the document, as [ref, stream] pairs. */
function imageXObjects(pdfDoc) {
  return pdfDoc.context.enumerateIndirectObjects().filter(([, obj]) =>
    obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'));
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function embeddedFilesDict(pdfDoc) {
  const names = pdfDoc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  return names && names.has(PDFName.of('EmbeddedFiles')) ? names : null;
}

/** Delete `value` and every indirect object reachable from it. Cycle-safe. */
function deleteDeep(ctx, value, seen = new Set()) {
  if (value instanceof PDFRef) {
    if (seen.has(value.tag)) return;
    seen.add(value.tag);
    const target = ctx.lookup(value);
    ctx.delete(value);
    if (target) deleteDeep(ctx, target, seen);
    return;
  }
  if (value instanceof PDFStream) {
    deleteDeep(ctx, value.dict, seen);
    return;
  }
  if (value instanceof PDFDict) {
    for (const [, entry] of value.entries()) deleteDeep(ctx, entry, seen);
    return;
  }
  if (value instanceof PDFArray) {
    for (const entry of value.asArray()) deleteDeep(ctx, entry, seen);
  }
}

/** Remove `key` from `dict` and purge whatever it pointed at. */
export function removeEntry(ctx, dict, key) {
  const name = PDFName.of(key);
  if (!dict.has(name)) return false;
  const value = dict.get(name);
  dict.delete(name);
  deleteDeep(ctx, value);
  return true;
}

/** Refs of every object the document cannot reach from its trailer. */
function unreachableRefs(pdfDoc) {
  const ctx = pdfDoc.context;
  const reached = new Set();
  const pending = ['Root', 'Info', 'Encrypt'].map((key) => ctx.trailerInfo[key]).filter(Boolean);
  while (pending.length) {
    const value = pending.pop();
    if (value instanceof PDFRef) {
      if (reached.has(value.tag)) continue;
      reached.add(value.tag);
      const target = ctx.lookup(value);
      if (target !== undefined) pending.push(target);
    } else if (value instanceof PDFStream) pending.push(value.dict);
    else if (value instanceof PDFDict) pending.push(...value.values());
    else if (value instanceof PDFArray) pending.push(...value.asArray());
  }
  return ctx.enumerateIndirectObjects().map(([ref]) => ref).filter((ref) => !reached.has(ref.tag));
}

/**
 * Delete every object nothing refers to any more, and return how many there
 * were. A PDF that was edited and saved again keeps the objects of the earlier
 * version, an old Info dictionary or a replaced page among them.
 */
export function sweepUnreachable(pdfDoc) {
  const refs = unreachableRefs(pdfDoc);
  for (const ref of refs) pdfDoc.context.delete(ref);
  return refs.length;
}

// Leftovers worth reporting: an old Info dictionary or XMP stream. Other
// unreachable objects (cross-reference streams, stale form parts) say nothing.
function hasEarlierMetadata(pdfDoc) {
  return unreachableRefs(pdfDoc).some((ref) => {
    const object = pdfDoc.context.lookup(ref);
    if (object instanceof PDFStream) return object.dict.get(PDFName.of('Type')) === PDFName.of('Metadata');
    return object instanceof PDFDict && !object.has(PDFName.of('Type'))
      && ['Author', 'Title', 'Creator', 'Producer', 'Subject', 'Keywords'].some((key) => {
        const value = object.get(PDFName.of(key));
        return value instanceof PDFString || value instanceof PDFHexString;
      });
  });
}

/** Human-readable list of identity carriers present in a loaded document. */
export function findPdfIdentityCarriers(pdfDoc) {
  const found = [];
  for (const [key, label] of CATALOG_CARRIERS) {
    if (pdfDoc.catalog.has(PDFName.of(key))) found.push(label);
  }
  if (embeddedFilesDict(pdfDoc)) found.push('embedded file attachments');
  let pages = 0;
  for (const page of pdfDoc.getPages()) {
    if (PAGE_CARRIERS.some((key) => page.node.has(PDFName.of(key)))) pages += 1;
  }
  if (pages) found.push(`page-level PieceInfo/thumbnails (${pages} page${pages === 1 ? '' : 's'})`);

  let photos = 0;
  let imageXmp = 0;
  for (const [, image] of imageXObjects(pdfDoc)) {
    if (image.dict.has(PDFName.of('Metadata'))) imageXmp += 1;
    if (isPlainJpeg(image) && stripJpegMetadata(image.getContents())?.removed.length) photos += 1;
  }
  if (photos) found.push(`photo metadata: EXIF/XMP/GPS (${plural(photos, 'image')})`);
  if (imageXmp) found.push(`image XMP (${plural(imageXmp, 'image')})`);
  if (hasEarlierMetadata(pdfDoc)) found.push('metadata from an earlier saved version');
  return found;
}

/**
 * Remove the Info dictionary values and every carrier above, in place.
 * Returns the list of what was removed so the UI can show it.
 */
export function stripPdfIdentityMetadata(pdfDoc) {
  const removed = [];
  const earlier = hasEarlierMetadata(pdfDoc);

  pdfDoc.setTitle('');
  pdfDoc.setAuthor('');
  pdfDoc.setSubject('');
  pdfDoc.setCreator('');
  pdfDoc.setProducer('');
  pdfDoc.setKeywords([]);
  pdfDoc.setCreationDate(new Date(0));
  pdfDoc.setModificationDate(new Date(0));
  removed.push('Info dictionary');

  const ctx = pdfDoc.context;

  for (const [key, label] of CATALOG_CARRIERS) {
    if (removeEntry(ctx, pdfDoc.catalog, key)) removed.push(label);
  }

  const names = embeddedFilesDict(pdfDoc);
  if (names && removeEntry(ctx, names, 'EmbeddedFiles')) {
    removed.push('embedded file attachments');
  }

  let pages = 0;
  for (const page of pdfDoc.getPages()) {
    let hit = false;
    for (const key of PAGE_CARRIERS) {
      if (removeEntry(ctx, page.node, key)) hit = true;
    }
    if (hit) pages += 1;
  }
  if (pages) removed.push(`page-level PieceInfo/thumbnails (${pages} page${pages === 1 ? '' : 's'})`);

  let photos = 0;
  let imageXmp = 0;
  for (const [ref, image] of imageXObjects(pdfDoc)) {
    if (removeEntry(ctx, image.dict, 'Metadata')) imageXmp += 1;
    if (!isPlainJpeg(image)) continue;
    const stripped = stripJpegMetadata(image.getContents());
    if (!stripped?.removed.length) continue;
    // Raw streams cannot be edited in place; swap in a new one under the same
    // ref so every page and form that draws the image still finds it.
    const dict = image.dict.clone(ctx);
    dict.set(PDFName.of('Length'), PDFNumber.of(stripped.bytes.length));
    ctx.assign(ref, PDFRawStream.of(dict, stripped.bytes));
    photos += 1;
  }
  if (photos) removed.push(`photo metadata: EXIF/XMP/GPS (${plural(photos, 'image')})`);
  if (imageXmp) removed.push(`image XMP (${plural(imageXmp, 'image')})`);

  sweepUnreachable(pdfDoc);
  if (earlier) removed.push('metadata from an earlier saved version');

  return removed;
}
