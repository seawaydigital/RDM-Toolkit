import { useState, useEffect } from 'react';
import { Lock, Menu, HelpCircle, Search, MessageSquare } from 'lucide-react';
import SearchBar from '../ui/SearchBar';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

export default function Topbar({ onMenuToggle, showMenuButton, menuOpen, onLogoClick, isHome, currentPage, onNavigate, onOpenFeedback }) {
  const [searchOpen, setSearchOpen] = useState(false);

  // Global keyboard shortcut: Ctrl+K / Cmd+K
  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          {showMenuButton && (
            <button
              type="button"
              className="topbar-menu-btn"
              onClick={onMenuToggle}
              aria-label="Menu"
              aria-expanded={menuOpen}
              aria-controls="site-navigation"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          )}
          <a
            href="#"
            className="topbar-logo"
            aria-current={isHome ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onLogoClick(); }}
          >
            <span className="topbar-logo-mark">RDM</span> Toolkit
            <span className="visually-hidden"> home page</span>
          </a>
        </div>
        <div className="topbar-right">
          <button
            type="button"
            className="topbar-search-btn"
            onClick={() => setSearchOpen(true)}
            aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
            aria-haspopup="dialog"
            title={`Search tools, tasks and guides (${isMac ? '⌘' : 'Ctrl'}+K)`}
          >
            <Search size={16} aria-hidden="true" />
            <span className="topbar-search-label">Search</span>
            <span className="visually-hidden"> tools, tasks and guides</span>
            <kbd className="topbar-search-kbd" aria-hidden="true">{isMac ? '⌘K' : 'Ctrl+K'}</kbd>
          </button>
          <a
            href="#how-this-works"
            className={`topbar-htw-link ${currentPage === 'how-this-works' ? 'topbar-htw-link--active' : ''}`}
            aria-current={currentPage === 'how-this-works' ? 'page' : undefined}
          >
            <HelpCircle size={15} />
            How This Works
          </a>
          {onOpenFeedback && (
            <button
              type="button"
              className="topbar-feedback-btn"
              onClick={onOpenFeedback}
              aria-label="Feedback"
              aria-haspopup="dialog"
              title="Send feedback"
            >
              <MessageSquare size={15} />
              <span className="topbar-feedback-label">Feedback</span>
            </button>
          )}
          <span className="topbar-badge">
            <Lock size={14} />
            100% Browser-Based
          </span>
        </div>
      </header>

      <SearchBar
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
      />
    </>
  );
}
