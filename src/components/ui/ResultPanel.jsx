import { useEffect, useRef } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { formatFileSize } from '../../utils/fileValidation';
import { announce } from '../../utils/announce';
import { useKeepFocus } from '../../hooks/useKeepFocus';

export default function ResultPanel({
  filename,
  originalSize,
  resultSize,
  downloadUrl,
  onStartOver,
  preview,
}) {
  const percentChange = originalSize && resultSize
    ? Math.round(((resultSize - originalSize) / originalSize) * 100)
    : null;

  const panelRef = useRef(null);
  useKeepFocus(panelRef);

  useEffect(() => {
    const size = resultSize != null ? `, ${formatFileSize(resultSize)}` : '';
    announce(`Done. ${filename}${size}, is ready to download.`);
  }, [filename, resultSize, downloadUrl]);

  function handleDownload() {
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="result-panel" role="group" aria-label="Result" ref={panelRef}>
      {preview && <div className="result-panel-preview">{preview}</div>}

      <div className="result-panel-info">
        <p className="result-panel-filename">{filename}</p>
        {originalSize != null && resultSize != null && (
          <p className="result-panel-sizes">
            {formatFileSize(originalSize)}{' '}
            <span aria-hidden="true">{'\u2192'}</span>
            <span className="visually-hidden">changed to</span>{' '}
            {formatFileSize(resultSize)}
            {percentChange !== null && (
              <span className={`result-panel-change ${percentChange <= 0 ? 'result-panel-change--good' : 'result-panel-change--bad'}`}>
                {percentChange <= 0 ? '' : '+'}{percentChange}%
              </span>
            )}
          </p>
        )}
      </div>

      <div className="result-panel-actions">
        <button type="button" className="result-panel-download" onClick={handleDownload}>
          <Download size={18} aria-hidden="true" />
          Download<span className="visually-hidden"> {filename}</span>
        </button>
        <button type="button" className="result-panel-startover" onClick={onStartOver}>
          <RotateCcw size={16} aria-hidden="true" />
          Start Over
        </button>
      </div>
    </div>
  );
}
