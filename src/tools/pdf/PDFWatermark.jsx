import { useState, useCallback, useRef } from 'react';
import { PDFDocument, rgb, degrees } from '@cantoo/pdf-lib';
import InfoCard from '../../components/ui/InfoCard';
import { assertPrintable } from '../../utils/pdfText';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ResultPanel from '../../components/ui/ResultPanel';
import ErrorCard from '../../components/ui/ErrorCard';
import EncryptedPDFError from '../../components/ui/EncryptedPDFError';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { PDF_VALIDATION, validatePDFHeader, formatFileSize } from '../../utils/fileValidation';
import { buildOutputFilename } from '../../utils/filename';
import { renderPageThumbnail, loadPdfDocument, loadPdfLibDocument, pdfHasFormFields, destroyPdfDocument } from '../../utils/pdfThumbnails';
import { FormFieldsNotice } from '../../components/ui/ToolCaveats';
import ToggleGroup from '../../components/ui/ToggleGroup';
import { pageView, centredStart } from '../../utils/pageView';

const FONT_SIZES = [24, 36, 48, 72];
const COLORS = {
  red: { label: 'Red', value: [1, 0, 0] },
  grey: { label: 'Grey', value: [0.5, 0.5, 0.5] },
  blue: { label: 'Blue', value: [0, 0, 0.8] },
};
const ROTATIONS = {
  diagonal: { label: 'Diagonal', degrees: 45 },
  horizontal: { label: 'Horizontal', degrees: 0 },
};

