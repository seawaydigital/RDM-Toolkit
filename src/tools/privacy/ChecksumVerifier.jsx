import { useState, useCallback } from 'react';
import { FileText, Download, RotateCcw, CheckCircle, XCircle } from 'lucide-react';
import CopyButton from '../../components/ui/CopyButton';
import InfoCard from '../../components/ui/InfoCard';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ErrorCard from '../../components/ui/ErrorCard';
import { ANY_FILE_VALIDATION, formatFileSize } from '../../utils/fileValidation';
import { hashFile } from '../../utils/crypto';
import { readTextFile } from '../../utils/csvEncoding';
import { announce } from '../../utils/announce';

const styles = {
  section: {
    marginBottom: 'var(--space-lg)',
  },
  label: {
    display: 'block',
    fontSize: '0.85rem',
    color: 'var(--text-secondary)',
    marginBottom: 'var(--space-xs)',
    fontWeight: 500,
  },
  textarea: {
    width: '100%',
    minHeight: 120,
    padding: 'var(--space-sm)',
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.82rem',
    resize: 'vertical',
    boxSizing: 'border-box',
  },
  resultsTitle: {
    fontSize: '1rem',
    fontWeight: 600,
    color: 'var(--text-primary)',
    marginBottom: 'var(--space-md)',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '0.82rem',
    marginBottom: 'var(--space-md)',
  },
  th: {
    textAlign: 'left',
    padding: 'var(--space-xs) var(--space-sm)',
    borderBottom: '2px solid var(--border)',
    color: 'var(--text-secondary)',
    fontWeight: 600,
    fontSize: '0.78rem',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  td: {
    padding: 'var(--space-xs) var(--space-sm)',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-primary)',
    verticalAlign: 'middle',
  },
  hashCell: {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.75rem',
    wordBreak: 'break-all',
    maxWidth: 220,
  },
  statusMatch: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    color: 'var(--accent-green)',
    fontWeight: 600,
    fontSize: '0.82rem',
  },
  statusMismatch: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    color: 'var(--text-danger)',
    fontWeight: 600,
    fontSize: '0.82rem',
  },
  summaryBar: {
    display: 'flex',
    gap: 'var(--space-md)',
    padding: 'var(--space-sm) var(--space-md)',
    background: 'var(--bg-secondary)',
    borderRadius: 'var(--radius-md)',
    marginBottom: 'var(--space-md)',
    fontSize: '0.85rem',
  },
  copyBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    padding: '2px 8px',
    background: 'transparent',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    fontSize: '0.75rem',
    whiteSpace: 'nowrap',
  },
  downloadBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: 'var(--space-xs) var(--space-md)',
    background: 'var(--accent-green)',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '0.85rem',
    fontWeight: 500,
  },
  startOver: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: 'var(--space-xs) var(--space-md)',
    background: 'transparent',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    fontSize: '0.85rem',
    marginLeft: 'var(--space-sm)',
  },
  fileList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-xs)',
    padding: 'var(--space-sm)',
    background: 'var(--bg-secondary)',
    borderRadius: 'var(--radius-md)',
    marginBottom: 'var(--space-md)',
  },
  fileItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-xs)',
    fontSize: '0.85rem',
    color: 'var(--text-primary)',
  },
  fileSize: {
    color: 'var(--text-muted)',
    fontSize: '0.78rem',
    marginLeft: 'auto',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-sm)',
    marginTop: 'var(--space-md)',
  },
};

function parseManifest(text) {
  const lines = text.trim().split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
  const entries = [];
  for (const line of lines) {
    // Standard checksum format: hash  filename (two spaces) or hash *filename (binary)
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (match) {
      entries.push({ hash: match[1].toLowerCase(), filename: match[2].trim() });
    }
  }
  return entries;
}

// A browser only tells a page a file's name, never its folder, while sha256sum
// writes the path it was given ("data/wave1.csv"). Fall back to the last part of
// the path, unless two listed files share that name.
function findEntry(manifest, name) {
  const exact = manifest.find(m => m.filename === name);
  if (exact) return exact;
  const sameName = manifest.filter(m => m.filename.split(/[\\/]/).pop() === name);
  return sameName.length === 1 ? sameName[0] : undefined;
}

