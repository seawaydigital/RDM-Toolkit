import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour every dialog on the site shares (WCAG 2.1.2, 2.4.3):
 * focus moves in when it opens, Tab stays inside, Escape closes it, and focus
 * goes back to whatever opened it. Page scrolling is locked while it is open.
 *
 *   containerRef    — the dialog element
 *   active          — whether the dialog is open
 *   onClose         — called on Escape
 *   initialFocusRef — element to focus first (default: first focusable)
 */
export function useModalFocus(containerRef, { active, onClose, initialFocusRef }) {
  // Kept in a ref so a new onClose identity does not re-run the effect, which
  // would bounce focus out of the dialog and back in.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return undefined;
    const opener = document.activeElement;

    const focusTimer = setTimeout(() => {
      const container = containerRef.current;
      if (!container || container.contains(document.activeElement)) return;
      (initialFocusRef?.current || container.querySelector(FOCUSABLE))?.focus();
    }, 0);

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;
      const items = [...container.querySelectorAll(FOCUSABLE)]
        .filter(el => el.getClientRects().length > 0);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const inside = container.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (opener && opener !== document.body && opener.isConnected) opener.focus();
    };
  }, [active, containerRef, initialFocusRef]);
}
