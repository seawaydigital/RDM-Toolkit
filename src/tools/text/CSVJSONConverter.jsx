import { useState, useCallback } from 'react';
import { Download } from 'lucide-react';
import CopyButton from '../../components/ui/CopyButton';
import InfoCard from '../../components/ui/InfoCard';
import ErrorCard from '../../components/ui/ErrorCard';
import { buildOutputFilename } from '../../utils/filename';
import { csvToObjects, inexactJsonNumbers, jsonToCsv } from '../../utils/csvParse';
import { readTextFile } from '../../utils/csvEncoding';
import { announce } from '../../utils/announce';
import { useDroppedTextFile } from '../../hooks/useDroppedTextFile';

export default function CSVJSONConverter({ tool }) {
  const [mode, setMode] = useState('csv-to-json');
  const [inputText, setInputText] = useState('');
  const [fileName, setFileName] = useState('');
  const [outputText, setOutputText] = useState('');
  const [error, setError] = useState(null);

  const handleFileUpload = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setOutputText('');
    setError(null);
    readTextFile(file)
      .then(setInputText)
      .catch(() => setError('This file could not be read. Please try again.'));
    e.target.value = '';
  }, []);

  useDroppedTextFile((text, file) => {
    setOutputText('');
    setError(text === null ? `${file.name} could not be read. Please try again.` : null);
    if (text === null) return;
    setMode(/\.json$/i.test(file.name) ? 'json-to-csv' : 'csv-to-json');
    setFileName(file.name);
    setInputText(text);
    announce(`${file.name} loaded.`);
  });

  const handleConvert = useCallback(() => {
    setError(null);
    try {
      if (mode === 'csv-to-json') {
        const data = csvToObjects(inputText);
        setOutputText(JSON.stringify(data, null, 2));
        announce(`Converted ${data.length} row${data.length !== 1 ? 's' : ''}. The JSON is below.`);
      } else {
        const inexact = inexactJsonNumbers(inputText);
        if (inexact.length > 0) {
          throw new Error(`The number ${inexact[0]} is too long for a browser to hold exactly, so converting it would change its digits. Put it in quotation marks to keep it as text.`);
        }
        setOutputText(jsonToCsv(inputText));
        announce('Converted. The CSV is below.');
      }
    } catch (e) {
      setError(e instanceof SyntaxError ? `That is not valid JSON: ${e.message}` : e.message);
      setOutputText('');
    }
  }, [mode, inputText]);

  const handleDownload = useCallback(() => {
    if (!outputText) return;
    const ext = mode === 'csv-to-json' ? 'json' : 'csv';
    const mimeType = mode === 'csv-to-json' ? 'application/json' : 'text/csv';
    const name = fileName
      ? buildOutputFilename(fileName, 'converted', ext)
      : `converted.${ext}`;
    const blob = new Blob([outputText], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [outputText, mode, fileName]);

  return (
    <div>
      <InfoCard description="Convert between CSV and JSON formats. Handles quoted fields and special characters. All processing happens in your browser — nothing is transmitted." />

      {error && <ErrorCard message={error} />}

      <div className="split-tabs" role="group" aria-label="Conversion" style={{ marginBottom: 'var(--space-lg)' }}>
        <button
          className={`split-tab ${mode === 'csv-to-json' ? 'split-tab--active' : ''}`}
          aria-pressed={mode === 'csv-to-json'}
          onClick={() => { setMode('csv-to-json'); setOutputText(''); setError(null); }}
        >
          CSV → JSON
        </button>
        <button
          className={`split-tab ${mode === 'json-to-csv' ? 'split-tab--active' : ''}`}
          aria-pressed={mode === 'json-to-csv'}
          onClick={() => { setMode('json-to-csv'); setOutputText(''); setError(null); }}
        >
          JSON → CSV
        </button>
      </div>

      <div className="csv-diff-upload" style={{ marginBottom: 'var(--space-md)' }}>
        <label className="text-tool-file-btn">
          Open {mode === 'csv-to-json' ? 'CSV' : 'JSON'}
          <input
            type="file"
            accept={mode === 'csv-to-json' ? '.csv,.tsv,.txt' : '.json'}
            onChange={handleFileUpload}
            className="visually-hidden"
          />
        </label>
        {fileName && <span className="csv-diff-filename">{fileName}</span>}
        <span className="csv-diff-or">or paste below</span>
      </div>

      <label className="text-tool-label" htmlFor="cj-text">{mode === 'csv-to-json' ? 'CSV data' : 'JSON data'}</label>
      <textarea
        id="cj-text"
        className="text-tool-textarea text-tool-textarea--mono"
        value={inputText}
        onChange={e => { setInputText(e.target.value); setOutputText(''); setError(null); }}
        placeholder={mode === 'csv-to-json'
          ? 'Paste CSV data here (first row as headers)...'
          : 'Paste JSON array here (e.g. [{"name": "Alice"}, ...])...'
        }
        rows={10}
        spellCheck={false}
      />

      <button
        className="action-button"
        onClick={handleConvert}
        disabled={!inputText.trim()}
      >
        Convert
      </button>

      {outputText && (
        <div className="find-replace-output">
          <div className="find-replace-output-header">
            <label className="find-replace-output-title" htmlFor="cj-output">
              {mode === 'csv-to-json' ? 'JSON Output' : 'CSV Output'}
            </label>
            <div style={{ display: 'flex', gap: 'var(--space-sm)' }}>
              <CopyButton text={outputText} />
              <button className="text-tool-copy-btn" onClick={handleDownload}>
                <Download size={14} />
                Download
              </button>
            </div>
          </div>
          <textarea
            id="cj-output"
            className="text-tool-textarea text-tool-textarea--mono"
            value={outputText}
            readOnly
            rows={12}
          />
        </div>
      )}
    </div>
  );
}
