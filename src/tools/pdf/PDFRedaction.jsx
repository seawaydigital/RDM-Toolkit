import { useState, useCallback, useRef, useEffect } from 'react';
import { PDFDocument } from '@cantoo/pdf-lib';
import InfoCard from '../../components/ui/InfoCard';
import { assertFullyDrawn } from '../../utils/pdfPageImages';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ResultPanel from '../../components/ui/ResultPanel';
import ErrorCard from '../../components/ui/ErrorCard';
import EncryptedPDFError from '../../components/ui/EncryptedPDFError';
import { X, ZoomIn, ZoomOut, ShieldCheck, AlertTriangle, Plus, Trash2, Square } from 'lucide-react';
import { PDF_VALIDATION, validatePDFHeader } from '../../utils/fileValidation';
import { buildOutputFilename } from '../../utils/filename';
import { renderPageThumbnail, loadPdfDocument, loadPdfLibDocument, destroyPdfDocument } from '../../utils/pdfThumbnails';
import { createSamplePdfFile } from '../../utils/sampleFiles';
import { assembleRedactedPdf } from '../../utils/pdfRedaction';
import {
  findPagesOutsidePageTree, rewriteForPreview, samePages, PAGE_MISMATCH_MESSAGE,
} from '../../utils/pdfPageIsolation';
import PositionFields from '../../components/ui/PositionFields';
import { announce } from '../../utils/announce';

const REDACTION_DPI = 200;
const REDACTION_JPEG_QUALITY = 0.88;

// Boxes are stored as fractions of the page; people read and type percentages.
const toPercent = (n) => Math.round(n * 1000) / 10;
const NEW_BOX = { x: 0.1, y: 0.1, w: 0.4, h: 0.05 };
const WHOLE_PAGE = { x: 0, y: 0, w: 1, h: 1 };
const MIN_BOX = 0.005;

// After saving, re-open the output with pdfjs and confirm that every page we
// rasterized has zero extractable text. This is a belt-and-braces check — if
// it ever fails, we refuse to download the file.
async function verifyRedactedPagesAreImages(pdfBytes, redactedPageNums) {
  const pdfJsDoc = await loadPdfDocument(pdfBytes.slice());
  const leakedPages = [];
  for (const pageNum of redactedPageNums) {
    const page = await pdfJsDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const nonEmpty = textContent.items.filter(it => it.str && it.str.trim().length > 0);
    if (nonEmpty.length > 0) {
      leakedPages.push({
        pageNum,
        sample: nonEmpty.slice(0, 3).map(it => it.str.trim()).join(' | '),
      });
    }
    page.cleanup();
  }
  destroyPdfDocument(pdfJsDoc);
  return { leakedPages, verifiedPageCount: redactedPageNums.length };
}

// Renders a single thumbnail only when it scrolls into view
function LazyThumbnail({ pageNum, pdfJsDocRef, onRender, cached }) {
  const ref = useRef(null);
  const [src, setSrc] = useState(cached || null);

  useEffect(() => {
    if (src || !pdfJsDocRef.current) return;
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        try {
          const dataUrl = await renderPageThumbnail(pdfJsDocRef.current, pageNum, 0.5);
          setSrc(dataUrl);
          onRender(pageNum, dataUrl);
        } catch { /* ignore render errors */ }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageNum, pdfJsDocRef, src, onRender]);

  return src
    ? <img src={src} alt="" className="thumbnail-image" />
    : <span ref={ref} className="thumbnail-placeholder" />;
}

