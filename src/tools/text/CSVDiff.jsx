import { useState, useCallback } from 'react';
import InfoCard from '../../components/ui/InfoCard';
import ErrorCard from '../../components/ui/ErrorCard';
import { parseDelimited } from '../../utils/csvParse';
import { readTextFile } from '../../utils/csvEncoding';
import { announce } from '../../utils/announce';

function normalizeRows(rows) {
  const maxCols = Math.max(...rows.map(r => r.length), 0);
  return rows.map(r => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push('');
    return padded;
  });
}

// Written out as well as coloured, so the result does not depend on telling
// green from red (WCAG 1.4.1).
const ROW_STATUS = { added: 'Added', removed: 'Removed', changed: 'Changed', equal: 'Same' };

export default function CSVDiff({ tool }) {
  const [textA, setTextA] = useState('');
  const [textB, setTextB] = useState('');
  const [fileNameA, setFileNameA] = useState('');
  const [fileNameB, setFileNameB] = useState('');
  const [diffResult, setDiffResult] = useState(null);
  const [error, setError] = useState(null);

  const handleFileA = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileNameA(file.name);
    setDiffResult(null);
    readTextFile(file)
      .then(setTextA)
      .catch(() => setError('This file could not be read. Please try again.'));
    e.target.value = '';
  }, []);

  const handleFileB = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileNameB(file.name);
    setDiffResult(null);
    readTextFile(file)
      .then(setTextB)
      .catch(() => setError('This file could not be read. Please try again.'));
    e.target.value = '';
  }, []);

  const handleCompare = useCallback(() => {
    setError(null);
    try {
      const rowsA = normalizeRows(parseDelimited(textA));
      const rowsB = normalizeRows(parseDelimited(textB));

      if (rowsA.length === 0 && rowsB.length === 0) {
        setError('Both inputs are empty.');
        return;
      }

      const maxRows = Math.max(rowsA.length, rowsB.length);
      const maxCols = Math.max(
        rowsA.length > 0 ? rowsA[0].length : 0,
        rowsB.length > 0 ? rowsB[0].length : 0
      );
      const diffRows = [];
      let addedRows = 0;
      let removedRows = 0;
      let changedRows = 0;
      let unchangedRows = 0;

      for (let i = 0; i < maxRows; i++) {
        const a = i < rowsA.length ? rowsA[i] : null;
        const b = i < rowsB.length ? rowsB[i] : null;

        if (!a) {
          addedRows++;
          const cells = b.map(cell => ({ value: cell, status: 'added' }));
          diffRows.push({ status: 'added', cells });
        } else if (!b) {
          removedRows++;
          const cells = a.map(cell => ({ value: cell, status: 'removed' }));
          diffRows.push({ status: 'removed', cells });
        } else {
          const cells = [];
          let rowChanged = false;
          for (let j = 0; j < maxCols; j++) {
            const va = j < a.length ? a[j] : '';
            const vb = j < b.length ? b[j] : '';
            if (va !== vb) {
              rowChanged = true;
              cells.push({ valueA: va, valueB: vb, status: 'changed' });
            } else {
              cells.push({ value: va, status: 'equal' });
            }
          }
          if (rowChanged) {
            changedRows++;
            diffRows.push({ status: 'changed', cells });
          } else {
            unchangedRows++;
            diffRows.push({ status: 'equal', cells });
          }
        }
      }

      announce(`Comparison done: ${addedRows} added, ${removedRows} removed, ${changedRows} changed, ${unchangedRows} unchanged.`);
      setDiffResult({ rows: diffRows, addedRows, removedRows, changedRows, unchangedRows, maxCols });
    } catch (e) {
      setError(e?.message || 'The CSV data could not be compared. Please check the format.');
    }
  }, [textA, textB]);

  return (
    <div>
      <InfoCard description="Cell-level comparison of two CSV files. Added rows appear in green, removed rows in red, and changed cells in yellow. Essential for dataset version control and research reproducibility auditing. All processing is local." />

      {error && <ErrorCard message={error} />}

      <div className="text-diff-inputs">
        <div className="text-diff-input-col">
          <label className="text-diff-label" htmlFor="cd-original">
            Original CSV
            {fileNameA && <span className="csv-diff-filename"> ({fileNameA})</span>}
          </label>
          <div className="csv-diff-upload">
            <label className="text-tool-file-btn">
              Upload <span className="visually-hidden">original </span>CSV
              <input type="file" accept=".csv,.tsv,.txt" onChange={handleFileA} className="visually-hidden" />
            </label>
            <span className="csv-diff-or">or paste below</span>
          </div>
          <textarea
            id="cd-original"
            className="text-tool-textarea"
            value={textA}
            onChange={e => { setTextA(e.target.value); setDiffResult(null); }}
            placeholder="Paste CSV data here..."
            rows={8}
            spellCheck={false}
          />
        </div>
        <div className="text-diff-input-col">
          <label className="text-diff-label" htmlFor="cd-modified">
            Modified CSV
            {fileNameB && <span className="csv-diff-filename"> ({fileNameB})</span>}
          </label>
          <div className="csv-diff-upload">
            <label className="text-tool-file-btn">
              Upload <span className="visually-hidden">modified </span>CSV
              <input type="file" accept=".csv,.tsv,.txt" onChange={handleFileB} className="visually-hidden" />
            </label>
            <span className="csv-diff-or">or paste below</span>
          </div>
          <textarea
            id="cd-modified"
            className="text-tool-textarea"
            value={textB}
            onChange={e => { setTextB(e.target.value); setDiffResult(null); }}
            placeholder="Paste CSV data here..."
            rows={8}
            spellCheck={false}
          />
        </div>
      </div>

      <button
        className="action-button"
        onClick={handleCompare}
        disabled={!textA.trim() || !textB.trim()}
      >
        Compare CSV
      </button>

      {diffResult && (
        <div className="csv-diff-result">
          <div className="text-diff-summary">
            <span className="text-diff-stat text-diff-stat--added">+{diffResult.addedRows} added</span>
            <span className="text-diff-stat text-diff-stat--removed">-{diffResult.removedRows} removed</span>
            <span className="text-diff-stat text-diff-stat--changed">{diffResult.changedRows} changed</span>
            <span className="text-diff-stat text-diff-stat--unchanged">{diffResult.unchangedRows} unchanged</span>
          </div>
          <div className="csv-diff-table-wrapper" tabIndex={0} role="region" aria-label="Differences table">
            <table className="csv-diff-table">
              <thead>
                <tr>
                  <th scope="col" className="csv-diff-row-num"><span aria-hidden="true">#</span><span className="visually-hidden">Row</span></th>
                  <th scope="col">Result</th>
                  {Array.from({ length: diffResult.maxCols }, (_, i) => (
                    <th scope="col" key={i}>Col {i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {diffResult.rows.map((row, ri) => (
                  <tr key={ri} className={`csv-diff-row csv-diff-row--${row.status}`}>
                    <td className="csv-diff-row-num">{ri + 1}</td>
                    <td className="csv-diff-status">{ROW_STATUS[row.status]}</td>
                    {row.cells.map((cell, ci) => (
                      <td key={ci} className={`csv-diff-cell csv-diff-cell--${cell.status}`}>
                        {cell.status === 'changed' ? (
                          <div className="csv-diff-cell-change">
                            <span className="visually-hidden">Was </span>
                            <span className="csv-diff-cell-old">{cell.valueA || '\u00A0'}</span>
                            <span className="visually-hidden">, now </span>
                            <span className="csv-diff-cell-new">{cell.valueB || '\u00A0'}</span>
                          </div>
                        ) : (
                          cell.value || '\u00A0'
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