export default function PDFWatermark({ tool, navigateTo }) {
  const [file, setFile] = useState(null);
  const [fileBytes, setFileBytes] = useState(null);
  const [hasFormFields, setHasFormFields] = useState(false);
  const [thumbnail, setThumbnail] = useState(null);
  const [thumbSize, setThumbSize] = useState(160);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const [watermarkText, setWatermarkText] = useState('DRAFT');
  const [fontSize, setFontSize] = useState(48);
  const [color, setColor] = useState('red');
  const [opacity, setOpacity] = useState(0.3);
  const [rotation, setRotation] = useState('diagonal');

  const pdfJsDocRef = useRef(null);

  const handleFileSelected = useCallback(async ([selectedFile]) => {
    setError(null);
    setResult(null);
    setThumbnail(null);
    setHasFormFields(false);

    const isValid = await validatePDFHeader(selectedFile);
    if (!isValid) {
      setError('This file does not appear to be a valid PDF.');
      return;
    }

    try {
      const rawBytes = await selectedFile.arrayBuffer();
      const bytesCopy = new Uint8Array(rawBytes).slice();

      const { isEncrypted } = await loadPdfLibDocument(bytesCopy, { PDFDocument });
      if (isEncrypted) {
        setError('__encrypted__');
        return;
      }

      setFile(selectedFile);
      setFileBytes(bytesCopy);

      // Advisory form-field scan (copies bytes synchronously — safe to run
      // before the thumbnail render below slices this buffer).
      pdfHasFormFields(bytesCopy).then(setHasFormFields);

      try {
        const pdfJsDoc = await loadPdfDocument(bytesCopy.slice());
        if (pdfJsDocRef.current) destroyPdfDocument(pdfJsDocRef.current);
        pdfJsDocRef.current = pdfJsDoc;
        const thumbUrl = await renderPageThumbnail(pdfJsDoc, 1);
        setThumbnail(thumbUrl);
      } catch (e) {
        console.error('Thumbnail rendering failed:', e);
      }
    } catch (e) {
      console.error('PDF load failed:', e);
      setError('Something went wrong while reading the PDF. Please try a different file.');
    }
  }, []);

  const handleProcess = useCallback(async () => {
    if (!fileBytes || !watermarkText.trim()) return;
    setLoading(true);
    setError(null);

    try {
      const { pdfDoc, isEncrypted } = await loadPdfLibDocument(fileBytes.slice(), { PDFDocument });
      if (isEncrypted) {
        setError('__encrypted__');
        return;
      }

      const font = await pdfDoc.embedFont('Helvetica');
      assertPrintable(font, watermarkText);
      const pages = pdfDoc.getPages();
      const [r, g, b] = COLORS[color].value;
      const rotDeg = ROTATIONS[rotation].degrees;

      for (const page of pages) {
        const view = pageView(page);
        const textWidth = font.widthOfTextAtSize(watermarkText, fontSize);
        // Capital letters stand about 0.7 of the font size above the baseline.
        const start = centredStart(view, textWidth, fontSize * 0.7, rotDeg);

        page.drawText(watermarkText, {
          ...view.toPage(start.left, start.bottom),
          size: fontSize,
          font,
          color: rgb(r, g, b),
          opacity,
          rotate: degrees(view.rotation + rotDeg),
        });
      }

      const resultBytes = await pdfDoc.save();
      const blob = new Blob([resultBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const filename = buildOutputFilename(file.name, 'watermarked', 'pdf');

      // Show the finished first page, so the watermark can be checked here.
      let preview = null;
      try {
        const outDoc = await loadPdfDocument(resultBytes.slice());
        preview = await renderPageThumbnail(outDoc, 1);
        destroyPdfDocument(outDoc);
      } catch (e) {
        console.error('Result preview failed:', e);
      }

      setResult({
        filename,
        originalSize: file.size,
        resultSize: resultBytes.byteLength,
        downloadUrl: url,
        preview,
      });
    } catch (e) {
      if (!e?.userMessage) console.error('[PDFWatermark]', e);
      setError(e?.userMessage || 'Something went wrong while adding the watermark. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [fileBytes, file, watermarkText, fontSize, color, opacity, rotation]);

  const handleRemoveFile = useCallback(() => {
    if (pdfJsDocRef.current) { destroyPdfDocument(pdfJsDocRef.current); pdfJsDocRef.current = null; }
    setFile(null);
    setFileBytes(null);
    setThumbnail(null);
    setError(null);
  }, []);

  const handleStartOver = useCallback(() => {
    if (result?.downloadUrl) URL.revokeObjectURL(result.downloadUrl);
    if (pdfJsDocRef.current) { destroyPdfDocument(pdfJsDocRef.current); pdfJsDocRef.current = null; }
    setFile(null);
    setFileBytes(null);
    setThumbnail(null);
    setResult(null);
    setError(null);
  }, [result]);

  if (result) {
    return (
      <div>
        <InfoCard description={tool.description} />
        <ResultPanel
          filename={result.filename}
          originalSize={result.originalSize}
          resultSize={result.resultSize}
          downloadUrl={result.downloadUrl}
          onStartOver={handleStartOver}
          preview={
            result.preview ? (
              <img
                src={result.preview}
                alt="First page with the watermark"
                style={{ maxHeight: 320, borderRadius: 'var(--radius-sm)' }}
              />
            ) : null
          }
        />
      </div>
    );
  }

  return (
    <div>
      <InfoCard
        description="Add a text watermark to every page of your PDF. Choose the text, size, colour, opacity and rotation. Your file never leaves your browser."
      />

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
        />
      )}

      {file && (
        <>
          <div className="tool-file-preview">
            <span className="tool-file-name">{file.name}</span>
            <span className="tool-file-size">{formatFileSize(file.size)}</span>
            <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Remove file">
              <X size={14} />
              Remove
            </button>
          </div>

          {thumbnail && (
            <>
              <div className="zoom-controls" style={{ marginTop: 'var(--space-md)' }}>
                <button className="zoom-btn" onClick={() => setThumbSize(s => Math.max(80, s - 40))} disabled={thumbSize <= 80} aria-label="Zoom out">
                  <ZoomOut size={16} />
                </button>
                <span className="zoom-label">{thumbSize}px</span>
                <button className="zoom-btn" onClick={() => setThumbSize(s => Math.min(300, s + 40))} disabled={thumbSize >= 300} aria-label="Zoom in">
                  <ZoomIn size={16} />
                </button>
              </div>
              <img
                src={thumbnail}
                alt="First page preview"
                className="compress-thumbnail"
                style={{ maxHeight: thumbSize * 2.5 }}
              />
            </>
          )}

          {/* Watermark options */}
          <div style={{
            background: 'var(--bg-secondary)', border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)', padding: 'var(--space-lg)',
            marginTop: 'var(--space-lg)', marginBottom: 'var(--space-lg)',
            display: 'flex', flexDirection: 'column', gap: 'var(--space-md)',
          }}>
            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
              Watermark Options
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label htmlFor="watermark-text" className="toggle-group-label">Text</label>
              <input
                id="watermark-text"
                type="text"
                value={watermarkText}
                onChange={e => setWatermarkText(e.target.value)}
                placeholder="e.g. DRAFT"
                style={{
                  padding: '6px 10px', fontSize: 13, fontFamily: 'var(--font-mono)',
                  background: 'var(--bg-primary)', border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)',
                }}
              />
            </div>

            <ToggleGroup
              label="Font size (pt)"
              options={FONT_SIZES.map(s => ({ value: s, label: s }))}
              value={fontSize}
              onChange={setFontSize}
            />
            <ToggleGroup
              label="Colour"
              options={Object.entries(COLORS).map(([value, { label }]) => ({ value, label }))}
              value={color}
              onChange={setColor}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label htmlFor="watermark-opacity" className="toggle-group-label">
                Opacity: {Math.round(opacity * 100)}%
              </label>
              <input
                id="watermark-opacity"
                type="range"
                min="0.1"
                max="0.5"
                step="0.05"
                value={opacity}
                aria-valuetext={`${Math.round(opacity * 100)}%`}
                onChange={e => setOpacity(parseFloat(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--accent-cyan)' }}
              />
            </div>

            <ToggleGroup
              label="Rotation"
              options={Object.entries(ROTATIONS).map(([value, { label }]) => ({ value, label }))}
              value={rotation}
              onChange={setRotation}
            />
          </div>

          {hasFormFields && <FormFieldsNotice action="watermarking" />}

          <ActionButton
            label="Add Watermark"
            onClick={handleProcess}
            disabled={!fileBytes || !watermarkText.trim()}
            loading={loading}
          />
        </>
      )}
    </div>
  );
}
