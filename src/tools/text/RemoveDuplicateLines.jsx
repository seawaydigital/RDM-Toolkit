import { useState, useCallback } from 'react';
import CopyButton from '../../components/ui/CopyButton';
import InfoCard from '../../components/ui/InfoCard';
import { announce } from '../../utils/announce';

export default function RemoveDuplicateLines({ tool }) {
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [trimWhitespace, setTrimWhitespace] = useState(true);
  const [duplicateCount, setDuplicateCount] = useState(null);

  const handleRemoveDuplicates = useCallback(() => {
    const lines = inputText.split('\n');
    const seen = new Set();
    const result = [];
    let removed = 0;

    for (const line of lines) {
      let key = line;
      if (trimWhitespace) key = key.trim();
      if (!caseSensitive) key = key.toLowerCase();

      if (seen.has(key)) {
        removed++;
      } else {
        seen.add(key);
        result.push(line);
      }
    }

    setOutputText(result.join('\n'));
    setDuplicateCount(removed);
    announce(removed === 0 ? 'No duplicate lines found.' : `Removed ${removed} duplicate line${removed !== 1 ? 's' : ''}.`);
  }, [inputText, caseSensitive, trimWhitespace]);


  return (
    <div>
      <InfoCard description="Remove duplicate lines from text input. Preserves the first occurrence of each unique line. All processing happens in your browser — nothing is transmitted." />

      <label className="text-tool-label" htmlFor="dl-text">Your text</label>
      <textarea
        id="dl-text"
        className="text-tool-textarea"
        value={inputText}
        onChange={e => { setInputText(e.target.value); setDuplicateCount(null); setOutputText(''); }}
        placeholder="Paste your text with duplicate lines here..."
        rows={10}
        spellCheck={false}
      />

      <div className="text-tool-options">
        <label className="text-tool-toggle">
          <input
            type="checkbox"
            checked={caseSensitive}
            onChange={e => setCaseSensitive(e.target.checked)}
          />
          <span>Case sensitive</span>
        </label>
        <label className="text-tool-toggle">
          <input
            type="checkbox"
            checked={trimWhitespace}
            onChange={e => setTrimWhitespace(e.target.checked)}
          />
          <span>Trim whitespace</span>
        </label>
      </div>

      <button
        className="action-button"
        onClick={handleRemoveDuplicates}
        disabled={!inputText.trim()}
      >
        Remove Duplicates
      </button>

      {duplicateCount !== null && (
        <div className="text-tool-summary">
          {duplicateCount === 0
            ? 'No duplicate lines found.'
            : `Removed ${duplicateCount} duplicate line${duplicateCount !== 1 ? 's' : ''}.`}
        </div>
      )}

      {outputText && (
        <div className="find-replace-output">
          <div className="find-replace-output-header">
            <label className="find-replace-output-title" htmlFor="dl-output">Result</label>
            <CopyButton text={outputText} />
          </div>
          <textarea
            id="dl-output"
            className="text-tool-textarea"
            value={outputText}
            readOnly
            rows={10}
          />
        </div>
      )}
    </div>
  );
}
