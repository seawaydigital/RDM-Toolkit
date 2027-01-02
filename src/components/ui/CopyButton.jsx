import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { announce } from '../../utils/announce';

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard permission, or a browser without the Clipboard API.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    button?.focus();
    return ok;
  }
}

/**
 * Copies `text` and says so, on screen and to screen readers. When neither
 * clipboard route works it says that too, rather than showing "Copied" for
 * text that never reached the clipboard.
 *
 * `what` names the thing copied ("hash for report.pdf"), for pages with more
 * than one copy button.
 */
export default function CopyButton({
  text, label = 'Copy', copiedLabel = 'Copied', what, className = 'text-tool-copy-btn', style, onCopied,
}) {
  const [state, setState] = useState('idle');
  const ref = useRef(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const handleClick = async () => {
    const ok = await copyText(typeof text === 'function' ? text() : text, ref.current);
    setState(ok ? 'copied' : 'failed');
    announce(ok
      ? `Copied${what ? ` ${what}` : ''} to the clipboard.`
      : 'Your browser blocked the copy. Select the text and copy it with the keyboard.');
    if (ok) onCopied?.();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2500);
  };

  return (
    <button ref={ref} type="button" className={className} style={style} onClick={handleClick}>
      {state === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {state === 'copied' ? copiedLabel : state === 'failed' ? 'Copy blocked' : label}
      {what && <span className="visually-hidden"> {what}</span>}
    </button>
  );
}
