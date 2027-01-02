import { useEffect } from 'react';

/**
 * Keeps a keyboard user's place when a control removes itself.
 *
 * Loading a file swaps the drop zone for the tool's options, and finishing a
 * job swaps the options for the result. The browser then drops focus back to
 * the top of the document, past the whole navigation. When the element in
 * `ref` unmounts and focus was lost with it, focus moves to the nearest
 * surrounding element that is still on the page, so the next Tab continues
 * from there (WCAG 2.4.3).
 */
export function useKeepFocus(ref) {
  useEffect(() => {
    const ancestors = [];
    for (let el = ref.current?.parentElement; el; el = el.parentElement) {
      ancestors.push(el);
      if (el.id === 'main-content') break;
    }
    return () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (active && active !== document.body) return;
        const host = ancestors.find(el => el.isConnected);
        if (!host) return;
        if (!host.hasAttribute('tabindex')) {
          host.setAttribute('tabindex', '-1');
          host.setAttribute('data-focus-host', '');
        }
        host.focus({ preventScroll: true });
      }, 0);
    };
  }, [ref]);
}
