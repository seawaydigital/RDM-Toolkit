import { useState, useRef } from 'react';
import { X, ShieldCheck, Wand2, Telescope, ChevronRight, ChevronLeft } from 'lucide-react';
import { ALL_TOOLS } from '../../data/toolRegistry';
import { useModalFocus } from '../../hooks/useModalFocus';

const DISMISS_KEY = 'rdm_tour_dismissed_v1';

export function hasDismissedTour() {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return true; // if localStorage is blocked, don't show the tour
  }
}

function dismissTour() {
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // ignore
  }
}

const STEPS = [
  {
    icon: ShieldCheck,
    kicker: 'Step 1 of 3',
    title: 'Your files never leave your browser',
    body:
      'Every tool here runs on your own device — no uploads, no servers, no accounts. You can turn off your Wi-Fi after the page loads and every tool still works.',
    hint: 'This matters for OCAP®, PHIPA, and TCPS 2 data that can\'t be sent to third-party services.',
  },
  {
    icon: Wand2,
    kicker: 'Step 2 of 3',
    title: `${ALL_TOOLS.length} tools, one workflow`,
    body:
      'Merge PDFs, strip metadata, de-identify research data, calculate storage needs, and more. Use Ctrl/⌘+K anywhere to jump to a tool, or drop a file onto the page and we\'ll route you to the right one.',
    hint: 'Recently used tools live on the home page so you can pick up where you left off.',
  },
  {
    icon: Telescope,
    kicker: 'Step 3 of 3',
    title: 'Check our work, and tell us what is missing',
    body:
      'Most tools have a "How this tool works" panel that explains what happens to your file and how to confirm it stays on your device. The Feedback button (top right) drafts an email to the research data management team, which you review and send yourself.',
    hint: 'Questions or requests? The "Request a Tool" link in the sidebar is always open.',
  },
];

export default function WelcomeTour({ onClose, onEnableUsageLog }) {
  const [step, setStep] = useState(0);
  const [logOptIn, setLogOptIn] = useState(false);
  const dialogRef = useRef(null);
  const nextRef = useRef(null);
  useModalFocus(dialogRef, { active: true, onClose: handleClose, initialFocusRef: nextRef });

  function handleClose() {
    dismissTour();
    if (logOptIn && onEnableUsageLog) onEnableUsageLog();
    onClose();
  }

  function handleNext() {
    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      handleClose();
    }
  }

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  return (
    <div className="welcome-tour-backdrop">
      <div
        ref={dialogRef}
        className="welcome-tour"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-tour-title"
        aria-describedby="welcome-tour-body"
      >
        <button
          type="button"
          className="welcome-tour-close"
          onClick={handleClose}
          aria-label="Skip tour"
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className="welcome-tour-icon" aria-hidden="true">
          <Icon size={32} strokeWidth={1.6} />
        </div>

        {/* Focus stays on Next while the text changes, so the new step is
            announced from this live region. */}
        <div aria-live="polite">
          <div className="welcome-tour-kicker">{current.kicker}</div>
          <h2 id="welcome-tour-title" className="welcome-tour-title">{current.title}</h2>
          <div id="welcome-tour-body">
            <p className="welcome-tour-body">{current.body}</p>
            <p className="welcome-tour-hint">{current.hint}</p>
          </div>
        </div>

        {isLast && (
          <label className="welcome-tour-optin">
            <input
              type="checkbox"
              checked={logOptIn}
              onChange={(e) => setLogOptIn(e.target.checked)}
            />
            <span>
              Help improve the toolkit: keep a local log of which tools I open. Stored only on this
              device; never transmitted until I choose to share it via Feedback.
            </span>
          </label>
        )}

        <div className="welcome-tour-dots" role="group" aria-label="Tour steps">
          {STEPS.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-current={i === step ? 'step' : undefined}
              aria-label={`Go to step ${i + 1}`}
              className={`welcome-tour-dot ${i === step ? 'welcome-tour-dot--active' : ''}`}
              onClick={() => setStep(i)}
            />
          ))}
        </div>

        <div className="welcome-tour-nav">
          {step > 0 ? (
            <button
              type="button"
              className="welcome-tour-btn welcome-tour-btn--ghost"
              onClick={() => setStep(step - 1)}
            >
              <ChevronLeft size={16} /> Back
            </button>
          ) : (
            <button
              type="button"
              className="welcome-tour-btn welcome-tour-btn--ghost"
              onClick={handleClose}
            >
              Skip
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            className="welcome-tour-btn welcome-tour-btn--primary"
            onClick={handleNext}
          >
            {isLast ? 'Get started' : 'Next'}
            {!isLast && <ChevronRight size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}