export default function ChecksumVerifier({ tool, navigateTo }) {
  const [mode, setMode] = useState('verify');
  const [manifestText, setManifestText] = useState('');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [verifyResults, setVerifyResults] = useState([]);
  const [generateResults, setGenerateResults] = useState([]);

  const handleReset = useCallback(() => {
    setManifestText('');
    setFiles([]);
    setError(null);
    setVerifyResults([]);
    setGenerateResults([]);
  }, []);

  const handleManifestFile = useCallback((selectedFiles) => {
    const file = selectedFiles[0];
    // Windows PowerShell writes text files as UTF-16, so the encoding is detected.
    readTextFile(file)
      .then(setManifestText)
      .catch(() => setError('Failed to read the manifest file.'));
  }, []);

  const handleFilesSelected = useCallback((selectedFiles) => {
    setError(null);
    setFiles(selectedFiles);
  }, []);

  const handleVerify = useCallback(async () => {
    const manifest = parseManifest(manifestText);
    if (manifest.length === 0) {
      setError('No valid checksum entries found in manifest. Expected format: sha256hash  filename');
      return;
    }
    if (files.length === 0) {
      setError('Please add the files you want to verify.');
      return;
    }
    setLoading(true);
    setError(null);
    setVerifyResults([]);
    try {
      const results = [];
      for (const file of files) {
        const computed = await hashFile(file, 'SHA-256');
        const entry = findEntry(manifest, file.name);
        results.push({
          filename: file.name,
          size: file.size,
          expected: entry ? entry.hash : null,
          computed,
          match: entry ? entry.hash === computed : null,
        });
      }
      // Also flag manifest entries that had no matching file
      for (const entry of manifest) {
        if (!files.some(f => findEntry(manifest, f.name) === entry)) {
          results.push({
            filename: entry.filename,
            size: null,
            expected: entry.hash,
            computed: null,
            match: null,
          });
        }
      }
      setVerifyResults(results);
      const count = test => results.filter(test).length;
      announce(`Verification done: ${count(r => r.match === true)} matched, ${count(r => r.match === false)} mismatched, ${count(r => r.computed === null)} missing, ${count(r => r.expected === null)} not in the manifest.`);
    } catch (e) {
      setError(e.message || 'Failed to compute hashes.');
    } finally {
      setLoading(false);
    }
  }, [manifestText, files]);

  const handleGenerate = useCallback(async () => {
    if (files.length === 0) return;
    setLoading(true);
    setError(null);
    setGenerateResults([]);
    try {
      const results = [];
      for (const file of files) {
        const hash = await hashFile(file, 'SHA-256');
        results.push({ filename: file.name, size: file.size, hash });
      }
      setGenerateResults(results);
      announce(`${results.length} checksum${results.length !== 1 ? 's' : ''} generated.`);
    } catch (e) {
      setError(e.message || 'Failed to compute hashes.');
    } finally {
      setLoading(false);
    }
  }, [files]);

  const handleDownloadManifest = useCallback(() => {
    const content = generateResults.map(r => `${r.hash}  ${r.filename}`).join('\n') + '\n';
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'SHA256SUMS.txt';
    a.click();
    URL.revokeObjectURL(url);
  }, [generateResults]);

  const matchCount = verifyResults.filter(r => r.match === true).length;
  const mismatchCount = verifyResults.filter(r => r.match === false).length;
  const missingCount = verifyResults.filter(r => r.computed === null).length;
  const notInManifest = verifyResults.filter(r => r.expected === null).length;

  return (
    <div>
      <InfoCard description={tool.description || "Verify file integrity against SHA-256 checksum manifests, or generate manifests for your files. All processing happens in your browser."} />

      {error && <ErrorCard title="Error" message={error} />}

      {/* Mode tabs */}
      <div className="split-tabs" role="group" aria-label="Mode">
        <button
          className={`split-tab ${mode === 'verify' ? 'split-tab--active' : ''}`}
          aria-pressed={mode === 'verify'}
          onClick={() => { setMode('verify'); handleReset(); }}
        >
          Verify Files
        </button>
        <button
          className={`split-tab ${mode === 'generate' ? 'split-tab--active' : ''}`}
          aria-pressed={mode === 'generate'}
          onClick={() => { setMode('generate'); handleReset(); }}
        >
          Generate Manifest
        </button>
      </div>

      {/* ===== VERIFY MODE ===== */}
      {mode === 'verify' && verifyResults.length === 0 && (
        <>
          <div style={styles.section}>
            <label style={styles.label} htmlFor="cv-manifest">1. Paste the manifest or open a checksum file</label>
            <textarea
              id="cv-manifest"
              style={styles.textarea}
              value={manifestText}
              onChange={e => setManifestText(e.target.value)}
              placeholder={"e.g.\ne3b0c44298fc1c149afbf4c8996fb924...  data.csv\na7ffc6f8bf1ed76651c14756a061d662...  report.pdf"}
              spellCheck={false}
            />
            <div style={{ marginTop: 'var(--space-xs)', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Or open a manifest file:
            </div>
            <div style={{ marginTop: 'var(--space-xs)' }}>
              <DropZone
                accept="*"
                onFilesSelected={handleManifestFile}
                label="Drop manifest file here"
                sublabel="Text file with SHA-256 checksums"
              />
            </div>
          </div>

          <div style={styles.section}>
            <p style={styles.label}>2. Add the files to verify</p>
            {files.length === 0 ? (
              <DropZone
                validationConfig={ANY_FILE_VALIDATION}
                multiple
                onFilesSelected={handleFilesSelected}
                label="Drop file(s) to verify"
                sublabel="Multiple files supported"
              />
            ) : (
              <div style={styles.fileList}>
                {files.map((f, i) => (
                  <div key={i} style={styles.fileItem}>
                    <FileText size={14} />
                    <span>{f.name}</span>
                    <span style={styles.fileSize}>{formatFileSize(f.size)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <ActionButton
            label="Verify Checksums"
            onClick={handleVerify}
            disabled={!manifestText.trim() || files.length === 0}
            loading={loading}
          />
        </>
      )}

      {/* Verify results */}
      {mode === 'verify' && verifyResults.length > 0 && (
        <div>
          <h2 style={styles.resultsTitle}>Verification Results</h2>

          <div style={styles.summaryBar}>
            {matchCount > 0 && <span style={{ color: 'var(--accent-green)' }}>{matchCount} matched</span>}
            {mismatchCount > 0 && <span style={{ color: 'var(--text-danger)' }}>{mismatchCount} mismatched</span>}
            {missingCount > 0 && <span style={{ color: 'var(--accent-amber)' }}>{missingCount} missing file(s)</span>}
            {notInManifest > 0 && <span style={{ color: 'var(--text-muted)' }}>{notInManifest} not in manifest</span>}
          </div>

          <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Checksum results">
            <table style={styles.table}>
              <thead>
                <tr>
                  <th scope="col" style={styles.th}>File</th>
                  <th scope="col" style={styles.th}>Expected</th>
                  <th scope="col" style={styles.th}>Computed</th>
                  <th scope="col" style={styles.th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {verifyResults.map((r, i) => (
                  <tr key={i}>
                    <td style={styles.td}>{r.filename}</td>
                    <td style={{ ...styles.td, ...styles.hashCell }}>
                      {r.expected ? `${r.expected.slice(0, 16)}...` : <span style={{ color: 'var(--text-muted)' }}>N/A</span>}
                    </td>
                    <td style={{ ...styles.td, ...styles.hashCell }}>
                      {r.computed ? `${r.computed.slice(0, 16)}...` : <span style={{ color: 'var(--text-muted)' }}>Not added</span>}
                    </td>
                    <td style={styles.td}>
                      {r.match === true && (
                        <span style={styles.statusMatch}><CheckCircle size={14} /> Match</span>
                      )}
                      {r.match === false && (
                        <span style={styles.statusMismatch}><XCircle size={14} /> Mismatch</span>
                      )}
                      {r.match === null && r.computed === null && (
                        <span style={{ color: 'var(--accent-amber)', fontSize: '0.82rem' }}>Missing</span>
                      )}
                      {r.match === null && r.expected === null && (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>Not in manifest</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={styles.actions}>
            <button style={styles.startOver} onClick={handleReset}>
              <RotateCcw size={14} /> Start Over
            </button>
          </div>
        </div>
      )}

      {/* ===== GENERATE MODE ===== */}
      {mode === 'generate' && generateResults.length === 0 && (
        <>
          <div style={styles.section}>
            <p style={styles.label}>Add files to generate checksums</p>
            {files.length === 0 ? (
              <DropZone
                validationConfig={ANY_FILE_VALIDATION}
                multiple
                onFilesSelected={handleFilesSelected}
                label="Drop file(s) here or click to browse"
                sublabel="Multiple files supported. SHA-256 hashes will be computed for each."
              />
            ) : (
              <div style={styles.fileList}>
                {files.map((f, i) => (
                  <div key={i} style={styles.fileItem}>
                    <FileText size={14} />
                    <span>{f.name}</span>
                    <span style={styles.fileSize}>{formatFileSize(f.size)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {files.length > 0 && (
            <ActionButton
              label={`Generate SHA-256 Checksum${files.length > 1 ? 's' : ''}`}
              onClick={handleGenerate}
              loading={loading}
            />
          )}
        </>
      )}

      {/* Generate results */}
      {mode === 'generate' && generateResults.length > 0 && (
        <div>
          <h2 style={styles.resultsTitle}>SHA-256 Checksums</h2>

          <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Checksum results">
            <table style={styles.table}>
              <thead>
                <tr>
                  <th scope="col" style={styles.th}>File</th>
                  <th scope="col" style={styles.th}>Size</th>
                  <th scope="col" style={styles.th}>SHA-256 Hash</th>
                  <th scope="col" style={styles.th}><span className="visually-hidden">Copy</span></th>
                </tr>
              </thead>
              <tbody>
                {generateResults.map((r, i) => (
                  <tr key={i}>
                    <td style={styles.td}>{r.filename}</td>
                    <td style={styles.td}>{formatFileSize(r.size)}</td>
                    <td style={{ ...styles.td, ...styles.hashCell }}>{r.hash}</td>
                    <td style={styles.td}>
                      <CopyButton text={r.hash} what={`hash for ${r.filename}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={styles.actions}>
            <button style={styles.downloadBtn} onClick={handleDownloadManifest}>
              <Download size={14} /> Download Manifest
            </button>
            <CopyButton
              text={() => generateResults.map(r => `${r.hash}  ${r.filename}`).join('\n')}
              label="Copy All"
            />
            <button style={styles.startOver} onClick={handleReset}>
              <RotateCcw size={14} /> Start Over
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
