import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload } from 'lucide-react';
import { validateFile } from '../../utils/fileValidation';
import { getDroppedFiles, DROPPED_FILES_EVENT } from '../../utils/droppedFile';
import { announce } from '../../utils/announce';
import { useKeepFocus } from '../../hooks/useKeepFocus';

/**
 * Format the accept string into a human-readable label.
 * e.g. ".pdf" -> "PDF"  |  ".pdf,.png" -> "PDF, PNG"
 */
function formatAcceptLabel(accept) {
  if (!accept) return null;
  return accept
    .split(',')
    .map(s => s.trim().replace(/^\./, '').toUpperCase())
    .join(', ');
}

export default function DropZone({
  accept,
  validationConfig,
  multiple = false,
  onFilesSelected,
  label,
  sublabel,
  sample,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState(null);
  const [warning, setWarning] = useState(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const inputRef = useRef(null);
  const wrapperRef = useRef(null);
  useKeepFocus(wrapperRef);

  const processFiles = useCallback((fileList) => {
    setError(null);
    setWarning(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    if (validationConfig) {
      const errors = [];
      const warnings = [];
      const valid = [];
      for (const file of files) {
        const result = validateFile(file, validationConfig);
        if (!result.valid) {
          errors.push(result.error);
        } else {
          if (result.warning) warnings.push(result.warning);
          valid.push(file);
        }
      }
      if (errors.length > 0) {
        setError(errors[0]);
        return;
      }
      if (warnings.length > 0) {
        setWarning(warnings[0]);
      }
      if (valid.length > 0) deliver(multiple ? valid : [valid[0]]);
    } else {
      deliver(multiple ? files : [files[0]]);
    }

    function deliver(chosen) {
      announce(chosen.length === 1 ? `${chosen[0].name} selected.` : `${chosen.length} files selected.`);
      onFilesSelected(chosen);
    }
  }, [validationConfig, multiple, onFilesSelected]);

  // Pick up any file that was globally dropped onto the app — on mount (the
  // drop routed here from another tool) and on DROPPED_FILES_EVENT (the drop
  // landed on this tool while it was already open, so nothing remounted).
  useEffect(() => {
    function consumeDroppedFiles() {
      const dropped = getDroppedFiles();
      if (dropped && dropped.length > 0) {
        processFiles(dropped);
      }
    }
    consumeDroppedFiles();
    window.addEventListener(DROPPED_FILES_EVENT, consumeDroppedFiles);
    return () => window.removeEventListener(DROPPED_FILES_EVENT, consumeDroppedFiles);
  }, [processFiles]);

  function handleDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }

  function handleDragLeave(e) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    processFiles(e.dataTransfer.files);
  }

  function handleClick() {
    inputRef.current?.click();
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputRef.current?.click();
    }
  }

  function handleInputChange(e) {
    processFiles(e.target.files);
    e.target.value = '';
  }

  // Optional "Try a sample" — `sample` is { label, create: () => Promise<File> }
  // from src/utils/sampleFiles.js. The generated file goes through the same
  // validation as a real one.
  async function handleSample() {
    setError(null);
    setLoadingSample(true);
    try {
      const file = await sample.create();
      processFiles([file]);
    } catch {
      setError('Could not create the sample file. Please try again, or use one of your own.');
    } finally {
      setLoadingSample(false);
    }
  }

  const formattedTypes = formatAcceptLabel(accept);

  // Derive max size in MB from validationConfig if available
  const maxSizeMB = (() => {
    if (!validationConfig) return null;
    if (validationConfig.maxSizeMB != null) return validationConfig.maxSizeMB;
    if (validationConfig.maxSize != null) return Math.round(validationConfig.maxSize / (1024 * 1024));
    return null;
  })();

  // "or click to browse" has its own line below, so it is cut from the label.
  const visibleLabel = (label ?? 'Drop your file here').replace(/\s+or click to browse$/, '');

  return (
    <div className="dropzone-wrapper" ref={wrapperRef}>
      <div
        className={`dropzone ${isDragOver ? 'dropzone--active' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role="button"
        tabIndex={0}
      >
        <Upload size={36} className="dropzone-icon" />

        <p className="dropzone-label dropzone-label--desktop">{visibleLabel}</p>
        <p className="dropzone-label dropzone-label--mobile">Tap to choose {multiple ? 'files' : 'a file'}</p>

        {formattedTypes && (
          <p className="dropzone-sublabel">Supports {formattedTypes} files</p>
        )}

        {sublabel && <p className="dropzone-sublabel">{sublabel}</p>}

        {maxSizeMB != null && (
          <p className="dropzone-sublabel">Max size: {maxSizeMB} MB</p>
        )}

        <p className="dropzone-browse-link">or click to browse</p>

        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={handleInputChange}
          className="dropzone-input"
          tabIndex={-1}
        />
      </div>
      {sample && (
        <p className="dropzone-sample">
          No file handy?{' '}
          <button
            type="button"
            className="dropzone-sample-btn"
            onClick={handleSample}
            disabled={loadingSample}
          >
            {loadingSample ? 'Creating sample…' : sample.label}
          </button>
        </p>
      )}
      {error && <p className="dropzone-error" role="alert">{error}</p>}
      {warning && <p className="dropzone-warning" role="status">{warning}</p>}
    </div>
  );
}
