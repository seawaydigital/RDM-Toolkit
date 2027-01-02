// Which hidden metadata blocks an image file carries, read from the container
// itself. A tag reader only reports the tags it knows, so Strip Image Metadata
// used to say "nothing to strip" for a WebP with a GPS position and for a photo
// whose only metadata was an author name (security audit 2026-10-22, C2).

const text = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));

function jpegBlocks(bytes, add) {
  let pos = 2;
  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) { pos += 1; continue; }
    const marker = bytes[pos + 1];
    if (marker === 0xff) { pos += 1; continue; }
    if (marker === 0xd9) {
      if (pos + 2 < bytes.length) add('Extra data after the image');
      return;
    }
    // Stuffed bytes, restart markers and standalone markers carry no length.
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { pos += 2; continue; }
    const length = (bytes[pos + 2] << 8) | bytes[pos + 3];
    const body = pos + 4;
    if (marker === 0xfe) add('Comment');
    else if (marker === 0xe1) add(text(bytes, body, 4) === 'Exif' ? 'EXIF' : 'XMP');
    else if (marker === 0xed) add('IPTC');
    else if (marker === 0xe2 && text(bytes, body, 11) !== 'ICC_PROFILE') add('Other application data');
    else if (marker >= 0xe3 && marker <= 0xef && marker !== 0xee) add('Other application data');
    if (length < 2) return;
    pos += 2 + length;
  }
}

function pngBlocks(bytes, add) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos);
    const type = text(bytes, pos + 4, 4);
    if (type === 'eXIf') add('EXIF', bytes.subarray(pos + 8, pos + 8 + length));
    else if (type === 'tIME') add('Modification time');
    else if (type === 'iTXt' && text(bytes, pos + 8, 17) === 'XML:com.adobe.xmp') add('XMP');
    else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') add('Text notes');
    pos += 12 + length;
    if (type === 'IEND') {
      if (pos < bytes.length) add('Extra data after the image');
      return;
    }
  }
}

function webpBlocks(bytes, add) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const type = text(bytes, pos, 4);
    const length = view.getUint32(pos + 4, true);
    if (type === 'EXIF') add('EXIF', bytes.subarray(pos + 8, pos + 8 + length));
    else if (type === 'XMP ') add('XMP');
    pos += 8 + length + (length % 2);
  }
}

/**
 * → { blocks: string[], exif: Uint8Array | null }. `exif` is the TIFF data of an
 * EXIF block in a PNG or WebP, ready for a tag reader that only opens JPEG.
 */
export function findImageMetadata(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const blocks = new Set();
  let exif = null;
  const add = (name, data) => {
    blocks.add(name);
    if (data) exif = text(data, 0, 4) === 'Exif' ? data.subarray(6) : data;
  };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) jpegBlocks(bytes, add);
  else if (bytes[0] === 0x89 && text(bytes, 1, 3) === 'PNG') pngBlocks(bytes, add);
  else if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP') webpBlocks(bytes, add);
  return { blocks: [...blocks], exif };
}
