import { useState, useMemo, useCallback } from 'react';
import { Download } from 'lucide-react';
import CopyButton from '../../components/ui/CopyButton';
import InfoCard from '../../components/ui/InfoCard';
import { renderMarkdown, sanitizeMarkdownHtml } from '../../utils/markdown';
import { announce } from '../../utils/announce';
import { useDroppedTextFile } from '../../hooks/useDroppedTextFile';

const SAMPLE_MARKDOWN = `# Markdown Preview

Welcome to the **Markdown Preview** tool. Type on the left, see the result on the right.

## Features

- **Bold** and *italic* text
- [Links](https://example.com)
- Inline \`code\` snippets
- Lists (ordered and unordered)

### Code Blocks

\`\`\`javascript
function greet(name) {
  return \`Hello, \${name}!\`;
}
\`\`\`

### Blockquotes

> The best way to predict the future is to invent it.
> — Alan Kay

### Ordered List

1. First item
2. Second item
3. Third item

---

That's it! Start editing to see your Markdown rendered live.`;

export default function MarkdownPreview({ tool }) {
  const [text, setText] = useState(SAMPLE_MARKDOWN);

  useDroppedTextFile((dropped, file) => {
    if (dropped !== null) setText(dropped);
    announce(dropped === null ? `Could not read ${file.name}.` : `${file.name} loaded.`);
  });

  // The preview lowers each heading a level, because this page already has its
  // h1. Copied and downloaded HTML keeps the levels as written.
  const previewHTML = useMemo(() => sanitizeMarkdownHtml(renderMarkdown(text, { headingOffset: 1 })), [text]);
  const renderedHTML = useMemo(() => String(sanitizeMarkdownHtml(renderMarkdown(text))), [text]);

  const handleDownloadHTML = useCallback(() => {
    const full = `<!DOCTYPE html>\n<html lang="en-CA">\n<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Markdown Export</title><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;line-height:1.6;color:#1f2937}pre{background:#f3f4f6;padding:12px 16px;border-radius:6px;overflow-x:auto}code{background:#f3f4f6;padding:2px 6px;border-radius:3px;font-size:.9em}blockquote{border-left:3px solid #3b82f6;padding:8px 16px;margin:12px 0;color:#6b7280;background:#f9fafb}hr{border:none;border-top:1px solid #e5e7eb;margin:20px 0}a{color:#3b82f6}</style></head>\n<body>\n${renderedHTML}\n</body>\n</html>`;
    const blob = new Blob([full], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'markdown-export.html';
    a.click();
    URL.revokeObjectURL(url);
  }, [renderedHTML]);

  return (
    <div>
      <InfoCard description="Live Markdown preview with a built-in parser. Supports headings, bold, italic, links, code blocks, lists, blockquotes, and horizontal rules. All processing happens locally in your browser." />

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginBottom: '8px' }}>
        <button className="text-tool-copy-btn" onClick={handleDownloadHTML}>
          <Download size={14} />
          Download HTML
        </button>
        <CopyButton text={renderedHTML} label="Copy HTML" copiedLabel="Copied HTML" className="text-tool-copy-btn" />
      </div>

      <div className="md-preview-grid">
        {/* Editor */}
        <div className="md-preview-pane">
          <label htmlFor="md-source" className="md-preview-title">Markdown</label>
          <textarea
            id="md-source"
            value={text}
            onChange={e => setText(e.target.value)}
            spellCheck={false}
            style={{
              flex: 1,
              padding: '12px 16px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border)',
              borderTop: 'none',
              borderRadius: '0 0 8px 8px',
              color: 'var(--text-primary)',
              fontFamily: "'SF Mono', 'Fira Code', 'Cascadia Code', monospace",
              fontSize: '0.85rem',
              lineHeight: '1.6',
              resize: 'vertical',
              minHeight: '460px',
            }}
          />
        </div>

        {/* Preview */}
        <div className="md-preview-pane">
          <div id="md-preview-title" className="md-preview-title">Preview</div>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="md-preview-title"
            style={{
              flex: 1,
              padding: '16px 20px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border)',
              borderTop: 'none',
              borderRadius: '0 0 8px 8px',
              overflowY: 'auto',
              color: 'var(--text-primary)',
              fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
              fontSize: '0.9rem',
              lineHeight: '1.6',
              minHeight: '460px',
            }}
            className="md-rendered"
            dangerouslySetInnerHTML={{ __html: previewHTML }}
          />
        </div>
      </div>
    </div>
  );
}
