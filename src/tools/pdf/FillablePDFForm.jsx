import { useState, useCallback, useRef, useEffect } from 'react';
import { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFNumber, PDFString } from '@cantoo/pdf-lib';
import {
  X,
  Type,
  CheckSquare,
  Circle,
  ChevronDown,
  Trash2,
  ChevronLeft,
  ChevronRight,
  MousePointer,
  PenLine,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import InfoCard from '../../components/ui/InfoCard';
import { assertPrintable } from '../../utils/pdfText';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ResultPanel from '../../components/ui/ResultPanel';
import ErrorCard from '../../components/ui/ErrorCard';
import EncryptedPDFError from '../../components/ui/EncryptedPDFError';
import { PDF_VALIDATION, validatePDFHeader } from '../../utils/fileValidation';
import { buildOutputFilename } from '../../utils/filename';
import { pageView } from '../../utils/pageView';
import PositionFields from '../../components/ui/PositionFields';
import { useModalFocus } from '../../hooks/useModalFocus';
import { announce } from '../../utils/announce';
import { renderPageThumbnail, loadPdfDocument, loadPdfLibDocument, destroyPdfDocument } from '../../utils/pdfThumbnails';

const DESCRIPTION =
  'Turn a flat PDF into a fillable form. Add text fields, checkboxes, radio buttons, dropdowns, and signature boxes wherever you need them on the page. Everything runs in your browser — your file is never uploaded.';

const LIMITATIONS = [
  'Only works on flat PDFs without existing form fields',
  'Visual layout (background graphics, lines, labels) is preserved as-is',
  'Signature boxes use the standard PDF signature widget — recipients sign in Adobe Reader\u2019s Fill & Sign or with a digital ID. For drawn signatures inside this app, use Sign PDF.',
];

const FIELD_TYPES = [
  { id: 'text', label: 'Text Field', icon: Type, defaultW: 160, defaultH: 24 },
  { id: 'checkbox', label: 'Checkbox', icon: CheckSquare, defaultW: 18, defaultH: 18 },
  { id: 'radio', label: 'Radio Button', icon: Circle, defaultW: 18, defaultH: 18 },
  { id: 'dropdown', label: 'Dropdown', icon: ChevronDown, defaultW: 160, defaultH: 24 },
  { id: 'signature', label: 'Signature', icon: PenLine, defaultW: 220, defaultH: 60 },
];

const MIN_FIELD_W = 12;
const MIN_FIELD_H = 12;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function defaultName(type, count) {
  const prefix =
    type === 'text' ? 'Text'
    : type === 'checkbox' ? 'Check'
    : type === 'radio' ? 'Radio'
    : type === 'signature' ? 'Signature'
    : 'Dropdown';
  return `${prefix}${count + 1}`;
}

export default function FillablePDFForm({ tool, navigateTo }) {
  const [file, setFile] = useState(null);
  const [fileBytes, setFileBytes] = useState(null);
  const [pages, setPages] = useState([]);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [fields, setFields] = useState([]);
  const [activeTool, setActiveTool] = useState(null);
  const [selectedFieldId, setSelectedFieldId] = useState(null);
  const [error, setError] = useState(null);
  const [encryptedError, setEncryptedError] = useState(false);
  const [hasFormFields, setHasFormFields] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [previewScale, setPreviewScale] = useState(0.9);
  const [fullscreen, setFullscreen] = useState(false);
  const [autoFit, setAutoFit] = useState(true);

  const pageWrapRef = useRef(null);
  const dragStateRef = useRef(null);
  const pageColumnRef = useRef(null);
  const editorRef = useRef(null);
  const nameFieldRef = useRef(null);
  const fieldListRef = useRef(null);
  const placedByKeyboard = useRef(false);

  const firstPage = pages[0];
  const isLandscape = firstPage ? firstPage.pdfWidth > firstPage.pdfHeight : false;

  // Fit-to-width: measure available width in the page column and set zoom.
  useEffect(() => {
    if (!autoFit) return;
    const col = pageColumnRef.current;
    const page = pages[currentPageIdx];
    if (!col || !page) return;

    const measure = () => {
      const available = col.clientWidth - 48;
      if (available <= 0) return;
      const fit = available / page.pdfWidth;
      const clamped = Math.max(0.4, Math.min(2.5, fit));
      setPreviewScale(clamped);
    };
    measure();

    const ro = new ResizeObserver(measure);
    ro.observe(col);
    return () => ro.disconnect();
  }, [autoFit, pages, currentPageIdx, fullscreen, isLandscape]);

  // Escape cancels placing a field. Fullscreen handles its own Escape below.
  useEffect(() => {
    if (!activeTool || fullscreen) return;
    function onKey(e) {
      if (e.key === 'Escape') setActiveTool(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, fullscreen]);

  // Fullscreen covers the rest of the page, so it behaves as a dialog.
  useModalFocus(editorRef, {
    active: fullscreen,
    onClose: () => (activeTool ? setActiveTool(null) : setFullscreen(false)),
  });

  // After placing a field from the keyboard, go to its name.
  useEffect(() => {
    if (!placedByKeyboard.current || !selectedFieldId) return;
    placedByKeyboard.current = false;
    nameFieldRef.current?.focus();
  }, [selectedFieldId]);

  const handleFilesSelected = useCallback(async ([f]) => {
    setError(null);
    setEncryptedError(false);
    setHasFormFields(false);
    setResult(null);
    setPages([]);
    setFields([]);
    setSelectedFieldId(null);
    setActiveTool(null);

    const valid = await validatePDFHeader(f);
    if (!valid) {
      setError('The selected file does not appear to be a valid PDF.');
      return;
    }

    try {
      const buf = await f.arrayBuffer();
      const bytes = new Uint8Array(buf).slice();

      const { pdfDoc, isEncrypted } = await loadPdfLibDocument(bytes, { PDFDocument });
      if (isEncrypted) {
        setEncryptedError(true);
        return;
      }

      const existingForm = pdfDoc.getForm().getFields();
      if (existingForm.length > 0) {
        setHasFormFields(true);
        setFile(f);
        return;
      }

      const pdfJsDoc = await loadPdfDocument(bytes.slice());
      const total = pdfJsDoc.numPages;
      const pageData = [];

      for (let i = 1; i <= total; i++) {
        const p = await pdfJsDoc.getPage(i);
        const vp = p.getViewport({ scale: 1 });
        const thumb = await renderPageThumbnail(pdfJsDoc, i, 1.5);
        pageData.push({
          pdfWidth: vp.width,
          pdfHeight: vp.height,
          thumbnail: thumb,
        });
      }
      destroyPdfDocument(pdfJsDoc);

      setFile(f);
      setFileBytes(bytes);
      setPages(pageData);
      setCurrentPageIdx(0);
    } catch (e) {
      console.error('PDF load failed:', e);
      setError('Failed to read the PDF. The file may be corrupted.');
    }
  }, []);

  function handleRemoveFile() {
    setFile(null);
    setFileBytes(null);
    setPages([]);
    setFields([]);
    setSelectedFieldId(null);
    setActiveTool(null);
    setError(null);
    setEncryptedError(false);
    setHasFormFields(false);
  }

  function handleStartOver() {
    if (result?.downloadUrl) URL.revokeObjectURL(result.downloadUrl);
    handleRemoveFile();
    setResult(null);
  }

  // Page-area click → place a new field of the active type
  function handlePageClick(e) {
    if (!activeTool || !pageWrapRef.current) return;
    const rect = pageWrapRef.current.getBoundingClientRect();
    const page = pages[currentPageIdx];
    // CSS y grows downward; field positions are measured up from the bottom.
    placeField(
      (e.clientX - rect.left) * (page.pdfWidth / rect.width),
      page.pdfHeight - (e.clientY - rect.top) * (page.pdfHeight / rect.height),
    );
  }

  // The keyboard route: put the field in the middle of the page, then move it
  // with the position fields.
  function handlePlaceInMiddle() {
    const page = pages[currentPageIdx];
    const label = FIELD_TYPES.find(t => t.id === activeTool).label;
    placedByKeyboard.current = true;
    placeField(page.pdfWidth / 2, page.pdfHeight / 2);
    announce(`${label} added in the middle of page ${currentPageIdx + 1}.`);
  }

  // Adds a field centred on a point, kept inside the page.
  function placeField(centreX, centreY) {
    const page = pages[currentPageIdx];
    const { defaultW: width, defaultH: height } = FIELD_TYPES.find(t => t.id === activeTool);
    const sameType = fields.filter(fd => fd.type === activeTool).length;
    const newField = {
      id: uid(),
      type: activeTool,
      pageIdx: currentPageIdx,
      x: Math.max(0, Math.min(page.pdfWidth - width, centreX - width / 2)),
      y: Math.max(0, Math.min(page.pdfHeight - height, centreY - height / 2)),
      width,
      height,
      name: defaultName(activeTool, sameType),
      defaultValue: '',
      // Kept as typed, one option per line, and split up when the PDF is made.
      optionsText: activeTool === 'dropdown' ? 'Option 1\nOption 2' : '',
      groupName: activeTool === 'radio' ? 'RadioGroup1' : null,
      multiline: false,
    };
    setFields(prev => [...prev, newField]);
    setSelectedFieldId(newField.id);
    setActiveTool(null);
  }

  // Position fields: distances from the top-left corner, in points.
  function moveField(field, key, n) {
    const page = pages[field.pageIdx];
    const top = page.pdfHeight - field.y - field.height;
    if (key === 'left') updateField(field.id, { x: Math.min(n, page.pdfWidth - field.width) });
    if (key === 'top') updateField(field.id, { y: Math.max(0, page.pdfHeight - n - field.height) });
    if (key === 'width') updateField(field.id, { width: Math.min(n, page.pdfWidth - field.x) });
    if (key === 'height') {
      const height = Math.min(n, page.pdfHeight - top);
      updateField(field.id, { height, y: page.pdfHeight - top - height });
    }
  }

  // Field interactions: drag to move, drag corner to resize
  function startDrag(e, field, mode) {
    e.stopPropagation();
    e.preventDefault();
    setSelectedFieldId(field.id);
    const wrap = pageWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const page = pages[currentPageIdx];
    const cssToPdfX = page.pdfWidth / rect.width;
    const cssToPdfY = page.pdfHeight / rect.height;

    dragStateRef.current = {
      mode,
      fieldId: field.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: field.x,
      origY: field.y,
      origW: field.width,
      origH: field.height,
      cssToPdfX,
      cssToPdfY,
      pageW: page.pdfWidth,
      pageH: page.pdfHeight,
    };
  }

  useEffect(() => {
    function onMove(e) {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dxPt = (e.clientX - ds.startX) * ds.cssToPdfX;
      const dyPt = (e.clientY - ds.startY) * ds.cssToPdfY;

      setFields(prev =>
        prev.map(fd => {
          if (fd.id !== ds.fieldId) return fd;
          if (ds.mode === 'move') {
            const newX = Math.max(0, Math.min(ds.pageW - fd.width, ds.origX + dxPt));
            const newY = Math.max(0, Math.min(ds.pageH - fd.height, ds.origY - dyPt));
            return { ...fd, x: newX, y: newY };
          }
          if (ds.mode === 'resize') {
            const newW = Math.max(MIN_FIELD_W, Math.min(ds.pageW - ds.origX, ds.origW + dxPt));
            const newH = Math.max(MIN_FIELD_H, Math.min(ds.origY + ds.origH, ds.origH + dyPt));
            const newY = ds.origY + ds.origH - newH;
            return { ...fd, width: newW, height: newH, y: newY };
          }
          return fd;
        })
      );
    }
    function onUp() {
      dragStateRef.current = null;
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  function updateField(id, patch) {
    setFields(prev => prev.map(f => (f.id === id ? { ...f, ...patch } : f)));
  }

  function deleteField(id) {
    setFields(prev => prev.filter(f => f.id !== id));
    if (selectedFieldId === id) setSelectedFieldId(null);
  }

  async function handleGenerate() {
    if (!fileBytes || fields.length === 0) return;
    setLoading(true);
    setError(null);

    try {
      const { pdfDoc, isEncrypted: enc } = await loadPdfLibDocument(fileBytes, { PDFDocument });
      if (enc) {
        setEncryptedError(true);
        return;
      }

      const form = pdfDoc.getForm();
      const helv = await pdfDoc.embedFont(StandardFonts.Helvetica);
      assertPrintable(helv, ...fields.flatMap(fd => [fd.defaultValue, fd.type === 'dropdown' ? fd.optionsText : '']));
      const docPages = pdfDoc.getPages();

      // Group radios by groupName so they form a single group
      const radioGroups = new Map();

      const usedNames = new Set();
      function uniqueName(base) {
        let name = base.replace(/[^a-zA-Z0-9_-]/g, '_');
        if (!name) name = 'field';
        let candidate = name;
        let n = 1;
        while (usedNames.has(candidate)) {
          candidate = `${name}_${n++}`;
        }
        usedNames.add(candidate);
        return candidate;
      }

      for (const fd of fields) {
        const page = docPages[fd.pageIdx];
        if (!page) continue;
        // Field positions are on the page as shown; turn them into the page's
        // own coordinates, which differ on rotated and cropped pages.
        const view = pageView(page);
        const unit = view.width / pages[fd.pageIdx].pdfWidth;
        const width = fd.width * unit;
        const height = fd.height * unit;
        const opts = {
          ...view.toPage(fd.x * unit, fd.y * unit),
          width,
          height,
          rotate: degrees(view.rotation),
          borderColor: rgb(0.4, 0.4, 0.4),
          borderWidth: 1,
        };

        if (fd.type === 'text') {
          const tf = form.createTextField(uniqueName(fd.name));
          if (fd.multiline) tf.enableMultiline();
          if (fd.defaultValue) tf.setText(fd.defaultValue);
          tf.addToPage(page, { ...opts, font: helv });
        } else if (fd.type === 'checkbox') {
          const cb = form.createCheckBox(uniqueName(fd.name));
          cb.addToPage(page, opts);
        } else if (fd.type === 'dropdown') {
          const dd = form.createDropdown(uniqueName(fd.name));
          const options = fd.optionsText.split('\n').map(s => s.trim()).filter(Boolean);
          dd.addOptions(options);
          if (options.includes(fd.defaultValue)) {
            dd.select(fd.defaultValue);
          }
          dd.addToPage(page, { ...opts, font: helv });
        } else if (fd.type === 'radio') {
          const groupKey = fd.groupName || 'RadioGroup';
          let entry = radioGroups.get(groupKey);
          if (!entry) {
            entry = {
              group: form.createRadioGroup(uniqueName(groupKey)),
              count: 0,
            };
            radioGroups.set(groupKey, entry);
          }
          entry.count += 1;
          const optionLabel = fd.defaultValue || `Option ${entry.count}`;
          entry.group.addOptionToPage(optionLabel, page, opts);
        } else if (fd.type === 'signature') {
          // Real /Sig AcroForm widget — Adobe Reader's Fill & Sign and digital
          // signature workflows recognize this. pdf-lib has no high-level
          // signature API, so we register the widget directly.
          const ctx = pdfDoc.context;
          const acroForm = form.acroForm;

          // Without an /AP appearance stream, Chrome/Firefox/macOS Preview render
          // nothing for the widget (they don't fall back to /BS + /MK like Adobe
          // does). We build a minimal Form XObject that paints a light panel with
          // a gray border so the box is visible in every viewer.
          const a = view.toPage(fd.x * unit, fd.y * unit);
          const b = view.toPage((fd.x + fd.width) * unit, (fd.y + fd.height) * unit);
          const rect = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
          const w = rect[2] - rect[0];
          const h = rect[3] - rect[1];
          const apOps =
            `q\n` +
            `0.95 0.95 0.95 rg\n` +
            `0 0 ${w} ${h} re\n` +
            `f\n` +
            `0.4 0.4 0.4 RG\n` +
            `1 w\n` +
            `0.5 0.5 ${w - 1} ${h - 1} re\n` +
            `S\n` +
            `Q`;
          const apStream = ctx.stream(apOps, {
            Type: 'XObject',
            Subtype: 'Form',
            BBox: [0, 0, w, h],
            Matrix: [1, 0, 0, 1, 0, 0],
            Resources: ctx.obj({ ProcSet: ['PDF'] }),
            FormType: 1,
          });
          const apRef = ctx.register(apStream);

          const widgetDict = ctx.obj({
            Type: 'Annot',
            Subtype: 'Widget',
            FT: 'Sig',
            T: PDFString.of(uniqueName(fd.name)),
            Rect: rect,
            F: 4,
            P: page.ref,
            BS: ctx.obj({ W: 1, S: 'S' }),
            MK: ctx.obj({ R: view.rotation, BC: [0.4, 0.4, 0.4], BG: [0.95, 0.95, 0.95] }),
            AP: ctx.obj({ N: apRef }),
          });
          const widgetRef = ctx.register(widgetDict);

          acroForm.addField(widgetRef);
          acroForm.dict.set(PDFName.of('SigFlags'), PDFNumber.of(3));
          page.node.addAnnot(widgetRef);
        }
      }

      const outBytes = await pdfDoc.save({ useObjectStreams: false });
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      setResult({
        filename: buildOutputFilename(file.name, 'fillable', 'pdf'),
        originalSize: file.size,
        resultSize: outBytes.byteLength,
        downloadUrl: url,
      });
    } catch (e) {
      if (!e?.userMessage) console.error('Form generation failed:', e);
      setError(e?.userMessage || 'Something went wrong while generating the fillable PDF. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (result) {
    return (
      <div className="tool-container">
        <InfoCard description={DESCRIPTION} />
        <ResultPanel {...result} onStartOver={handleStartOver} />
      </div>
    );
  }

  if (hasFormFields) {
    return (
      <div className="tool-container">
        <InfoCard description={DESCRIPTION} limitations={LIMITATIONS} />
        <ErrorCard
          title="This PDF already has form fields"
          message="Adding new fields on top of an existing form would corrupt the file in Adobe Acrobat. Please export the source as a flat PDF first (e.g. open it, then File → Print → Save as PDF) and try again."
        />
        <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Choose a different file">
          <X size={14} />
          Choose a different file
        </button>
      </div>
    );
  }

  const page = pages[currentPageIdx];
  const fieldsOnPage = fields.filter(f => f.pageIdx === currentPageIdx);
  const selectedField = fields.find(f => f.id === selectedFieldId);

  return (
    <div className="tool-container">
      <InfoCard description={DESCRIPTION} limitations={LIMITATIONS} />

      {encryptedError && <EncryptedPDFError onNavigate={navigateTo} />}
      {error && <ErrorCard title="Error" message={error} />}

      {!file && (
        <DropZone
          accept=".pdf"
          validationConfig={PDF_VALIDATION}
          onFilesSelected={handleFilesSelected}
          label="Drop a PDF here or click to browse"
          sublabel="A flat PDF without existing form fields"
        />
      )}

      {file && page && (
        <div
          ref={editorRef}
          role={fullscreen ? 'dialog' : undefined}
          aria-modal={fullscreen || undefined}
          aria-label={fullscreen ? 'Form editor, full screen' : undefined}
          className={`ff-editor ${isLandscape ? 'ff-editor--landscape' : 'ff-editor--portrait'} ${fullscreen ? 'ff-editor--fullscreen' : ''}`}
        >
          <div className="ff-page-column" ref={pageColumnRef}>
            <div className="ff-toolbar" role="group" aria-label="Field to add">
              <button
                className={`ff-tool-btn ${activeTool === null ? 'ff-tool-btn--active' : ''}`}
                onClick={() => setActiveTool(null)}
                type="button"
                aria-pressed={activeTool === null}
              >
                <MousePointer size={16} />
                Select
              </button>
              {FIELD_TYPES.map(t => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    className={`ff-tool-btn ${activeTool === t.id ? 'ff-tool-btn--active' : ''}`}
                    onClick={() => {
                      setActiveTool(t.id);
                      setSelectedFieldId(null);
                    }}
                    type="button"
                    aria-pressed={activeTool === t.id}
                  >
                    <Icon size={16} />
                    {t.label}
                  </button>
                );
              })}
              <div className="ff-toolbar-spacer" />
              <button
                className="ff-tool-btn"
                onClick={() => setFullscreen(f => !f)}
                type="button"
                aria-pressed={fullscreen}
                title={fullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
              >
                {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                Full screen
              </button>
              {!fullscreen && (
                <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Remove file">
                  <X size={14} />
                  Remove
                </button>
              )}
            </div>

            <div className="ff-page-meta">
              <button
                className="ff-page-nav"
                onClick={() => setCurrentPageIdx(i => Math.max(0, i - 1))}
                disabled={currentPageIdx === 0}
                aria-label="Previous page"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="ff-page-meta-text" role="status">
                Page {currentPageIdx + 1} of {pages.length}
                {fieldsOnPage.length > 0 && ` — ${fieldsOnPage.length} field${fieldsOnPage.length === 1 ? '' : 's'}`}
              </span>
              <button
                className="ff-page-nav"
                onClick={() => setCurrentPageIdx(i => Math.min(pages.length - 1, i + 1))}
                disabled={currentPageIdx >= pages.length - 1}
                aria-label="Next page"
              >
                <ChevronRight size={16} />
              </button>
              <div className="ff-toolbar-spacer" />
              <label className="ff-zoom-label">
                <input
                  type="checkbox"
                  checked={autoFit}
                  onChange={e => setAutoFit(e.target.checked)}
                />
                Fit
              </label>
              <label className="ff-zoom-label">
                Zoom
                <input
                  type="range"
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  value={previewScale}
                  aria-valuetext={`${Math.round(previewScale * 100)}%`}
                  onChange={e => {
                    setAutoFit(false);
                    setPreviewScale(Number(e.target.value));
                  }}
                />
                {Math.round(previewScale * 100)}%
              </label>
            </div>

            {activeTool && (
              <div className="ff-hint">
                <p>
                  Click the page where the {FIELD_TYPES.find(t => t.id === activeTool).label.toLowerCase()} should
                  go, or put it in the middle and set its position afterwards. Press Esc to cancel.
                </p>
                <button type="button" className="tool-small-btn" onClick={handlePlaceInMiddle}>
                  Put it in the middle of the page
                </button>
              </div>
            )}

            <div className="ff-page-shell" tabIndex={0} role="region" aria-label={`Page ${currentPageIdx + 1} preview`}>
              <div
                ref={pageWrapRef}
                className={`ff-page-wrap ${activeTool ? 'ff-page-wrap--placing' : ''}`}
                onClick={handlePageClick}
                style={{
                  width: page.pdfWidth * previewScale,
                  height: page.pdfHeight * previewScale,
                }}
              >
                <img
                  src={page.thumbnail}
                  alt={`Page ${currentPageIdx + 1} of the PDF`}
                  className="ff-page-img"
                  draggable={false}
                />
                {fieldsOnPage.map(fd => {
                  const cssX = (fd.x / page.pdfWidth) * (page.pdfWidth * previewScale);
                  const cssY = ((page.pdfHeight - fd.y - fd.height) / page.pdfHeight) * (page.pdfHeight * previewScale);
                  const cssW = (fd.width / page.pdfWidth) * (page.pdfWidth * previewScale);
                  const cssH = (fd.height / page.pdfHeight) * (page.pdfHeight * previewScale);
                  const isSelected = selectedFieldId === fd.id;
                  return (
                    <div
                      key={fd.id}
                      className={`ff-field ff-field--${fd.type} ${isSelected ? 'ff-field--selected' : ''}`}
                      style={{ left: cssX, top: cssY, width: cssW, height: cssH }}
                      onPointerDown={(e) => startDrag(e, fd, 'move')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFieldId(fd.id);
                        setActiveTool(null);
                      }}
                    >
                      <span className="ff-field-label">{fd.name}</span>
                      {isSelected && (
                        <>
                          <button
                            className="ff-field-delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteField(fd.id);
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            aria-label={`Delete ${fd.name}`}
                            type="button"
                          >
                            <Trash2 size={12} />
                          </button>
                          <div
                            className="ff-field-resize"
                            onPointerDown={(e) => startDrag(e, fd, 'resize')}
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {!fullscreen && (
              <ActionButton
                label={`Generate Fillable PDF (${fields.length} field${fields.length === 1 ? '' : 's'})`}
                onClick={handleGenerate}
                disabled={fields.length === 0}
                loading={loading}
              />
            )}
          </div>

          <div className="ff-side-rail">
            <div className="ff-side-rail-inner">
              {selectedField ? (
                <div className="ff-props">
                  <div className="ff-props-header">
                    <h2 className="ff-props-title">Field properties</h2>
                    <button
                      className="ff-props-delete"
                      onClick={() => {
                        announce(`${selectedField.name} deleted.`);
                        deleteField(selectedField.id);
                        fieldListRef.current?.focus();
                      }}
                      type="button"
                    >
                      <Trash2 size={14} />
                      Delete
                    </button>
                  </div>
                  <div className="ff-props-grid">
                    <label className="ff-prop">
                      <span>Field name</span>
                      <input
                        ref={nameFieldRef}
                        type="text"
                        value={selectedField.name}
                        onChange={e => updateField(selectedField.id, { name: e.target.value })}
                      />
                    </label>
                    {(selectedField.type === 'text' || selectedField.type === 'dropdown') && (
                      <label className="ff-prop">
                        <span>Default value</span>
                        <input
                          type="text"
                          value={selectedField.defaultValue}
                          onChange={e => updateField(selectedField.id, { defaultValue: e.target.value })}
                        />
                      </label>
                    )}
                    {selectedField.type === 'text' && (
                      <label className="ff-prop ff-prop--checkbox">
                        <input
                          type="checkbox"
                          checked={selectedField.multiline}
                          onChange={e => updateField(selectedField.id, { multiline: e.target.checked })}
                        />
                        <span>Multi-line</span>
                      </label>
                    )}
                    {selectedField.type === 'radio' && (
                      <>
                        <label className="ff-prop">
                          <span>Group name (radios sharing this name belong to one group)</span>
                          <input
                            type="text"
                            value={selectedField.groupName}
                            onChange={e => updateField(selectedField.id, { groupName: e.target.value })}
                          />
                        </label>
                        <label className="ff-prop">
                          <span>Option value</span>
                          <input
                            type="text"
                            value={selectedField.defaultValue}
                            onChange={e => updateField(selectedField.id, { defaultValue: e.target.value })}
                            placeholder="e.g. Yes"
                          />
                        </label>
                      </>
                    )}
                    {selectedField.type === 'dropdown' && (
                      <label className="ff-prop ff-prop--full">
                        <span>Options (one per line)</span>
                        <textarea
                          rows={4}
                          value={selectedField.optionsText}
                          onChange={e => updateField(selectedField.id, { optionsText: e.target.value })}
                        />
                      </label>
                    )}
                  </div>
                  <PositionFields
                    key={selectedField.id}
                    legend="Position and size (72 points = 1 inch)"
                    fields={(() => {
                      const p = pages[selectedField.pageIdx];
                      const round = (n) => Math.round(n * 10) / 10;
                      return [
                        { key: 'left', label: 'From left', unit: 'pt', value: round(selectedField.x), min: 0, max: Math.floor(p.pdfWidth) },
                        { key: 'top', label: 'From top', unit: 'pt', value: round(p.pdfHeight - selectedField.y - selectedField.height), min: 0, max: Math.floor(p.pdfHeight) },
                        { key: 'width', label: 'Width', unit: 'pt', value: round(selectedField.width), min: MIN_FIELD_W, max: Math.floor(p.pdfWidth) },
                        { key: 'height', label: 'Height', unit: 'pt', value: round(selectedField.height), min: MIN_FIELD_H, max: Math.floor(p.pdfHeight) },
                      ];
                    })()}
                    onChange={(key, n) => moveField(selectedField, key, n)}
                  />
                </div>
              ) : (
                <div className="ff-rail-empty">
                  <h2 className="ff-rail-empty-title">No field selected</h2>
                  <p className="ff-rail-empty-body">
                    Choose a field type above the page to add one, or choose a field you have already
                    added to edit it here.
                  </p>
                </div>
              )}

              {fields.length > 0 && (
                <div className="ff-field-list" ref={fieldListRef} tabIndex={-1}>
                  <h2 className="ff-props-title">Fields added ({fields.length})</h2>
                  <ul>
                    {fields.map(fd => (
                      <li key={fd.id}>
                        <button
                          type="button"
                          className="ff-field-list-btn"
                          aria-pressed={fd.id === selectedFieldId}
                          onClick={() => {
                            setCurrentPageIdx(fd.pageIdx);
                            setSelectedFieldId(fd.id);
                            setActiveTool(null);
                          }}
                        >
                          {fd.name || 'Unnamed field'}
                          <span className="ff-field-list-meta">
                            {FIELD_TYPES.find(t => t.id === fd.type).label}, page {fd.pageIdx + 1}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {fullscreen && (
                <div className="ff-rail-actions">
                  <ActionButton
                    label={`Generate (${fields.length})`}
                    onClick={handleGenerate}
                    disabled={fields.length === 0}
                    loading={loading}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
