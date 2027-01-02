// Finding and reading the pictures on a pdf.js page.
//
// pdf.js draws images with a few different operators and keeps their pixels in
// two places: pictures used on one page in `page.objs`, pictures used on
// several pages (a letterhead, a logo) in `page.commonObjs`. `objs.get(id)`
// throws while the worker is still decoding, and asking the wrong store never
// answers. Compress PDF used to treat "still decoding" as "no image here" and
// so barely compressed scanned PDFs; Extract Images waited forever on shared
// pictures.

/** → [{ id, width, height } | { inline }] in drawing order. No pixels are needed. */
export function listPageImages({ fnArray, argsArray }, OPS) {
  const images = [];
  for (let i = 0; i < fnArray.length; i++) {
    const args = argsArray[i];
    if (fnArray[i] === OPS.paintImageXObject) {
      images.push({ id: args[0], width: args[1], height: args[2] });
    } else if (fnArray[i] === OPS.paintImageXObjectRepeat) {
      images.push({ id: args[0], width: null, height: null });
    } else if (fnArray[i] === OPS.paintInlineImageXObject) {
      images.push({ inline: args[0], width: args[0].width, height: args[0].height });
    }
  }
  return images;
}

/** The decoded image, or null if pdf.js could not decode it in time. */
export function resolvePageImage(page, image, timeoutMs = 15000) {
  if (image.inline) return Promise.resolve(image.inline);
  const store = image.id.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    const finish = (value) => { clearTimeout(timer); resolve(value ?? null); };
    try {
      store.get(image.id, finish);
    } catch {
      finish(null);
    }
  });
}

/** Raw pdf.js pixels (1-bit grey, RGB or RGBA) as RGBA, or null for an unknown layout. */
export function toRgba({ data, width, height }) {
  const pixels = width * height;
  if (!data || !pixels) return null;
  if (data.length === pixels * 4) return new Uint8ClampedArray(data);
  const rgba = new Uint8ClampedArray(pixels * 4).fill(255);
  if (data.length === pixels * 3) {
    for (let i = 0; i < pixels; i++) {
      rgba[i * 4] = data[i * 3];
      rgba[i * 4 + 1] = data[i * 3 + 1];
      rgba[i * 4 + 2] = data[i * 3 + 2];
    }
    return rgba;
  }
  // One bit per pixel, each row padded to a whole byte; 1 is white.
  const rowBytes = (width + 7) >> 3;
  if (data.length !== rowBytes * height) return null;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = data[y * rowBytes + (x >> 3)] & (0x80 >> (x & 7)) ? 255 : 0;
      rgba.fill(value, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return rgba;
}

/**
 * True if pdf.js left a picture or a font out while drawing `page`. Call it
 * after `page.render()` and before `page.cleanup()`. pdf.js only logs a warning
 * in that case, so a tool that saves the drawn page would save one with a hole
 * in it. A failed picture is stored as null and a failed font as an error text.
 */
export function hasUndrawnContent(page) {
  for (const store of [page.objs, page.commonObjs]) {
    for (const [, data] of store) if (data === null || typeof data === 'string') return true;
  }
  return false;
}

/** Throws a message for the user (`userMessage`) if `page` was not drawn in full. */
export function assertFullyDrawn(page) {
  if (!hasUndrawnContent(page)) return;
  const error = new Error(
    `Part of page ${page.pageNumber} (a picture or some text) could not be drawn, so it would be missing from the result. `
    + 'No file was made. Open the PDF in a PDF reader, print it to a new PDF, and use that one here.',
  );
  error.userMessage = error.message;
  throw error;
}
