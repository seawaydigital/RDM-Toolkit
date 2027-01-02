import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

/**
 * Render a single page thumbnail at high enough resolution for crisp display.
 * Uses a scale that produces ~600px wide images (covers zoom up to 300px grid cells).
 * Renders at 2x for HiDPI displays and uses PNG for sharpness.
 */
export async function renderPageThumbnail(pdfJsDoc, pageNumber, scale) {
  const page = await pdfJsDoc.getPage(pageNumber);

  // If no explicit scale, calculate one that produces ~600px width
  if (!scale) {
    const baseViewport = page.getViewport({ scale: 1 });
    scale = Math.min(600 / baseViewport.width, 1.5);
  }

  // Account for device pixel ratio for sharp rendering on HiDPI
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale: scale * dpr });

  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport }).promise;

  // Use PNG for text-heavy documents (sharper than JPEG)
  const dataUrl = canvas.toDataURL('image/png');
  canvas.remove();
  return dataUrl;
}

export async function renderAllThumbnails(pdfJsDoc, onEachRendered) {
  const total = pdfJsDoc.numPages;
  // Render first 6 immediately
  for (let i = 1; i <= Math.min(6, total); i++) {
    const dataUrl = await renderPageThumbnail(pdfJsDoc, i);
    onEachRendered(i, dataUrl);
  }
  // Render remaining via requestIdleCallback
  if (total > 6) {
    const renderRemaining = async () => {
      for (let i = 7; i <= total; i++) {
        const dataUrl = await renderPageThumbnail(pdfJsDoc, i);
        onEachRendered(i, dataUrl);
      }
    };
    if ('requestIdleCallback' in window) {
      requestIdleCallback(renderRemaining);
    } else {
      setTimeout(renderRemaining, 0);
    }
  }
}

/**
 * Load a PDF from bytes and return the pdfjs document.
 */
export async function loadPdfDocument(bytes) {
  // Scan decoders, character maps and symbol fonts, served with the site
  // (scripts/pdfjs-assets.mjs). Without them scans and some text come out blank.
  const files = `${import.meta.env.BASE_URL}pdfjs/${pdfjsLib.version}/`;
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    wasmUrl: `${files}wasm/`,
    cMapUrl: `${files}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${files}standard_fonts/`,
  });
  return await loadingTask.promise;
}

/**
 * Release a pdfjs document and tear down its worker.
 *
 * pdfjs 6 removed `PDFDocumentProxy.destroy()` — teardown now goes through the
 * document's loading task. Never throws: every caller uses this on a cleanup
 * path (unmount, reset, replacing a file) where a failure must not surface.
 */
export function destroyPdfDocument(pdfJsDoc) {
  try {
    pdfJsDoc?.loadingTask?.destroy();
  } catch {
    // Already torn down, or the document never finished loading.
  }
}

/**
 * Returns true if any page of the PDF carries a Widget annotation
 * (an interactive form field or signature box). Bails on first hit.
 *
 * pdfjs is used instead of pdf-lib's catalog API because it handles
 * XFA forms, digital signatures, and malformed AcroForms more reliably
 * (same approach as PdfPageInspector).
 *
 * Never throws — detection is advisory and must not break the host tool;
 * any parse failure returns false. A defensive copy of the bytes is made
 * internally because pdfjs transfers the underlying buffer to its worker,
 * so callers may pass a Uint8Array they still need. Call this BEFORE any
 * other code transfers the same buffer.
 *
 * Lives in this module (rather than its own file) so it ships inside the
 * existing shared pdfThumbnails chunk — the bundle-integrity CI guard
 * rejects any new JS chunk, and every consumer tool already imports this
 * module.
 */
export async function pdfHasFormFields(bytes) {
  let doc = null;
  try {
    doc = await loadPdfDocument(bytes.slice());
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const annotations = await page.getAnnotations();
      if (annotations.some(a => a.subtype === 'Widget')) return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    if (doc) {
      destroyPdfDocument(doc);
    }
  }
}

/**
 * Load a PDF with @cantoo/pdf-lib, retrying once without touching its metadata
 * for files the first attempt rejects.
 * Returns { pdfDoc, isEncrypted } or throws.
 *
 * `ignoreEncryption` only stops pdf-lib refusing an encrypted file; it does not
 * decrypt it. The page contents stay scrambled, so copying those pages gives
 * blank ones with no error. Files that merely restrict editing (an empty open
 * password) are encrypted the same way, and open normally in every viewer, so
 * `isEncrypted` has to be read from the loaded document, not inferred from an
 * exception.
 */
export async function loadPdfLibDocument(bytes, { PDFDocument }) {
  const opts = [
    { ignoreEncryption: true },
    { ignoreEncryption: true, updateMetadata: false },
  ];

  for (const opt of opts) {
    try {
      const pdfDoc = await PDFDocument.load(bytes.slice(), opt);
      if (pdfDoc.isEncrypted) return { pdfDoc: null, isEncrypted: true };
      return { pdfDoc, isEncrypted: false };
    } catch (e) {
      const msg = e?.message || '';
      if (msg.includes('encrypted') || msg.includes('password')) {
        return { pdfDoc: null, isEncrypted: true };
      }
      if (opt === opts[opts.length - 1]) throw e;
    }
  }
}
