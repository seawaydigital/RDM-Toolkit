import { useState, useCallback, useRef, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from 'lucide-react';
import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import InfoCard from '../../components/ui/InfoCard';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ResultPanel from '../../components/ui/ResultPanel';
import ErrorCard from '../../components/ui/ErrorCard';
import EncryptedPDFError from '../../components/ui/EncryptedPDFError';
import { PDF_VALIDATION, validatePDFHeader } from '../../utils/fileValidation';
import { buildOutputFilename } from '../../utils/filename';
import { pageView } from '../../utils/pageView';
import PositionFields from '../../components/ui/PositionFields';
import { renderAllThumbnails, renderPageThumbnail, loadPdfDocument, loadPdfLibDocument, destroyPdfDocument } from '../../utils/pdfThumbnails';

const DESCRIPTION =
  'Draw or type a signature and place it anywhere on a PDF page \u2014 entirely in your browser. Your document and signature are never uploaded or transmitted.';

const DISCLAIMER =
  'This tool produces a visual signature embedded as an image overlay. It does NOT create a legally certified digital signature under eIDAS, the ESIGN Act, or similar regulations. For legally binding digital signatures, use a qualified certificate-based signing service.';

const SIG_MODES = ['Draw', 'Type', 'Image File'];

const CHECKERBOARD_CSS = `repeating-conic-gradient(#f0f0f0 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px`;

function dataUrlToBytes(dataUrl) {
  const [meta, data] = dataUrl.split(',');
  if (!meta || !data || !meta.startsWith('data:')) {
    throw new Error('Invalid signature image data.');
  }
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/* ------------------------------------------------------------------ */
/*  Drawing canvas (transparent background)                            */
/* ------------------------------------------------------------------ */
function DrawCanvas({ penColour, penSize, onSignatureChange }) {
  const canvasRef = useRef(null);
  const isDrawing = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  function getPos(e) {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (canvasRef.current.width / rect.width),
      y: (clientY - rect.top) * (canvasRef.current.height / rect.height),
    };
  }

  function startDraw(e) {
    e.preventDefault();
    isDrawing.current = true;
    lastPos.current = getPos(e);
  }

  function draw(e) {
    if (!isDrawing.current) return;
    e.preventDefault();
    const pos = getPos(e);
    const ctx = canvasRef.current.getContext('2d');
    ctx.strokeStyle = penColour;
    ctx.lineWidth = penSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastPos.current = pos;
  }

  function endDraw() {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    // Canvas already has transparent background - export as PNG with alpha preserved
    onSignatureChange(canvasRef.current.toDataURL('image/png'));
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onSignatureChange(null);
  }

  return (
    <div className="sign-draw">
      <canvas
        ref={canvasRef}
        width={500}
        height={200}
        className="sign-draw-canvas"
        role="img"
        aria-label="Drawing area for your signature. Drawing needs a mouse, pen or finger. To use a keyboard, choose Type or Image File."
        style={{ background: CHECKERBOARD_CSS }}
        onMouseDown={startDraw}
        onMouseMove={draw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={draw}
        onTouchEnd={endDraw}
      />
      <button className="sign-clear-btn" onClick={clearCanvas} type="button">Clear</button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Typed signature (transparent background)                           */
/* ------------------------------------------------------------------ */
function TypeSignature({ onSignatureChange }) {
  const [text, setText] = useState('');
  const [sigFontSize, setSigFontSize] = useState(48);
  const [sigColour, setSigColour] = useState('#000000');
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    // Clear to transparent - no white fill
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (text.trim()) {
      ctx.fillStyle = sigColour;
      ctx.font = `italic ${sigFontSize}px "Brush Script MT", "Segoe Script", "Comic Sans MS", cursive`;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 20, canvas.height / 2);
      onSignatureChange(canvas.toDataURL('image/png'));
    } else {
      onSignatureChange(null);
    }
  }, [text, sigFontSize, sigColour, onSignatureChange]);

  return (
    <div className="sign-type">
      <input
        type="text"
        className="sign-type-input"
        aria-label="Type your signature"
        placeholder="Type your signature"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="sign-type-controls">
        <label className="sign-type-label">
          Size
          <input type="range" min={24} max={72} value={sigFontSize} onChange={(e) => setSigFontSize(Number(e.target.value))} />
          <span aria-hidden="true">{sigFontSize}px</span>
        </label>
        <label className="sign-type-label">
          Colour
          <input type="color" value={sigColour} onChange={(e) => setSigColour(e.target.value)} />
        </label>
      </div>
      <canvas
        ref={canvasRef}
        width={500}
        height={200}
        className="sign-type-preview"
        role="img"
        aria-label={text.trim() ? `Your typed signature: ${text}` : 'Preview of your typed signature, empty'}
        style={{ background: CHECKERBOARD_CSS }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main component                                                     */
/* ------------------------------------------------------------------ */
export default function SignPDF({ tool, navigateTo }) {
  /* Step 1: Signature creation */
  const [sigMode, setSigMode] = useState(0);
  const [signatureDataUrl, setSignatureDataUrl] = useState(null);
  const [penColour, setPenColour] = useState('#000000');
  const [penSize, setPenSize] = useState(3);
  const [uploadedSigUrl, setUploadedSigUrl] = useState(null);

  /* Step 2: Upload PDF */
  const [file, setFile] = useState(null);
  const [fileBytes, setFileBytes] = useState(null);
  const [pageCount, setPageCount] = useState(0);
  const [thumbnails, setThumbnails] = useState({});

  /* Step 3: Select page */
  const [selectedPage, setSelectedPage] = useState(null);

  /* Step 4: Place signature */
  const [pagePreview, setPagePreview] = useState(null);
  const [sigPosPercent, setSigPosPercent] = useState({ x: 50, y: 80 });
  const [sigSizePercent, setSigSizePercent] = useState(30);
  const [isDraggingSig, setIsDraggingSig] = useState(false);
  const previewRef = useRef(null);

  /* Common state */
  const [step, setStep] = useState(1);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [encryptedError, setEncryptedError] = useState(false);
  const [thumbSize, setThumbSize] = useState(160);

  // Each step replaces the last one on screen, button and all. Move focus to
  // the new step's heading so keyboard and screen-reader users land on it.
  const stepHeadingRef = useRef(null);
  const firstStepShown = useRef(true);
  useEffect(() => {
    if (firstStepShown.current) {
      firstStepShown.current = false;
      return;
    }
    stepHeadingRef.current?.focus();
  }, [step]);

  const activeSigUrl = sigMode === 2 ? uploadedSigUrl : signatureDataUrl;

  /* ---- file upload (Step 2) ---- */
  const handleFilesSelected = useCallback(async ([f]) => {
    setError(null);
    setEncryptedError(false);
    setPagePreview(null);
    setSelectedPage(null);
    try {
      const valid = await validatePDFHeader(f);
      if (!valid) {
        setError('The selected file does not appear to be a valid PDF.');
        return;
      }
      const bytes = await f.arrayBuffer();
      const uint8 = new Uint8Array(bytes).slice();

      const { isEncrypted } = await loadPdfLibDocument(uint8, { PDFDocument });
      if (isEncrypted) {
        setEncryptedError(true);
        return;
      }

      const pdfJsDoc = await loadPdfDocument(uint8.slice());
      const count = pdfJsDoc.numPages;
      setFile(f);
      setFileBytes(uint8);
      setPageCount(count);
      setSelectedPage(count); // default last page
      setThumbnails({});
      await renderAllThumbnails(pdfJsDoc, (num, url) => {
        setThumbnails((prev) => ({ ...prev, [num]: url }));
      });
    } catch (e) {
      console.error('PDF load failed:', e);
      setError('Failed to load PDF. The file may be corrupted or in an unsupported format.');
    }
  }, []);

  /* ---- render large page preview for placement (Step 4) ---- */
  async function loadPagePreview(pageNum) {
    try {
      const pdfJsDoc = await loadPdfDocument(fileBytes.slice());
      // Render at scale 1.5 for a large, detailed preview
      const preview = await renderPageThumbnail(pdfJsDoc, pageNum, 1.5);
      setPagePreview(preview);
      destroyPdfDocument(pdfJsDoc);
    } catch (e) {
      console.error('Page preview rendering failed:', e);
      setError('Failed to render page preview.');
    }
  }

  /* ---- when user selects a page ---- */
  function handlePageSelect(num) {
    setSelectedPage(num);
  }

  /* ---- proceed from page selection to placement ---- */
  async function handleGoToPlacement() {
    if (!selectedPage) return;
    await loadPagePreview(selectedPage);
    setStep(4);
  }

  /* ---- signature drag & resize on preview ---- */
  const dragMode = useRef(null); // 'move' | 'resize'
  const dragStart = useRef({ x: 0, y: 0, origPos: null, origSize: 0 });

  function getEventPct(e) {
    const rect = previewRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * 100,
      y: ((clientY - rect.top) / rect.height) * 100,
    };
  }

  function handlePreviewMouseDown(e) {
    e.preventDefault();
    const pct = getEventPct(e);
    dragMode.current = 'move';
    dragStart.current = { x: pct.x, y: pct.y, origPos: { ...sigPosPercent }, origSize: sigSizePercent };
    setIsDraggingSig(true);
    setSigPosPercent({ x: Math.max(0, Math.min(100, pct.x)), y: Math.max(0, Math.min(100, pct.y)) });
  }

  function handleResizeMouseDown(e) {
    e.preventDefault();
    e.stopPropagation();
    const pct = getEventPct(e);
    dragMode.current = 'resize';
    dragStart.current = { x: pct.x, y: pct.y, origPos: { ...sigPosPercent }, origSize: sigSizePercent };
    setIsDraggingSig(true);
  }

  function handlePreviewMouseMove(e) {
    if (!isDraggingSig) return;
    const pct = getEventPct(e);

    if (dragMode.current === 'resize') {
      // Distance from centre determines width — aspect ratio is locked via CSS
      const dx = pct.x - sigPosPercent.x;
      const newSize = Math.max(5, Math.min(80, Math.abs(dx) * 2));
      setSigSizePercent(newSize);
    } else {
      setSigPosPercent({
        x: Math.max(0, Math.min(100, pct.x)),
        y: Math.max(0, Math.min(100, pct.y)),
      });
    }
  }

  function handlePreviewMouseUp() {
    setIsDraggingSig(false);
    dragMode.current = null;
  }

  /* ---- image upload for signature ---- */
  function handleSigImageUpload(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!validTypes.includes(f.type)) {
      setError('Please choose a PNG, JPG, or WebP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setUploadedSigUrl(reader.result);
    reader.readAsDataURL(f);
  }

  /* ---- embed signature into PDF ---- */
  async function handleEmbed() {
    setProcessing(true);
    setError(null);
    try {
      const pdfDoc = await PDFDocument.load(fileBytes.slice());
      const page = pdfDoc.getPages()[selectedPage - 1];
      const view = pageView(page);

      const sigBytes = dataUrlToBytes(activeSigUrl);

      // Always embed as PNG to preserve transparency / alpha channel
      let sigImage;
      if (activeSigUrl.includes('image/png')) {
        sigImage = await pdfDoc.embedPng(sigBytes);
      } else {
        // For JPG/WebP uploads, convert to PNG via canvas to preserve alpha
        const img = new Image();
        const loadPromise = new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
        img.src = activeSigUrl;
        await loadPromise;

        const cvs = document.createElement('canvas');
        cvs.width = img.naturalWidth;
        cvs.height = img.naturalHeight;
        const ctx = cvs.getContext('2d');
        // Do NOT fill background - keep transparent
        ctx.drawImage(img, 0, 0);
        const pngDataUrl = cvs.toDataURL('image/png');
        const pngBytes = dataUrlToBytes(pngDataUrl);
        sigImage = await pdfDoc.embedPng(pngBytes);
        cvs.remove();
      }

      const width = (sigSizePercent / 100) * view.width;
      const height = width * (sigImage.height / sigImage.width);
      const left = (sigPosPercent.x / 100) * view.width - width / 2;
      const bottom = (1 - sigPosPercent.y / 100) * view.height - height / 2;

      page.drawImage(sigImage, {
        ...view.toPage(left, bottom),
        width,
        height,
        rotate: degrees(view.rotation),
      });

      const outputBytes = await pdfDoc.save();
      const blob = new Blob([outputBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      setResult({
        filename: buildOutputFilename(file.name, 'signed', 'pdf'),
        originalSize: file.size,
        resultSize: outputBytes.byteLength,
        downloadUrl: url,
      });
    } catch (err) {
      if (err?.message?.toLowerCase().includes('encrypted') || err?.message?.toLowerCase().includes('password')) {
        setEncryptedError(true);
      } else {
        setError('Something went wrong while embedding the signature. Please try again.');
      }
    } finally {
      setProcessing(false);
    }
  }

  function handleRemoveFile() {
    setFile(null);
    setFileBytes(null);
    setPageCount(0);
    setThumbnails({});
    setSelectedPage(null);
    setPagePreview(null);
    setSigPosPercent({ x: 50, y: 80 });
    setSigSizePercent(30);
    setError(null);
    setEncryptedError(false);
  }

  function handleStartOver() {
    if (result?.downloadUrl) URL.revokeObjectURL(result.downloadUrl);
    handleRemoveFile();
    setSigMode(0);
    setSignatureDataUrl(null);
    setPenColour('#000000');
    setPenSize(3);
    setUploadedSigUrl(null);
    setStep(1);
    setResult(null);
  }

  /* ---- step labels ---- */
  const STEPS = [
    '1. Create Signature',
    '2. Choose PDF',
    '3. Select Page',
    '4. Place Signature',
  ];

  /* ---- render result ---- */
  if (result) {
    return (
      <div>
        <InfoCard
          description={DESCRIPTION}
          limitations={[
            'This is a visual signature only — not a legally certified digital signature',
            'Does not add cryptographic verification or audit trail',
            "Check your jurisdiction's requirements for legally binding signatures",
          ]}
        />
        <ResultPanel {...result} onStartOver={handleStartOver} />
      </div>
    );
  }

  return (
    <div>
      <InfoCard
        description={DESCRIPTION}
        limitations={[
          'This is a visual signature only — not a legally certified digital signature',
          'Does not add cryptographic verification or audit trail',
          "Check your jurisdiction's requirements for legally binding signatures",
        ]}
      />

      <div className="info-card" style={{ borderLeftColor: 'var(--accent-amber)', marginBottom: 'var(--space-lg)' }}>
        <p className="info-card-description" style={{ fontSize: 13 }}>{DISCLAIMER}</p>
      </div>

      {encryptedError && <EncryptedPDFError onNavigate={navigateTo} />}
      {error && <ErrorCard title="Error" message={error} />}

      {/* Step indicator */}
      <ol className="sign-steps-indicator" aria-label="Steps">
        {STEPS.map((label, idx) => {
          const stepNum = idx + 1;
          let className = 'sign-step-dot';
          if (step === stepNum) className += ' sign-step-dot--active';
          else if (step > stepNum) className += ' sign-step-dot--done';
          return (
            <li key={label} className={className} aria-current={step === stepNum ? 'step' : undefined}>
              {label}
              {step > stepNum && <span className="visually-hidden"> (done)</span>}
            </li>
          );
        })}
      </ol>

      {/* ===== STEP 1: Create signature ===== */}
      {step === 1 && (
        <>
          <h2 className="sign-section-title" ref={stepHeadingRef} tabIndex={-1}>Create Your Signature</h2>

          <div className="sign-mode-tabs" role="group" aria-label="How to create your signature">
            {SIG_MODES.map((mode, idx) => (
              <button
                key={mode}
                type="button"
                aria-pressed={sigMode === idx}
                className={`sign-mode-tab ${sigMode === idx ? 'sign-mode-tab--active' : ''}`}
                onClick={() => setSigMode(idx)}
              >
                {mode}
              </button>
            ))}
          </div>

          {sigMode === 0 && (
            <div className="sign-draw-wrapper">
              <div className="sign-draw-controls">
                <label className="sign-colour-label">
                  Pen Colour
                  <input type="color" value={penColour} onChange={(e) => setPenColour(e.target.value)} />
                </label>
                <label className="sign-colour-label">
                  Pen Size
                  <input type="range" min={1} max={8} step={0.5} value={penSize} onChange={(e) => setPenSize(Number(e.target.value))} />
                  <span aria-hidden="true" style={{ fontFamily: 'var(--font-mono)', fontSize: 12, minWidth: 28, textAlign: 'center' }}>{penSize}px</span>
                </label>
              </div>
              <DrawCanvas penColour={penColour} penSize={penSize} onSignatureChange={setSignatureDataUrl} />
            </div>
          )}

          {sigMode === 1 && (
            <TypeSignature onSignatureChange={setSignatureDataUrl} />
          )}

          {sigMode === 2 && (
            <div className="sign-upload-wrapper">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleSigImageUpload}
                className="sign-upload-input"
                aria-label="Choose an image of your signature (PNG, JPG or WebP)"
              />
              {uploadedSigUrl && (
                <img
                  src={uploadedSigUrl}
                  alt="Your signature image"
                  className="sign-upload-preview"
                  style={{ background: CHECKERBOARD_CSS }}
                />
              )}
            </div>
          )}

          {/* Signature preview */}
          {activeSigUrl && (
            <div className="sign-sig-preview">
              <p className="sign-sig-preview-label">Your signature</p>
              <img
                src={activeSigUrl}
                alt={sigMode === 1 ? 'Your typed signature' : 'Your signature'}
                className="sign-sig-preview-img"
                style={{ background: CHECKERBOARD_CSS }}
              />
            </div>
          )}

          <div className="sign-step-nav">
            <span />
            <button
              className="sign-next-btn"
              onClick={() => setStep(2)}
              disabled={!activeSigUrl}
            >
              Next: Choose PDF <ChevronRight size={16} />
            </button>
          </div>
        </>
      )}

      {/* ===== STEP 2: Choose PDF ===== */}
      {step === 2 && (
        <>
          <h2 className="sign-section-title" ref={stepHeadingRef} tabIndex={-1}>Choose Your PDF</h2>

          {/* Compact signature preview */}
          {activeSigUrl && (
            <div className="sign-sig-preview sign-sig-preview--compact">
              <img
                src={activeSigUrl}
                alt="Your signature"
                className="sign-sig-preview-img"
                style={{ background: CHECKERBOARD_CSS, maxHeight: 60 }}
              />
              <button className="sign-back-btn" onClick={() => setStep(1)}>
                <ChevronLeft size={14} /> Change Signature
              </button>
            </div>
          )}

          {!file && (
            <DropZone
              accept=".pdf"
              validationConfig={PDF_VALIDATION}
              onFilesSelected={handleFilesSelected}
              label="Drop a PDF here or click to browse"
              sublabel="Single PDF file"
            />
          )}

          {file && (
            <>
              <div className="tool-file-preview">
                <span className="tool-file-name">{file.name}</span>
                <span className="tool-file-size">{pageCount} page{pageCount !== 1 ? 's' : ''}</span>
                <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Remove file">
                  <X size={14} />
                  Remove
                </button>
              </div>

              <div className="sign-step-nav">
                <button className="sign-back-btn" onClick={() => setStep(1)}>
                  <ChevronLeft size={14} /> Back
                </button>
                <button
                  className="sign-next-btn"
                  onClick={() => setStep(3)}
                >
                  Next: Select Page <ChevronRight size={16} />
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* ===== STEP 3: Select page ===== */}
      {step === 3 && (
        <>
          <h2 className="sign-section-title" ref={stepHeadingRef} tabIndex={-1}>Select the Page to Sign</h2>
          <p className="sign-section-subtitle">Select the page that needs your signature. The last page is selected to start with.</p>

          <div className="zoom-controls">
            <button className="zoom-btn" onClick={() => setThumbSize(s => Math.max(80, s - 40))} disabled={thumbSize <= 80} aria-label="Zoom out">
              <ZoomOut size={16} />
            </button>
            <span className="zoom-label">{thumbSize}px</span>
            <button className="zoom-btn" onClick={() => setThumbSize(s => Math.min(300, s + 40))} disabled={thumbSize >= 300} aria-label="Zoom in">
              <ZoomIn size={16} />
            </button>
          </div>

          <div className="sign-page-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${thumbSize}px, 1fr))` }}>
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((num) => (
              <button
                type="button"
                key={num}
                aria-pressed={selectedPage === num}
                className={`sign-page-card ${selectedPage === num ? 'sign-page-card--selected' : ''}`}
                onClick={() => handlePageSelect(num)}
              >
                {thumbnails[num] ? (
                  <img src={thumbnails[num]} alt="" className="sign-page-thumb" draggable={false} />
                ) : (
                  <span className="sign-page-placeholder" aria-hidden="true">Loading…</span>
                )}
                <span className="sign-page-num"><span className="visually-hidden">Page </span>{num}</span>
              </button>
            ))}
          </div>

          <div className="sign-step-nav">
            <button className="sign-back-btn" onClick={() => setStep(2)}>
              <ChevronLeft size={14} /> Back
            </button>
            <button
              className="sign-next-btn"
              onClick={handleGoToPlacement}
              disabled={!selectedPage}
            >
              Next: Place Signature <ChevronRight size={16} />
            </button>
          </div>
        </>
      )}

      {/* ===== STEP 4: Place signature on page ===== */}
      {step === 4 && (
        <>
          <h2 className="sign-section-title" ref={stepHeadingRef} tabIndex={-1}>Place Your Signature on Page {selectedPage}</h2>
          <p className="sign-section-subtitle">Click or drag on the page to move your signature and drag a corner to resize it, or type its position and size under the page.</p>

          {pagePreview ? (
            <div
              ref={previewRef}
              className="sign-placement-container"
              onMouseDown={handlePreviewMouseDown}
              onMouseMove={handlePreviewMouseMove}
              onMouseUp={handlePreviewMouseUp}
              onMouseLeave={handlePreviewMouseUp}
              onTouchStart={handlePreviewMouseDown}
              onTouchMove={(e) => { e.preventDefault(); handlePreviewMouseMove(e); }}
              onTouchEnd={handlePreviewMouseUp}
            >
              <img
                src={pagePreview}
                alt={`Page ${selectedPage} preview`}
                className="sign-placement-page"
                draggable={false}
              />
              {activeSigUrl && (
                <div
                  className="sign-transform-box"
                  style={{
                    left: `${sigPosPercent.x}%`,
                    top: `${sigPosPercent.y}%`,
                    width: `${sigSizePercent}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                >
                  <img
                    src={activeSigUrl}
                    alt="Your signature, as placed"
                    className="sign-transform-img"
                    draggable={false}
                  />
                  {/* Corner resize handles */}
                  <div className="sign-resize-handle sign-resize-handle--tl" onMouseDown={handleResizeMouseDown} onTouchStart={handleResizeMouseDown} />
                  <div className="sign-resize-handle sign-resize-handle--tr" onMouseDown={handleResizeMouseDown} onTouchStart={handleResizeMouseDown} />
                  <div className="sign-resize-handle sign-resize-handle--bl" onMouseDown={handleResizeMouseDown} onTouchStart={handleResizeMouseDown} />
                  <div className="sign-resize-handle sign-resize-handle--br" onMouseDown={handleResizeMouseDown} onTouchStart={handleResizeMouseDown} />
                </div>
              )}
            </div>
          ) : (
            <div className="sign-placement-hint">
              <p>Loading the page…</p>
            </div>
          )}

          <PositionFields
            legend="Signature position and size (percent of the page)"
            fields={[
              { key: 'x', label: 'Middle, from left', unit: '%', value: Math.round(sigPosPercent.x * 10) / 10, min: 0, max: 100 },
              { key: 'y', label: 'Middle, from top', unit: '%', value: Math.round(sigPosPercent.y * 10) / 10, min: 0, max: 100 },
              { key: 'size', label: 'Width', unit: '%', value: Math.round(sigSizePercent * 10) / 10, min: 5, max: 80 },
            ]}
            onChange={(key, n) => {
              if (key === 'size') setSigSizePercent(n);
              else setSigPosPercent(prev => ({ ...prev, [key]: n }));
            }}
          />

          <div className="sign-step-nav">
            <button className="sign-back-btn" onClick={() => setStep(3)}>
              <ChevronLeft size={14} /> Back to Page Selection
            </button>
            <ActionButton
              label="Embed Signature"
              onClick={handleEmbed}
              disabled={!activeSigUrl || !pagePreview || processing}
              loading={processing}
            />
          </div>
        </>
      )}
    </div>
  );
}
