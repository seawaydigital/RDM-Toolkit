import { useState, useCallback } from 'react';
import { Download } from 'lucide-react';
import DOMPurify from 'dompurify';
import { renderMarkdown, sanitizeMarkdownHtml } from '../../utils/markdown';
import { csvToMarkdown, pdfTextToHtml, rtfToText, simplifyMarkdown, textToHtml } from '../../utils/toMarkdown';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import CopyButton from '../../components/ui/CopyButton';
import InfoCard from '../../components/ui/InfoCard';
import ErrorCard from '../../components/ui/ErrorCard';
import { buildOutputFilename } from '../../utils/filename';
import { readTextFile } from '../../utils/csvEncoding';
import { announce } from '../../utils/announce';

// Configure pdfjs worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

// Turndown instance — created once outside component
const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
td.use(gfm);

// Turndown must never be handed a raw HTML string. Given a string it parses
// via DOMParser.parseFromString and then document.write — both TrustedHTML
// sinks — and the production CSP enforces require-trusted-types-for 'script'
// with a default policy that deliberately has no createHTML, so both throw and
// conversion dies. Given a *node* (see RootNode in turndown's browser build) it
// just clones and walks it, touching no sink at all.
//
// DOMPurify owns a 'dompurify' Trusted Types policy that the CSP allowlists, so
// routing the string through it with RETURN_DOM gives us that node legitimately
// — and sanitizes the untrusted .html files this tool accepts on the way.
//
// DO NOT "simplify" this to match sanitizedPreview below: swapping RETURN_DOM
// for RETURN_TRUSTED_TYPE hands Turndown a string again and reintroduces this
// exact production breakage. It looks fine in dev — the dev CSP is relaxed for
// HMR — and only fails in the production build, which is how it shipped once.
// Block-level containers matter as much as the semantic tags. DOMPurify strips
// a disallowed tag but keeps its children inline, whereas Turndown treats
// div/section/article as block-level and separates them. Omit them and a
// Word or Google Docs HTML export — div-per-paragraph, the most common .html
// a researcher will feed this tool — converts to one concatenated wall of text.
const TURNDOWN_ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr',
  'strong', 'em', 'del', 'code', 'pre', 'blockquote',
  'b', 'i', 'u', 'sub', 'sup', 'mark',
  'ul', 'ol', 'li', 'a', 'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'div', 'span', 'section', 'article', 'header', 'footer', 'aside',
  'figure', 'figcaption', 'main', 'nav',
];

function htmlToMarkdown(html) {
  const node = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: TURNDOWN_ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title'],
    ALLOW_DATA_ATTR: false,
    RETURN_DOM: true,
    // Block javascript: and data: URIs — matches MarkdownPreview.jsx:192.
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });
  return td.turndown(node);
}

// ---- Helpers ----

function readFileAs(file, type) {
  return type === 'text' ? readTextFile(file) : file.arrayBuffer();
}

// ---- Core conversion pipeline ----

async function convertFile(file, mode) {
  if (file.size > 50 * 1024 * 1024) {
    throw new Error('File is too large. Maximum size is 50 MB.');
  }

  const ext = file.name.split('.').pop().toLowerCase();
  const supported = ['pdf', 'html', 'htm', 'csv', 'txt', 'md', 'rtf', 'json'];
  if (!supported.includes(ext)) {
    throw new Error('Unsupported file type. Accepted: PDF, HTML, CSV, TXT, MD, RTF, JSON. For a Word or Excel file, save it as PDF, HTML or CSV first.');
  }

  let md = '';

  if (ext === 'md') {
    md = await readFileAs(file, 'text');

  } else if (ext === 'txt') {
    const text = await readFileAs(file, 'text');
    md = htmlToMarkdown(textToHtml(text));

  } else if (ext === 'html' || ext === 'htm') {
    const text = await readFileAs(file, 'text');
    md = htmlToMarkdown(text);

  } else if (ext === 'pdf') {
    const buf = await readFileAs(file, 'arraybuffer');
    let pdfDoc;
    try {
      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
      pdfDoc = await loadingTask.promise;
    } catch (err) {
      const msg = err?.message || '';
      if (msg.toLowerCase().includes('password') || msg.toLowerCase().includes('encrypted')) {
        throw new Error('This PDF is password-protected. Remove the password first using the Remove PDF Password tool.');
      }
      throw err;
    }

    let html = '';
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const content = await page.getTextContent();

      html += pdfTextToHtml(content.items);
      if (i < pdfDoc.numPages) html += '<hr>';
    }

    md = htmlToMarkdown(html);

  } else if (ext === 'csv') {
    const text = await readFileAs(file, 'text');
    md = csvToMarkdown(text);

  } else if (ext === 'rtf') {
    const text = await readFileAs(file, 'text');
    md = htmlToMarkdown(textToHtml(rtfToText(text)));

  } else if (ext === 'json') {
    const text = await readFileAs(file, 'text');
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    md = '```json\n' + JSON.stringify(parsed, null, 2) + '\n```';
  }

  return mode === 'preserve' ? md : simplifyMarkdown(md);
}

