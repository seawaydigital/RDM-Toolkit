// Screen-reader announcements (WCAG 4.1.3). A live region has to exist before
// its text changes to be read out reliably, so a result panel that appears
// with its text already in it is often silent. App.jsx keeps one region
// mounted for the whole visit and prints whatever is announced here.

export const ANNOUNCE_EVENT = 'rdm:announce';

export function announce(message) {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(new CustomEvent(ANNOUNCE_EVENT, { detail: String(message) }));
}
