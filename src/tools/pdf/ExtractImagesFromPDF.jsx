import { useState, useCallback } from 'react';
import { OPS } from 'pdfjs-dist';
import JSZip from 'jszip';
import InfoCard from '../../components/ui/InfoCard';
import { listPageImages, resolvePageImage, toRgba } from '../../utils/pdfPageImages';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ResultPanel from '../../components/ui/ResultPanel';
import ErrorCard from '../../components/ui/ErrorCard';
import EncryptedPDFError from '../../components/ui/EncryptedPDFError';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { PDF_VALIDATION, validatePDFHeader, formatFileSize } from '../../utils/fileValidation';
import { buildOutputFilename } from '../../utils/filename';
import { renderAllThumbnails, loadPdfDocument, destroyPdfDocument } from '../../utils/pdfThumbnails';

function drawImage(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (image.bitmap) {
    ctx.drawImage(image.bitmap, 0, 0);
    return canvas;
  }
  const rgba = toRgba(image);
  if (!rgba) return null;
  ctx.putImageData(new ImageData(rgba, image.width, image.height), 0, 0);
  return canvas;
}

async function fingerprint(blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16)).join('.');
}

export default function ExtractImagesFromPDF({ tool, navigateTo }) {
  const [file, setFile] = useState(null);
  const [fileBytes, setFileBytes] = useState(null);
  const [thumbnails, setThumbnails] = useState([]);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [encryptedError, setEncryptedError] = useState(false);
  const [result, setResult] = useState(null);
  const [extractedPreviews, setExtractedPreviews] = useState([]);
  const [imageCount, setImageCount] = useState(null);
  const [failedCount, setFailedCount] = useState(0);
  const [thumbSize, setThumbSize] = useState(160);

  const handleFileSelected = useCallback(async ([selectedFile]) => {
    setError(null);
    setEncryptedError(false);
    setResult(null);
    setThumbnails([]);
    setPageCount(0);
    setExtractedPreviews([]);
    setImageCount(null);

    const isValid = await validatePDFHeader(selectedFile);
    if (!isValid) {
      setError('This file does not appear to be a valid PDF.');
      return;
    }

    setFile(selectedFile);

    try {
      const bytes = await selectedFile.arrayBuffer();
      const uint8 = new Uint8Array(bytes).slice();
      setFileBytes(uint8);

      let pdfJsDoc;
      try {
        pdfJsDoc = await loadPdfDocument(uint8.slice());
      } catch (e) {
        if (
          e.message &&
          (e.message.includes('encrypted') || e.message.includes('password'))
        ) {
          setEncryptedError(true);
          return;
        }
        throw e;
      }

      setPageCount(pdfJsDoc.numPages);

      renderAllThumbnails(pdfJsDoc, (pageNum, dataUrl) => {
        setThumbnails((prev) => {
          const next = [...prev];
          next[pageNum - 1] = dataUrl;
          return next;
        });
      });
    } catch (e) {
      console.error('PDF load failed:', e);
      setError('Failed to read the PDF. The file may be corrupted.');
    }
  }, []);

  const handleExtract = useCallback(async () => {
    if (!fileBytes) return;
    setLoading(true);
    setError(null);
    setExtractedPreviews([]);
    setImageCount(null);

    try {
      let pdfJsDoc;
      try {
        pdfJsDoc = await loadPdfDocument(fileBytes);
      } catch (e) {
        if (
          e.message &&
          (e.message.includes('encrypted') || e.message.includes('password'))
        ) {
          setEncryptedError(true);
          setLoading(false);
          return;
        }
        throw e;
      }

      const zip = new JSZip();
      const previews = [];
      const seen = new Set();
      let totalImages = 0;
      let failed = 0;

      for (let i = 1; i <= pdfJsDoc.numPages; i++) {
        const page = await pdfJsDoc.getPage(i);
        const operatorList = await page.getOperatorList();

        for (const item of listPageImages(operatorList, OPS)) {
          try {
            const image = await resolvePageImage(page, item);
            if (!image) { failed++; continue; }
            // Very small images are almost always rules, bullets and other artwork.
            if (image.width < 10 || image.height < 10) continue;

            const canvas = drawImage(image);
            const blob = canvas && await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
            if (!blob) { failed++; continue; }

            // A letterhead drawn on every page is one image, not one per page.
            const key = await fingerprint(blob);
            if (seen.has(key)) continue;
            seen.add(key);

            totalImages++;
            zip.file(`page${i}_image${totalImages}.png`, blob);
            if (previews.length < 20) previews.push(canvas.toDataURL('image/png'));
          } catch (e) {
            console.error('Image extraction failed:', e);
            failed++;
          }
        }

        page.cleanup();
      }

      destroyPdfDocument(pdfJsDoc);

      if (totalImages === 0) {
        setError(failed > 0
          ? 'This PDF has images, but your browser could not decode them.'
          : 'No images were found in this PDF.');
        setLoading(false);
        return;
      }

      setImageCount(totalImages);
      setFailedCount(failed);
      setExtractedPreviews(previews);

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const filename = buildOutputFilename(file.name, 'images-extracted', 'zip');

      setResult({
        filename,
        originalSize: file.size,
        resultSize: zipBlob.size,
        downloadUrl: url,
      });
    } catch (e) {
      console.error('Image extraction failed:', e);
      setError('Something went wrong during image extraction. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [fileBytes, file]);

  const handleRemoveFile = useCallback(() => {
    setFile(null);
    setFileBytes(null);
    setThumbnails([]);
    setPageCount(0);
    setError(null);
    setEncryptedError(false);
    setExtractedPreviews([]);
    setImageCount(null);
  }, []);

  const handleStartOver = useCallback(() => {
    if (result?.downloadUrl) {
      URL.revokeObjectURL(result.downloadUrl);
    }
    setFile(null);
    setFileBytes(null);
    setThumbnails([]);
    setPageCount(0);
    setLoading(false);
    setError(null);
    setEncryptedError(false);
    setResult(null);
    setExtractedPreviews([]);
    setImageCount(null);
  }, [result]);

  if (result) {
    return (
      <div>
        <InfoCard description="Pulls all embedded images out of a PDF and packages them as a downloadable ZIP. Extraction runs entirely in your browser." />

        {imageCount != null && (
          <p className="extract-summary">
            Saved {imageCount} different image{imageCount !== 1 ? 's' : ''} from {pageCount} page
            {pageCount !== 1 ? 's' : ''}. An image used on several pages is saved once.
            {failedCount > 0 && ` ${failedCount} could not be decoded and ${failedCount === 1 ? 'is' : 'are'} not in the ZIP.`}
          </p>
        )}

        {extractedPreviews.length > 0 && (
          <div className="thumbnail-grid extracted-image-grid">
            {extractedPreviews.map((src, i) => (
              <img
                key={i}
                src={src}
                alt={`Extracted image ${i + 1}`}
                className="thumbnail-image"
              />
            ))}
          </div>
        )}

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

  return (
    <div>
      <InfoCard description="Pulls all embedded images out of a PDF and packages them as a downloadable ZIP. Extraction runs entirely in your browser." />

      {encryptedError ? (
        <EncryptedPDFError onNavigate={navigateTo} />
      ) : error ? (
        <ErrorCard title="Error" message={error} />
      ) : null}

      {!file && (
        <DropZone
          accept=".pdf"
          validationConfig={PDF_VALIDATION}
          onFilesSelected={handleFileSelected}
          label="Drop a PDF here or click to browse"
          sublabel={formatFileSize(PDF_VALIDATION.blockSize) + ' max'}
        />
      )}

      {file && !encryptedError && (
        <div className="tool-file-preview">
          <span className="tool-file-name">{file.name}</span>
          <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Remove file">
            <X size={14} />
            Remove
          </button>
        </div>
      )}

      {thumbnails.length > 0 && (
        <>
          <div className="zoom-controls">
            <button className="zoom-btn" onClick={() => setThumbSize(s => Math.max(80, s - 40))} disabled={thumbSize <= 80} aria-label="Zoom out">
              <ZoomOut size={16} />
            </button>
            <span className="zoom-label">{thumbSize}px</span>
            <button className="zoom-btn" onClick={() => setThumbSize(s => Math.min(300, s + 40))} disabled={thumbSize >= 300} aria-label="Zoom in">
              <ZoomIn size={16} />
            </button>
          </div>
          <div className="thumbnail-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${thumbSize}px, 1fr))` }}>
            {thumbnails.map((src, i) =>
            src ? (
              <img
                key={i}
                src={src}
                alt={`Page ${i + 1}`}
                className="thumbnail-image"
              />
            ) : (
              <div key={i} className="thumbnail-placeholder" />
            )
          )}
          </div>
        </>
      )}

      {file && !encryptedError && (
        <ActionButton
          label={`Extract Images from ${pageCount} Page${pageCount !== 1 ? 's' : ''}`}
          onClick={handleExtract}
          disabled={!fileBytes}
          loading={loading}
        />
      )}
    </div>
  );
}
