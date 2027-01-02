import { useState, useCallback, useRef, useEffect } from 'react';
import InfoCard from '../../components/ui/InfoCard';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ResultPanel from '../../components/ui/ResultPanel';
import ErrorCard from '../../components/ui/ErrorCard';
import PositionFields from '../../components/ui/PositionFields';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { IMAGE_VALIDATION, formatFileSize } from '../../utils/fileValidation';
import { buildOutputFilename } from '../../utils/filename';

function getExtFromMime(mime) {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/bmp') return 'bmp';
  return 'jpg';
}

function getOutputMime(file) {
  if (file.type === 'image/png') return 'image/png';
  if (file.type === 'image/webp') return 'image/webp';
  return 'image/png'; // default to PNG to maintain quality
}

export default function ImageCropper({ tool }) {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [originalDimensions, setOriginalDimensions] = useState(null);
  const [previewSize, setPreviewSize] = useState(400);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  // Crop selection state (in image coordinates)
  const [cropStart, setCropStart] = useState(null);
  const [cropEnd, setCropEnd] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const imgRef = useRef(null);

  const handleFileSelected = useCallback(([selectedFile]) => {
    setError(null);
    setResult(null);
    setCropStart(null);
    setCropEnd(null);

    const url = URL.createObjectURL(selectedFile);
    const img = new Image();
    img.onload = () => {
      setOriginalDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      setPreviewUrl(url);
      setFile(selectedFile);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError('Failed to load the image. Please try a different file.');
    };
    img.src = url;
  }, []);

  // Convert mouse event to image-space coordinates
  const eventToImageCoords = useCallback((e) => {
    const imgEl = imgRef.current;
    if (!imgEl || !originalDimensions) return null;
    const rect = imgEl.getBoundingClientRect();
    const scaleX = originalDimensions.width / rect.width;
    const scaleY = originalDimensions.height / rect.height;
    const x = Math.round(Math.max(0, Math.min(originalDimensions.width, (e.clientX - rect.left) * scaleX)));
    const y = Math.round(Math.max(0, Math.min(originalDimensions.height, (e.clientY - rect.top) * scaleY)));
    return { x, y };
  }, [originalDimensions]);

  // Pointer events cover mouse, pen and touch.
  const handlePointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const coords = eventToImageCoords(e);
    if (!coords) return;
    setCropStart(coords);
    setCropEnd(coords);
    setIsDragging(true);
  }, [eventToImageCoords]);

  // Listen on window so a drag can run past the edge of the image
  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e) => {
      const coords = eventToImageCoords(e);
      if (coords) setCropEnd(coords);
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDragging, eventToImageCoords]);

  // Compute normalized crop rect
  const getCropRect = useCallback(() => {
    if (!cropStart || !cropEnd) return null;
    const x = Math.min(cropStart.x, cropEnd.x);
    const y = Math.min(cropStart.y, cropEnd.y);
    const w = Math.abs(cropEnd.x - cropStart.x);
    const h = Math.abs(cropEnd.y - cropStart.y);
    if (w < 1 || h < 1) return null;
    return { x, y, w, h };
  }, [cropStart, cropEnd]);

  const cropRect = getCropRect();

  // The same selection, typed. Starts from the whole image, so changing one
  // number is enough to trim one side.
  const fieldRect = cropRect || (originalDimensions
    ? { x: 0, y: 0, w: originalDimensions.width, h: originalDimensions.height }
    : null);

  const handleFieldChange = (key, n) => {
    const { width, height } = originalDimensions;
    const next = { ...fieldRect, [key]: Math.round(n) };
    if (key === 'x') next.w = Math.min(next.w, width - next.x);
    if (key === 'y') next.h = Math.min(next.h, height - next.y);
    if (key === 'w') next.w = Math.min(next.w, width - next.x);
    if (key === 'h') next.h = Math.min(next.h, height - next.y);
    setCropStart({ x: next.x, y: next.y });
    setCropEnd({ x: next.x + next.w, y: next.y + next.h });
  };

  const handleCrop = useCallback(async () => {
    if (!file || !cropRect || !originalDimensions) return;
    setLoading(true);
    setError(null);

    try {
      const blob = await cropToBlob(file, cropRect, originalDimensions);
      const outputMime = getOutputMime(file);
      const ext = getExtFromMime(outputMime);
      const url = URL.createObjectURL(blob);
      const filename = buildOutputFilename(file.name, 'cropped', ext);

      setResult({
        filename,
        originalSize: file.size,
        resultSize: blob.size,
        downloadUrl: url,
      });
    } catch {
      setError('Something went wrong while cropping the image. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [file, cropRect, originalDimensions]);

  const handleResetSelection = useCallback(() => {
    setCropStart(null);
    setCropEnd(null);
  }, []);

  const handleRemoveFile = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setOriginalDimensions(null);
    setCropStart(null);
    setCropEnd(null);
    setError(null);
  }, [previewUrl]);

  const handleStartOver = useCallback(() => {
    if (result?.downloadUrl) URL.revokeObjectURL(result.downloadUrl);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setOriginalDimensions(null);
    setCropStart(null);
    setCropEnd(null);
    setResult(null);
    setError(null);
    setPreviewSize(400);
  }, [result, previewUrl]);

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
            result.downloadUrl ? (
              <img
                src={result.downloadUrl}
                alt="Cropped preview"
                style={{ maxHeight: 200, maxWidth: 300, borderRadius: 'var(--radius-sm)' }}
              />
            ) : null
          }
        />
      </div>
    );
  }

  // In percentages, so the outline stays put when the preview is resized.
  const overlayPos = cropRect && originalDimensions ? {
    left: `${(cropRect.x / originalDimensions.width) * 100}%`,
    top: `${(cropRect.y / originalDimensions.height) * 100}%`,
    width: `${(cropRect.w / originalDimensions.width) * 100}%`,
    height: `${(cropRect.h / originalDimensions.height) * 100}%`,
  } : null;

  return (
    <div>
      <InfoCard description="Crop an image by drawing a rectangle on it or typing the area to keep. All processing runs in your browser — your photos never leave your machine." />

      {error && <ErrorCard title="Error" message={error} />}

      {!file && (
        <DropZone
          accept=".jpg,.jpeg,.png,.webp,.bmp"
          validationConfig={IMAGE_VALIDATION}
          onFilesSelected={handleFileSelected}
          label="Drop an image here or click to browse"
        />
      )}

      {file && (
        <>
          <div className="zoom-controls">
            <button className="zoom-btn" onClick={() => setPreviewSize(s => Math.max(150, s - 50))} disabled={previewSize <= 150} aria-label="Zoom out">
              <ZoomOut size={16} />
            </button>
            <span className="zoom-label">{previewSize}px</span>
            <button className="zoom-btn" onClick={() => setPreviewSize(s => Math.min(800, s + 50))} disabled={previewSize >= 800} aria-label="Zoom in">
              <ZoomIn size={16} />
            </button>
          </div>

          <div className="compress-preview">
            <div
              style={{
                position: 'relative',
                display: 'inline-block',
                cursor: 'crosshair',
                userSelect: 'none',
                touchAction: 'none',
                overflow: 'hidden',
                maxWidth: '100%',
              }}
              onPointerDown={handlePointerDown}
            >
              {previewUrl && (
                <img
                  ref={imgRef}
                  src={previewUrl}
                  alt="The image being cropped"
                  draggable={false}
                  style={{
                    maxHeight: previewSize,
                    maxWidth: '100%',
                    display: 'block',
                    borderRadius: 'var(--radius-sm)',
                  }}
                />
              )}

              {/* Dark overlay outside crop area using box-shadow technique */}
              {overlayPos && (
                <div style={{
                  position: 'absolute',
                  top: overlayPos.top,
                  left: overlayPos.left,
                  width: overlayPos.width,
                  height: overlayPos.height,
                  background: 'transparent',
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.5)',
                  border: '2px dashed rgba(255, 255, 255, 0.8)',
                  pointerEvents: 'none',
                  zIndex: 1,
                }} />
              )}
            </div>

            <div className="compress-file-info">
              <p className="compress-file-name">{file.name}</p>
              <p className="compress-file-size">
                {formatFileSize(file.size)}
                {originalDimensions && ` — ${originalDimensions.width} × ${originalDimensions.height}px`}
              </p>
            </div>
            <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Remove file">
              <X size={14} />
              Remove
            </button>
          </div>

          <p className="redact-editor-help" role="status">
            {cropRect
              ? `Keeping ${cropRect.w} × ${cropRect.h} pixels of ${originalDimensions.width} × ${originalDimensions.height}.`
              : 'Drag on the image to choose the area to keep, or type it below.'}
          </p>

          <div style={{ marginBottom: 'var(--space-lg)' }}>
            <PositionFields
              legend="Area to keep"
              fields={[
                { key: 'x', label: 'From left', unit: 'px', value: fieldRect.x, min: 0, max: originalDimensions.width - 1 },
                { key: 'y', label: 'From top', unit: 'px', value: fieldRect.y, min: 0, max: originalDimensions.height - 1 },
                { key: 'w', label: 'Width', unit: 'px', value: fieldRect.w, min: 1, max: originalDimensions.width },
                { key: 'h', label: 'Height', unit: 'px', value: fieldRect.h, min: 1, max: originalDimensions.height },
              ]}
              onChange={handleFieldChange}
            >
              {cropRect && (
                <button type="button" className="tool-small-btn" onClick={handleResetSelection}>
                  Clear selection
                </button>
              )}
            </PositionFields>
          </div>

          <ActionButton
            label="Crop Image"
            onClick={handleCrop}
            loading={loading}
            disabled={!cropRect}
          />
        </>
      )}
    </div>
  );
}

function cropToBlob(file, cropRect, originalDimensions) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = cropRect.w;
      canvas.height = cropRect.h;
      const ctx = canvas.getContext('2d');

      ctx.drawImage(
        img,
        cropRect.x, cropRect.y, cropRect.w, cropRect.h,
        0, 0, cropRect.w, cropRect.h
      );
      URL.revokeObjectURL(url);

      const outputMime = getOutputMime(file);
      canvas.toBlob(
        (blob) => {
          canvas.remove();
          if (blob) resolve(blob);
          else reject(new Error('Canvas toBlob failed'));
        },
        outputMime,
        1.0 // max quality to maintain original quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };
    img.src = url;
  });
}
