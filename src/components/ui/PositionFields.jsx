import { useId, useState } from 'react';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** A labelled number box that can be cleared and retyped; values are kept in range. */
export function NumberField({ label, unit, value, min, max, step = 1, onChange }) {
  const id = useId();
  // What is being typed, kept apart from the real value so the box can be
  // cleared and retyped. Null when the field is not being edited.
  const [draft, setDraft] = useState(null);

  return (
    <div className="position-field">
      <label htmlFor={id}>
        {label}{unit && <span className="position-field-unit"> ({unit})</span>}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={draft ?? value}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() !== '' && Number.isFinite(n)) onChange(clamp(n, min, max));
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}

/**
 * Number boxes for the position and size of something drawn on a page or an
 * image. Dragging on a preview needs a mouse; these do the same job from the
 * keyboard, and with voice control or a screen reader (WCAG 2.1.1, 2.5.7).
 *
 * `fields`: [{ key, label, unit, value, min, max, step }]
 */
export default function PositionFields({ legend, fields, onChange, children }) {
  return (
    <fieldset className="position-fields">
      <legend>{legend}</legend>
      <div className="position-fields-row">
        {fields.map(f => (
          <NumberField key={f.key} {...f} onChange={(n) => onChange(f.key, n)} />
        ))}
        {children}
      </div>
    </fieldset>
  );
}