// ---- Component ----

const ACCEPTED = '.pdf,.html,.htm,.csv,.txt,.md,.rtf,.json';

export default function FileToMarkdown() {
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('ai');
  const [loading, setLoading] = useState(false);
  const [markdown, setMarkdown] = useState('');
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('preview');

  const handleFileDrop = useCallback((files) => {
    const f = Array.isArray(files) ? files[0] : files;
    if (!f) return;
    setFile(f);
    setMarkdown('');
    setError(null);
    setActiveTab('preview');
  }, []);

  const handleConvert = useCallback(async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const result = await convertFile(file, mode);
      if (!result || !result.trim()) {
        setError('The file appears to be empty or contained no extractable text.');
        return;
      }
      setMarkdown(result);
      announce('Converted. The Markdown is below.');
    } catch (err) {
      setError(err?.message || 'An unexpected error occurred during conversion.');
    } finally {
      setLoading(false);
    }
  }, [file, mode]);

  const handleDownload = useCallback(() => {
    if (!markdown) return;
    const name = file
      ? buildOutputFilename(file.name, 'converted', 'md')
      : 'converted.md';
    const blob = new Blob([markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [markdown, file]);

  const handleReset = useCallback(() => {
    setFile(null);
    setMarkdown('');
    setError(null);
    setLoading(false);
    setActiveTab('preview');
  }, []);

  // Sanitized even when empty, so that dangerouslySetInnerHTML only ever
  // receives TrustedHTML under Trusted Types enforcement.
  const sanitizedPreview = sanitizeMarkdownHtml(renderMarkdown(markdown, { headingOffset: 1 }));

  return (
    <div>
      <InfoCard
        description="Turns PDF, HTML, CSV, TXT, RTF and JSON files into Markdown text. Word and Excel files are not accepted: save them as PDF, HTML or CSV first."
      />

      {error && <ErrorCard message={error} />}

      {!markdown && (
        <DropZone
          onFilesSelected={handleFileDrop}
          accept={ACCEPTED}
        />
      )}

      {file && !markdown && !loading && (
        <div className="ftm-controls">
          <div className="ftm-mode-toggle" role="group" aria-label="Output style">
            <button
              className={`ftm-mode-btn${mode === 'ai' ? ' ftm-mode-btn--active' : ''}`}
              aria-pressed={mode === 'ai'}
              onClick={() => setMode('ai')}
            >
              Simplified
            </button>
            <button
              className={`ftm-mode-btn${mode === 'preserve' ? ' ftm-mode-btn--active' : ''}`}
              aria-pressed={mode === 'preserve'}
              onClick={() => setMode('preserve')}
            >
              Preserve formatting
            </button>
          </div>
          <p className="ftm-mode-desc">
            {mode === 'ai'
              ? 'Each table row becomes one line of text, and images become a marker.'
              : 'Keeps tables, headings, bold and italic as Markdown.'}
          </p>
        </div>
      )}

      {file && !markdown && (
        <ActionButton label="Convert to Markdown" onClick={handleConvert} loading={loading} disabled={loading} />
      )}

      {markdown && (
        <div className="ftm-output">
          <div className="split-tabs" role="group" aria-label="Result view">
            <button
              className={`split-tab${activeTab === 'preview' ? ' split-tab--active' : ''}`}
              aria-pressed={activeTab === 'preview'}
              onClick={() => setActiveTab('preview')}
            >
              Preview
            </button>
            <button
              className={`split-tab${activeTab === 'raw' ? ' split-tab--active' : ''}`}
          aria-pressed={activeTab === 'raw'}
              onClick={() => setActiveTab('raw')}
            >
              Raw Markdown
            </button>
          </div>

          {activeTab === 'preview' && (
            <div
              className="ftm-preview"
              dangerouslySetInnerHTML={{ __html: sanitizedPreview }}
            />
          )}
          {activeTab === 'raw' && (
            <pre className="ftm-raw" tabIndex={0} aria-label="Markdown source">{markdown}</pre>
          )}

          <div className="ftm-actions">
            <CopyButton text={markdown} />
            <button className="text-tool-copy-btn" onClick={handleDownload}>
              <Download size={14} /> Download .md
            </button>
            <button className="text-tool-copy-btn" onClick={handleReset}>
              Start Over
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
