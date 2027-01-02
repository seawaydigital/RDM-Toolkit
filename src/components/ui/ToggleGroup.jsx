import { useId } from 'react';

/**
 * A row of buttons where one is chosen. The chosen one is exposed with
 * aria-pressed, so it does not rest on colour alone for anyone who cannot see
 * the highlight (WCAG 1.4.1, 4.1.2).
 *
 * `options`: [{ value, label }]
 */
export default function ToggleGroup({ label, options, value, onChange }) {
  const id = useId();
  return (
    <div className="toggle-group" role="group" aria-labelledby={id}>
      <span id={id} className="toggle-group-label">{label}</span>
      <div className="toggle-group-row">
        {options.map(o => (
          <button
            key={o.value}
            type="button"
            className="toggle-group-btn"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
