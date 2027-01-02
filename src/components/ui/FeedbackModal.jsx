import { useState, useEffect, useRef } from 'react';
import { X, Mail, ShieldAlert } from 'lucide-react';
import CopyButton from './CopyButton';
import { INSTITUTION } from '../../data/institutionConfig';
import { useModalFocus } from '../../hooks/useModalFocus';

function buildIssueBody({ description, context, includeLog, log }) {
  const lines = [
    '## What I was trying to do',
    description || '_(not provided)_',
    '',
    '## Context',
    `- Page/tool: ${context.toolId || context.page || 'home'}`,
    `- URL: ${context.url}`,
    `- User agent: ${context.userAgent}`,
    `- Viewport: ${context.viewport}`,
    `- Online: ${context.online}`,
  ];
  if (context.errorMessage) {
    lines.push('', '## Error', '```', context.errorMessage, '```');
    if (context.errorStack) {
      lines.push('', '<details><summary>Stack trace</summary>', '', '```', context.errorStack, '```', '</details>');
    }
  }
  if (includeLog && log && log.length) {
    lines.push('', '## Session log', '```json', JSON.stringify(log.slice(-50), null, 2), '```');
  }
  return lines.join('\n');
}

function buildMailtoHref({ description, context, includeLog, log }) {
  const subject = context.errorMessage
    ? `[RDM Toolkit] Error in ${context.toolId || 'tool'}`
    : `[RDM Toolkit] Feedback: ${context.toolId || context.page || 'general'}`;
  const body = buildIssueBody({ description, context, includeLog, log });
  return `mailto:${INSTITUTION.rdmEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function FeedbackModal({ isOpen, onClose, context, log }) {
  const [description, setDescription] = useState('');
  const [includeLog, setIncludeLog] = useState(Boolean(log && log.length));
  const dialogRef = useRef(null);
  const textareaRef = useRef(null);
  useModalFocus(dialogRef, { active: isOpen, onClose, initialFocusRef: textareaRef });

  useEffect(() => {
    if (!isOpen) {
      setDescription('');
    } else {
      setIncludeLog(Boolean(log && log.length));
    }
  }, [isOpen, log]);

  if (!isOpen) return null;

  const payload = { description, context, includeLog, log };

  return (
    <div className="feedback-modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="feedback-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="feedback-modal-header">
          <h2 id="feedback-modal-title" className="feedback-modal-title">
            {context.errorMessage ? 'Report this problem' : 'Send feedback'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="feedback-modal-close"
            aria-label="Close feedback"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="feedback-modal-body">
          <p className="feedback-modal-lede">
            {context.errorMessage
              ? 'This tool ran into an error. Your files are still on your device. A short note about what you were doing will help us fix it.'
              : 'Spot a bug, a missing feature or a confusing step? Tell us what happened. Your files never leave your device: the email holds only what you write here and the details listed below.'}
          </p>

          <label className="feedback-modal-label" htmlFor="feedback-description">
            What were you trying to do?
          </label>
          <textarea
            id="feedback-description"
            ref={textareaRef}
            className="feedback-modal-textarea"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. I opened a 40-page PDF in Compress PDF and got an error…"
          />

          <div className="feedback-modal-context">
            <div className="feedback-modal-context-title">Included automatically:</div>
            <ul className="feedback-modal-context-list">
              <li>Tool or page, and its address: <code>{context.toolId || context.page || 'home'}</code></li>
              <li>Browser version, window size and whether you are online</li>
              {context.errorMessage && <li>Error message + stack trace</li>}
            </ul>
          </div>

          {log && log.length > 0 && (
            <label className="feedback-modal-checkbox">
              <input
                type="checkbox"
                checked={includeLog}
                onChange={(e) => setIncludeLog(e.target.checked)}
              />
              <span>
                Include my session log ({log.length} {log.length === 1 ? 'entry' : 'entries'}) —
                a list of which tools I opened and when. No file names or contents.
              </span>
            </label>
          )}

          <div className="feedback-modal-privacy">
            <ShieldAlert size={14} aria-hidden="true" />
            <span>
              Nothing is uploaded. The first button opens a draft in your email program for you to
              review and send. If nothing opens, copy the message and email it to{' '}
              {INSTITUTION.rdmEmail}.
            </span>
          </div>
        </div>

        <div className="feedback-modal-footer">
          <a
            href={buildMailtoHref(payload)}
            className="feedback-modal-cta feedback-modal-cta--primary"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Mail size={15} aria-hidden="true" /> Email us ({INSTITUTION.rdmEmail})
          </a>
          <CopyButton className="feedback-modal-cta feedback-modal-cta--ghost" text={() => buildIssueBody(payload)} label="Copy message" />
        </div>
      </div>
    </div>
  );
}
