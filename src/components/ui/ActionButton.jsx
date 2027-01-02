import { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { announce } from '../../utils/announce';
import { useKeepFocus } from '../../hooks/useKeepFocus';

// While it works, the button is aria-disabled rather than disabled: a disabled
// button drops keyboard focus, and the user loses their place.
export default function ActionButton({ label, onClick, disabled = false, loading = false }) {
  const ref = useRef(null);
  useKeepFocus(ref);

  useEffect(() => {
    if (loading) announce('Processing…');
  }, [loading]);

  return (
    <button
      ref={ref}
      type="button"
      className={`action-button ${loading ? 'action-button--loading' : ''}`}
      onClick={loading ? undefined : onClick}
      disabled={disabled && !loading}
      aria-disabled={loading || undefined}
    >
      {loading && <Loader2 size={18} className="action-button-spinner" aria-hidden="true" />}
      {loading ? 'Processing\u2026' : label}
    </button>
  );
}