export default function PDFRedaction({ tool, navigateTo }) {
  const [file, setFile] = useState(null);
  const [fileBytes, setFileBytes] = useState(null);
  const [pageCount, setPageCount] = useState(0);
  const [thumbnails, setThumbnails] = useState({});
  const [thumbSize, setThumbSize] = useState(140);
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  // Page selection and redaction rectangles
  const [selectedPage, setSelectedPage] = useState(null);
  const [redactions, setRedactions] = useState({}); // { pageNum: [{ x, y, w, h }] } in normalized 0-1 coords
  const [drawStart, setDrawStart] = useState(null);
  const [drawCurrent, setDrawCurrent] = useState(null);

  const pdfJsDocRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const canvasContainerRef = useRef(null);
  const editorHeadingRef = useRef(null);
  const addBoxRef = useRef(null);
  const previewRequest = useRef(0);

  const handleFileSelected = useCallback(async ([selectedFile]) => {
    setError(null);
    setResult(null);
    setThumbnails({});
    setPageCount(0);
    setSelectedPage(null);
    setRedactions({});
    setPreviewUrl(null);

    const isValid = await validatePDFHeader(selectedFile);
    if (!isValid) {
      setError('This file does not appear to be a valid PDF.');
      return;
    }

    try {
      const rawBytes = await selectedFile.arrayBuffer();
      const bytesCopy = new Uint8Array(rawBytes).slice();

      const { pdfDoc, isEncrypted } = await loadPdfLibDocument(bytesCopy, { PDFDocument });
      if (isEncrypted) {
        setError('__encrypted__');
        return;
      }

      // Preview and process the same rewritten bytes, so the page shown is the
      // page that gets redacted.
      const workingBytes = await rewriteForPreview(pdfDoc);
      const pdfJsDoc = await loadPdfDocument(workingBytes.slice());
      if (!(await samePages(pdfDoc, pdfJsDoc))) {
        destroyPdfDocument(pdfJsDoc);
        setError(PAGE_MISMATCH_MESSAGE);
        return;
      }

      // Open the pdf.js document before the page grid is shown. LazyThumbnail
      // reads pdfJsDocRef when it mounts and gives up if it is still empty, and
      // a ref changing later does not run its effect again, so setting the page
      // count first left every preview blank until something else re-rendered.
      if (pdfJsDocRef.current) destroyPdfDocument(pdfJsDocRef.current);
      pdfJsDocRef.current = pdfJsDoc;

      setFile(selectedFile);
      setFileBytes(workingBytes);
      setPageCount(pdfDoc.getPageCount());
    } catch (e) {
      console.error('[PDFRedaction] file load error:', e);
      setError('Something went wrong while reading the PDF. Please try a different file.');
    }
  }, []);

  const handleSelectPage = useCallback(async (pageNum) => {
    // Rendering takes a moment. The preview is cleared at once and a slower
    // render for a page picked earlier is dropped, so boxes can never be drawn
    // over one page's picture and stored against another page.
    const request = ++previewRequest.current;
    setSelectedPage(pageNum);
    setPreviewUrl(null);
    setDrawStart(null);
    setDrawCurrent(null);
    if (!pdfJsDocRef.current) return;
    try {
      const dataUrl = await renderPageThumbnail(pdfJsDocRef.current, pageNum, 2.0);
      if (request === previewRequest.current) setPreviewUrl(dataUrl);
    } catch (e) {
      console.error('Preview render failed:', e);
    }
  }, []);

  // The editor opens below the page grid, which can be a long way down.
  useEffect(() => {
    if (previewUrl) editorHeadingRef.current?.focus();
  }, [previewUrl]);

  const addBox = useCallback((rect) => {
    setRedactions(prev => ({ ...prev, [selectedPage]: [...(prev[selectedPage] || []), rect] }));
  }, [selectedPage]);

  const pointFromEvent = (e) => {
    const rect = canvasContainerRef.current.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  // Pointer events cover mouse, pen and touch.
  const handlePointerDown = (e) => {
    if (e.button !== 0 || !canvasContainerRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = pointFromEvent(e);
    setDrawStart(point);
    setDrawCurrent(point);
  };

  const handlePointerMove = (e) => {
    if (drawStart) setDrawCurrent(pointFromEvent(e));
  };

  const handlePointerUp = () => {
    if (drawStart && drawCurrent) {
      const w = Math.abs(drawCurrent.x - drawStart.x);
      const h = Math.abs(drawCurrent.y - drawStart.y);
      // A plain click is not a box. Narrow ones are kept: a single short line
      // of text on a tall page is under 1% of its height.
      if (w > MIN_BOX && h > MIN_BOX) {
        addBox({ x: Math.min(drawStart.x, drawCurrent.x), y: Math.min(drawStart.y, drawCurrent.y), w, h });
      }
    }
    setDrawStart(null);
    setDrawCurrent(null);
  };

  const cancelDrawing = () => {
    setDrawStart(null);
    setDrawCurrent(null);
  };

  const updateRedaction = useCallback((pageNum, idx, key, percent) => {
    setRedactions(prev => ({
      ...prev,
      [pageNum]: prev[pageNum].map((rect, i) => {
        if (i !== idx) return rect;
        const next = { ...rect, [key]: percent / 100 };
        // Keep the box on the page: moving it stops at the edge, and growing
        // it past the edge is cut off there.
        if (key === 'x') next.x = Math.min(next.x, 1 - next.w);
        if (key === 'y') next.y = Math.min(next.y, 1 - next.h);
        if (key === 'w') next.w = Math.min(next.w, 1 - next.x);
        if (key === 'h') next.h = Math.min(next.h, 1 - next.y);
        return next;
      }),
    }));
  }, []);

  const removeRedaction = useCallback((pageNum, idx) => {
    setRedactions(prev => {
      const updated = { ...prev };
      updated[pageNum] = updated[pageNum].filter((_, i) => i !== idx);
      if (updated[pageNum].length === 0) delete updated[pageNum];
      return updated;
    });
  }, []);

  const totalRedactions = Object.values(redactions).reduce((sum, arr) => sum + arr.length, 0);
  const redactedPageCount = Object.keys(redactions).length;
  const pageBoxes = redactions[selectedPage] || [];

  const handleProcess = useCallback(async () => {
    if (!fileBytes || totalRedactions === 0) return;
    setLoading(true);
    setLoadingStep('Preparing…');
    setError(null);

    try {
      const { pdfDoc: sourceDoc, isEncrypted } = await loadPdfLibDocument(fileBytes.slice(), { PDFDocument });
      if (isEncrypted) {
        setError('__encrypted__');
        return;
      }

      // Use the existing pdfjs doc for rendering; reload if it was destroyed.
      let pdfJsDoc = pdfJsDocRef.current;
      if (!pdfJsDoc) {
        pdfJsDoc = await loadPdfDocument(fileBytes.slice());
        pdfJsDocRef.current = pdfJsDoc;
      }

      const redactedPageNums = new Set(
        Object.entries(redactions)
          .filter(([, rects]) => rects.length > 0)
          .map(([k]) => parseInt(k, 10))
      );
      const scale = REDACTION_DPI / 72;

      // Rasterize: render page → paint black rects on canvas → embed as JPEG.
      // Underlying text/vectors are discarded; only pixels remain.
      const addRasterPage = async (newDoc, pageNum) => {
        const page = await pdfJsDoc.getPage(pageNum);
        const baseVp = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        assertFullyDrawn(page);

        ctx.fillStyle = '#000000';
        for (const rect of redactions[pageNum]) {
          ctx.fillRect(
            rect.x * canvas.width,
            rect.y * canvas.height,
            rect.w * canvas.width,
            rect.h * canvas.height
          );
        }

        const blob = await new Promise(resolve =>
          canvas.toBlob(resolve, 'image/jpeg', REDACTION_JPEG_QUALITY)
        );
        canvas.remove();
        page.cleanup();

        if (!blob) throw new Error(`Failed to encode page ${pageNum} as image.`);
        const arrBuf = await blob.arrayBuffer();
        const jpg = await newDoc.embedJpg(arrBuf);
        const newPage = newDoc.addPage([baseVp.width, baseVp.height]);
        newPage.drawImage(jpg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
      };

      const { bytes: resultBytes, stripStats } = await assembleRedactedPdf(sourceDoc, {
        redactedPageNums,
        addRasterPage,
        onProgress: (pageNum, totalPages) => setLoadingStep(`Processing page ${pageNum} of ${totalPages}…`),
      });

      setLoadingStep('Verifying text is gone…');
      const verifyStats = await verifyRedactedPagesAreImages(
        resultBytes,
        Array.from(redactedPageNums).sort((a, b) => a - b)
      );
      if (verifyStats.leakedPages.length > 0) {
        const pages = verifyStats.leakedPages.map(p => p.pageNum).join(', ');
        throw new Error(
          `Verification failed — text was still extractable on page${verifyStats.leakedPages.length === 1 ? '' : 's'} ${pages}. The file has NOT been downloaded. Please report this.`
        );
      }
      const orphanPages = await findPagesOutsidePageTree(resultBytes);
      if (orphanPages.length > 0) {
        throw new Error(
          'Verification failed — the output still contains hidden copies of source pages. The file has NOT been downloaded. Please report this.'
        );
      }

      const blob = new Blob([resultBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const filename = buildOutputFilename(file.name, 'redacted', 'pdf');

      setResult({
        filename,
        originalSize: file.size,
        resultSize: resultBytes.byteLength,
        downloadUrl: url,
        stripStats,
        verifyStats,
        redactedPageCount: redactedPageNums.size,
        totalRedactions,
      });
    } catch (e) {
      console.error('[PDFRedaction]', e);
      setError(e.message || 'Something went wrong while redacting the PDF. Please try again.');
    } finally {
      setLoading(false);
      setLoadingStep('');
    }
  }, [fileBytes, file, redactions, totalRedactions]);

  const handleRemoveFile = useCallback(() => {
    if (pdfJsDocRef.current) { destroyPdfDocument(pdfJsDocRef.current); pdfJsDocRef.current = null; }
    setFile(null);
    setFileBytes(null);
    setPageCount(0);
    setThumbnails({});
    setSelectedPage(null);
    setRedactions({});
    setPreviewUrl(null);
    setError(null);
  }, []);

  const handleStartOver = useCallback(() => {
    if (result?.downloadUrl) URL.revokeObjectURL(result.downloadUrl);
    if (pdfJsDocRef.current) { destroyPdfDocument(pdfJsDocRef.current); pdfJsDocRef.current = null; }
    setFile(null);
    setFileBytes(null);
    setPageCount(0);
    setThumbnails({});
    setSelectedPage(null);
    setRedactions({});
    setPreviewUrl(null);
    setResult(null);
    setError(null);
  }, [result]);

  if (result) {
    return (
      <div>
        <InfoCard
          description={tool.description}
          limitations={[
            'Redacted pages are flattened to images — text on those pages is no longer selectable, searchable, or screen-reader accessible',
            'Pages without redactions stay vector; redact elsewhere if those pages also hold sensitive content',
            'Scanned image content behind a redaction is also destroyed; embedded OCR text is overwritten along with the visible text',
          ]}
        />

        <div style={{
          display: 'flex', alignItems: 'flex-start', gap: 'var(--space-sm)',
          padding: 'var(--space-md)', marginBottom: 'var(--space-md)',
          background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.4)',
          borderRadius: 'var(--radius-md)', fontSize: 13, color: 'var(--text-primary)',
        }}>
          <ShieldCheck size={18} style={{ flexShrink: 0, color: 'var(--accent-green)', marginTop: 1 }} />
          <div>
            <strong style={{ color: 'var(--accent-green)' }}>
              Verified: no extractable text remains in redacted regions.
            </strong>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)' }}>
              {result.totalRedactions} redaction{result.totalRedactions === 1 ? '' : 's'} across{' '}
              {result.redactedPageCount} page{result.redactedPageCount === 1 ? '' : 's'}.
              Redacted pages were rasterized to images at {REDACTION_DPI} DPI and the output was
              re-opened with pdfjs to confirm zero selectable text on those pages.
              {result.stripStats?.stripped?.length > 0 && (
                <> Also stripped: {result.stripStats.stripped.join(', ')}.</>
              )}
            </p>
          </div>
        </div>

        <ResultPanel
          filename={result.filename}
          originalSize={result.originalSize}
          resultSize={result.resultSize}
          downloadUrl={result.downloadUrl}
          onStartOver={handleStartOver}
        />
      </div>
    );
  }

  const drawRect = drawStart && drawCurrent ? {
    x: Math.min(drawStart.x, drawCurrent.x),
    y: Math.min(drawStart.y, drawCurrent.y),
    w: Math.abs(drawCurrent.x - drawStart.x),
    h: Math.abs(drawCurrent.y - drawStart.y),
  } : null;

  return (
    <div>
      <InfoCard
        description="Permanently remove sensitive content from a PDF. Redacted pages are rasterized to images so the underlying text is physically destroyed, not just visually covered. Check every page of the result yourself before you share it. Your file never leaves your browser."
        limitations={[
          'Pages with redactions become images — text on those pages will no longer be selectable, searchable, or screen-reader accessible',
          'Pages without redactions stay as vector text; redact on every page where sensitive content appears',
          'Form-field values, bookmarks, embedded attachments, document metadata, and annotations are also stripped from the output',
        ]}
      />

      <div style={{
        display: 'flex', alignItems: 'flex-start', gap: 'var(--space-sm)',
        padding: 'var(--space-md)', marginBottom: 'var(--space-md)',
        background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.35)',
        borderRadius: 'var(--radius-md)', fontSize: 13, color: 'var(--text-primary)',
      }}>
        <ShieldCheck size={18} style={{ flexShrink: 0, color: 'var(--accent-green)', marginTop: 1 }} />
        <span>
          <strong>True redaction.</strong> When you redact a page, that page is rasterized to a {REDACTION_DPI} DPI image and re-embedded — the original text stream is not carried into the output, so copy/paste, search, and text-extraction tools cannot recover what was behind the black rectangles. The result is verified with pdfjs before download.
        </span>
      </div>

      {error === '__encrypted__' ? (
        <EncryptedPDFError onNavigate={navigateTo} />
      ) : error ? (
        <ErrorCard title="Error" message={error} />
      ) : null}

      {!file && (
        <DropZone
          accept=".pdf"
          validationConfig={PDF_VALIDATION}
          onFilesSelected={handleFileSelected}
          label="Drop a PDF file here or click to browse"
          sample={{ label: 'Try sample interview notes (fictional)', create: createSamplePdfFile }}
        />
      )}

      {file && pageCount > 0 && (
        <>
          <div className="tool-file-preview">
            <span className="tool-file-name">{file.name}</span>
            <span className="tool-file-size">{pageCount} pages</span>
            <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Remove file">
              <X size={14} />
              Remove
            </button>
          </div>

          <div className="zoom-controls">
            <button className="zoom-btn" onClick={() => setThumbSize(s => Math.max(100, s - 40))} disabled={thumbSize <= 100} aria-label="Zoom out">
              <ZoomOut size={16} />
            </button>
            <span className="zoom-label">{thumbSize}px</span>
            <button className="zoom-btn" onClick={() => setThumbSize(s => Math.min(300, s + 40))} disabled={thumbSize >= 300} aria-label="Zoom in">
              <ZoomIn size={16} />
            </button>
          </div>

          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 'var(--space-sm)' }}>
            Select a page to open it below and mark what to black out. Pages with redactions are highlighted and become images in the output.
          </p>

          <div className="thumbnail-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${thumbSize}px, 1fr))` }}>
            {Array.from({ length: pageCount }, (_, i) => {
              const pageNum = i + 1;
              const hasRedactions = redactions[pageNum] && redactions[pageNum].length > 0;
              const isActive = selectedPage === pageNum;
              return (
                <button
                  type="button"
                  key={pageNum}
                  aria-pressed={isActive}
                  className={`thumbnail-card ${isActive ? 'thumbnail-card--selected' : ''}`}
                  style={{
                    borderColor: isActive ? 'var(--accent-cyan)' : hasRedactions ? 'var(--accent-red)' : undefined,
                    boxShadow: isActive ? '0 0 0 1px var(--accent-cyan)' : hasRedactions ? '0 0 0 1px var(--accent-red)' : undefined,
                  }}
                  onClick={() => handleSelectPage(pageNum)}
                >
                  <LazyThumbnail
                    pageNum={pageNum}
                    pdfJsDocRef={pdfJsDocRef}
                    cached={thumbnails[pageNum]}
                    onRender={(n, url) => setThumbnails(prev => ({ ...prev, [n]: url }))}
                  />
                  <span className="thumbnail-label">
                    <span className="visually-hidden">Page </span>
                    {pageNum}
                    {hasRedactions && ` (${redactions[pageNum].length})`}
                    {hasRedactions && <span className="visually-hidden"> marked for redaction</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedPage && previewUrl && (
            <section className="redact-editor" aria-labelledby="redact-editor-title">
              <div className="redact-editor-head">
                <h2 id="redact-editor-title" ref={editorHeadingRef} tabIndex={-1} className="redact-editor-title">
                  Page {selectedPage}: mark what to black out
                </h2>
                <div className="redact-editor-actions">
                  <button
                    type="button"
                    ref={addBoxRef}
                    className="tool-small-btn"
                    onClick={() => {
                      addBox(NEW_BOX);
                      announce(`Box ${pageBoxes.length + 1} added. Set its position and size below the page.`);
                    }}
                  >
                    <Plus size={14} aria-hidden="true" /> Add a box
                  </button>
                  <button
                    type="button"
                    className="tool-small-btn"
                    onClick={() => {
                      addBox(WHOLE_PAGE);
                      announce(`Box ${pageBoxes.length + 1} added. It covers the whole page.`);
                    }}
                  >
                    <Square size={14} aria-hidden="true" /> Cover the whole page
                  </button>
                </div>
              </div>

              <p className="redact-editor-help">
                Drag on the page to draw a box, or choose "Add a box" and set its position with the
                number fields under the page. Measurements are percentages of the page's width and height.
              </p>

              <div
                ref={canvasContainerRef}
                className="redact-canvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={cancelDrawing}
              >
                <img
                  src={previewUrl}
                  alt={`Preview of page ${selectedPage}`}
                  draggable={false}
                  style={{ maxWidth: '100%', display: 'block', borderRadius: 'var(--radius-sm)' }}
                />

                {pageBoxes.map((rect, idx) => (
                  <div
                    key={idx}
                    className="redact-box"
                    style={{
                      left: `${rect.x * 100}%`, top: `${rect.y * 100}%`,
                      width: `${rect.w * 100}%`, height: `${rect.h * 100}%`,
                    }}
                  >
                    <span className="redact-box-number" aria-hidden="true">{idx + 1}</span>
                  </div>
                ))}

                {drawRect && (
                  <div
                    className="redact-box redact-box--drawing"
                    style={{
                      left: `${drawRect.x * 100}%`, top: `${drawRect.y * 100}%`,
                      width: `${drawRect.w * 100}%`, height: `${drawRect.h * 100}%`,
                    }}
                  />
                )}
              </div>

              {pageBoxes.map((rect, idx) => (
                <PositionFields
                  key={idx}
                  legend={`Box ${idx + 1} on page ${selectedPage}`}
                  fields={[
                    { key: 'x', label: 'From left', unit: '%', value: toPercent(rect.x), min: 0, max: 99, step: 0.5 },
                    { key: 'y', label: 'From top', unit: '%', value: toPercent(rect.y), min: 0, max: 99, step: 0.5 },
                    { key: 'w', label: 'Width', unit: '%', value: toPercent(rect.w), min: 0.5, max: 100, step: 0.5 },
                    { key: 'h', label: 'Height', unit: '%', value: toPercent(rect.h), min: 0.5, max: 100, step: 0.5 },
                  ]}
                  onChange={(key, percent) => updateRedaction(selectedPage, idx, key, percent)}
                >
                  <button
                    type="button"
                    className="tool-small-btn tool-small-btn--danger"
                    onClick={() => {
                      removeRedaction(selectedPage, idx);
                      announce(`Box ${idx + 1} removed from page ${selectedPage}.`);
                      addBoxRef.current?.focus();
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Remove box {idx + 1}
                  </button>
                </PositionFields>
              ))}
            </section>
          )}

          {totalRedactions > 0 && (
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: 'var(--space-sm)',
              padding: 'var(--space-md)', marginBottom: 'var(--space-md)',
              background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)',
              borderRadius: 'var(--radius-md)', fontSize: 13, color: 'var(--text-primary)',
            }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, color: 'var(--accent-amber)', marginTop: 1 }} />
              <span>
                <strong>Heads up:</strong> {totalRedactions} redaction{totalRedactions === 1 ? '' : 's'} on{' '}
                {redactedPageCount} page{redactedPageCount === 1 ? '' : 's'} — those page{redactedPageCount === 1 ? '' : 's'}{' '}
                will be flattened to images in the output. Text on them won't be selectable or searchable afterwards.
                File size of those pages will also grow.
              </span>
            </div>
          )}

          <ActionButton
            label={loading && loadingStep ? loadingStep : `Redact ${totalRedactions} Area${totalRedactions !== 1 ? 's' : ''}`}
            onClick={handleProcess}
            disabled={!fileBytes || totalRedactions === 0}
            loading={loading}
          />
        </>
      )}
    </div>
  );
}
