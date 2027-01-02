import { useState, useMemo, useCallback } from 'react';
import CopyButton from '../../components/ui/CopyButton';
import InfoCard from '../../components/ui/InfoCard';
import ErrorCard from '../../components/ui/ErrorCard';
import { announce } from '../../utils/announce';

function buildPattern({ findValue, useRegex, wholeWord, caseSensitive }) {
  const flags = caseSensitive ? 'g' : 'gi';
  if (useRegex) return new RegExp(wholeWord ? `\\b(?:${findValue})\\b` : findValue, flags);
  const literal = findValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // \b only knows unaccented letters, so it would find "caf" inside "café".
  return new RegExp(
    wholeWord ? `(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])` : literal,
    `${flags}u`,
  );
}

export default function FindReplace({ tool }) {
  const [inputText, setInputText] = useState('');
  const [findValue, setFindValue] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  // null until a replacement has run: an empty string is a real result, when
  // every character matched and the replacement is blank.
  const [outputText, setOutputText] = useState(null);

  const { matchCount, computedRegexError } = useMemo(() => {
    if (!findValue || !inputText) return { matchCount: 0, computedRegexError: null };
    try {
      const matches = inputText.match(buildPattern({ findValue, useRegex, wholeWord, caseSensitive }));
      return { matchCount: matches ? matches.length : 0, computedRegexError: null };
    } catch (e) {
      return { matchCount: 0, computedRegexError: `That regular expression is not valid: ${e.message}` };
    }
  }, [inputText, findValue, caseSensitive, useRegex, wholeWord]);

  const handleReplaceAll = useCallback(() => {
    if (!findValue || !inputText) return;
    try {
      const pattern = buildPattern({ findValue, useRegex, wholeWord, caseSensitive });
      // "$&", "$1" and "$$" mean something in a regular-expression replacement.
      // In a plain one they are ordinary characters, so the text goes in as typed.
      setOutputText(inputText.replace(pattern, useRegex ? replaceValue : () => replaceValue));
      announce(`Replaced ${matchCount} match${matchCount !== 1 ? 'es' : ''}. The result is below.`);
    } catch {
      // Error already shown via matchCount memo
    }
  }, [inputText, findValue, replaceValue, caseSensitive, useRegex, wholeWord, matchCount]);

  return (
    <div>
      <InfoCard description="Find and replace text with support for case-sensitive matching, whole-word matching, and regular expressions. All processing happens in your browser — your text is never sent anywhere." />

      {computedRegexError && <ErrorCard message={computedRegexError} />}

      <label className="text-tool-label" htmlFor="fr-text">Your text</label>
      <textarea
        id="fr-text"
        className="text-tool-textarea"
        value={inputText}
        onChange={e => { setInputText(e.target.value); setOutputText(null); }}
        placeholder="Paste or type your text here..."
        rows={10}
        spellCheck={false}
      />

      <div className="find-replace-controls">
        <div className="find-replace-fields">
          <div className="find-replace-field">
            <label className="find-replace-label" htmlFor="fr-find">Find</label>
            <input
              id="fr-find"
              type="text"
              className="find-replace-input"
              value={findValue}
              onChange={e => { setFindValue(e.target.value); setOutputText(null); }}
              placeholder="Search text or pattern..."
            />
          </div>
          <div className="find-replace-field">
            <label className="find-replace-label" htmlFor="fr-replace">Replace with</label>
            <input
              id="fr-replace"
              type="text"
              className="find-replace-input"
              value={replaceValue}
              onChange={e => { setReplaceValue(e.target.value); setOutputText(null); }}
              placeholder="Replacement text..."
            />
          </div>
        </div>

        <div className="find-replace-options">
          <label className="text-tool-toggle">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={e => { setCaseSensitive(e.target.checked); setOutputText(null); }}
            />
            <span>Case sensitive</span>
          </label>
          <label className="text-tool-toggle">
            <input
              type="checkbox"
              checked={useRegex}
              onChange={e => { setUseRegex(e.target.checked); setOutputText(null); }}
            />
            <span>Regular expression</span>
          </label>
          <label className="text-tool-toggle">
            <input
              type="checkbox"
              checked={wholeWord}
              onChange={e => { setWholeWord(e.target.checked); setOutputText(null); }}
            />
            <span>Whole word</span>
          </label>
        </div>

        <div className="find-replace-actions">
          <span className="find-replace-match-count" role="status">
            {findValue ? `${matchCount} match${matchCount !== 1 ? 'es' : ''}` : ''}
          </span>
          <button
            className="action-button"
            style={{ width: 'auto', margin: 0 }}
            onClick={handleReplaceAll}
            disabled={!findValue || !inputText || matchCount === 0}
          >
            Replace All
          </button>
        </div>
      </div>

      {outputText !== null && (
        <div className="find-replace-output">
          <div className="find-replace-output-header">
            <label className="find-replace-output-title" htmlFor="fr-output">Result</label>
            <CopyButton text={outputText} />
          </div>
          <textarea
            id="fr-output"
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
