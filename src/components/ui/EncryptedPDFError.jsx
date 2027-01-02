import { Lock } from 'lucide-react';

export default function EncryptedPDFError({ onNavigate }) {
  return (
    <div className="error-card error-card--encrypted" role="alert">
      <div className="error-card-header">
        <Lock size={18} />
        <strong>This PDF is locked</strong>
      </div>
      <p className="error-card-message">
        It needs a password to open, or its owner has restricted editing. Use the{' '}
        <button
          className="error-card-link"
          onClick={() => onNavigate('remove-pdf-password')}
        >
          Remove PDF Password
        </button>{' '}
        tool first (you need the PDF's password), then come back with the unlocked copy.
      </p>
    </div>
  );
}
