import { useState, useEffect, useCallback, useRef, Suspense, lazy, Component } from 'react';
import Topbar from './components/layout/Topbar';
import Sidebar from './components/layout/Sidebar';
import MainContent from './components/layout/MainContent';
import HomePage from './components/home/HomePage';
import HowThisWorks from './components/pages/HowThisWorks';
import RequestATool from './components/pages/RequestATool';
import DataClassification from './components/pages/DataClassification';
import StorageCalculator from './components/pages/StorageCalculator';
import TriAgencyPolicy from './components/pages/TriAgencyPolicy';
import DRACServices from './components/pages/DRACServices';
import AcrobatAlternative from './components/pages/AcrobatAlternative';
import LakeheadDataverse from './components/pages/LakeheadDataverse';
import GrantsAndIdentifiers from './components/pages/GrantsAndIdentifiers';
import AccessibilityStatement from './components/pages/AccessibilityStatement';
import PrivacyStatement from './components/pages/PrivacyStatement';
import TermsOfUse from './components/pages/TermsOfUse';
import SiteFooter from './components/layout/SiteFooter';
import Tasks from './components/pages/Tasks';
import ThesisAndDissertation from './components/pages/ThesisAndDissertation';
import Glossary from './components/pages/Glossary';
import RelatedTools from './components/ui/RelatedTools';
import HowItWorks from './components/ui/HowItWorks';
import ToolCaveats, { ToolDisambiguation } from './components/ui/ToolCaveats';
import WorkflowBar from './components/ui/WorkflowBar';
import ContentReviewed, { OPEN_FEEDBACK_EVENT } from './components/ui/ContentReviewed';
import ToolSkeleton from './components/ui/ToolSkeleton';
import FeedbackModal from './components/ui/FeedbackModal';
import WelcomeTour, { hasDismissedTour } from './components/ui/WelcomeTour';
import { ALL_TOOLS } from './data/toolRegistry';
import { PAGE_IDS, getPageMeta } from './data/pages';
import { getReviewDate } from './data/contentReview';
import { getTaskFromParams } from './data/workflows';
import { parseHash } from './utils/route';
import { useRecentTools } from './hooks/useRecentTools';
import { usePreferences } from './hooks/usePreferences';
import { useUsageLog } from './hooks/useUsageLog';
import { setDroppedFiles, hasPendingDroppedFiles, discardDroppedFilesUnlessFor, DROPPED_FILES_EVENT } from './utils/droppedFile';
import { ANNOUNCE_EVENT } from './utils/announce';

// Map file extensions to tool IDs for global drop routing
const EXT_TO_TOOL = {
  pdf: 'compress-pdf',
  jpg: 'compress-image',
  jpeg: 'compress-image',
  png: 'compress-image',
  webp: 'compress-image',
  zip: 'extract-zip',
  csv: 'csv-encoding-fixer',
  json: 'json-formatter',
  md: 'markdown-preview',
};

const PDF_TOOLS = [
  'merge-pdfs', 'split-pdf', 'compress-pdf', 'rotate-pages', 'reorder-pages',
  'add-page-numbers', 'sign-pdf', 'password-protect-pdf', 'remove-pdf-password',
  'extract-images-from-pdf', 'pdf-watermark', 'pdf-redaction', 'pdf-page-delete', 'pdf-to-images', 'add-cover-page',
  'pdf-page-inspector', 'fillable-pdf-form', 'strip-file-metadata', 'to-markdown',
];
const IMAGE_TOOLS = [
  'compress-image', 'resize-image', 'image-cropper', 'convert-image-format', 'strip-image-metadata', 'image-to-pdf',
];
const ANY_FILE_TOOLS = new Set([
  'create-zip', 'file-size-analyser', 'sha256-hasher', 'checksum-verifier', 'magic-byte-checker', 'encoding-detector',
]);

// Tools that stay open when a file of this type is dropped anywhere on the
// page. Any other drop opens the tool in EXT_TO_TOOL.
const STAY_ON = {
  pdf: new Set(PDF_TOOLS),
  jpg: new Set([...IMAGE_TOOLS, 'strip-file-metadata']),
  jpeg: new Set([...IMAGE_TOOLS, 'strip-file-metadata']),
  png: new Set([...IMAGE_TOOLS, 'strip-file-metadata']),
  webp: new Set(IMAGE_TOOLS),
  csv: new Set(['csv-encoding-fixer', 'csv-json-converter', 'data-anonymizer', 'to-markdown']),
  json: new Set(['json-formatter', 'csv-json-converter', 'to-markdown']),
  md: new Set(['markdown-preview', 'to-markdown']),
};

// Lazy-loaded tool components — Phase 2+ will populate these
const toolComponents = {
  // PDF Tools
  'merge-pdfs': lazy(() => import('./tools/pdf/MergePDFs.jsx')),
  'split-pdf': lazy(() => import('./tools/pdf/SplitPDF.jsx')),
  'compress-pdf': lazy(() => import('./tools/pdf/CompressPDF.jsx')),
  'rotate-pages': lazy(() => import('./tools/pdf/RotatePages.jsx')),
  'reorder-pages': lazy(() => import('./tools/pdf/ReorderPages.jsx')),
  'add-page-numbers': lazy(() => import('./tools/pdf/AddPageNumbers.jsx')),
  'sign-pdf': lazy(() => import('./tools/pdf/SignPDF.jsx')),
  'password-protect-pdf': lazy(() => import('./tools/pdf/PasswordProtectPDF.jsx')),
  'remove-pdf-password': lazy(() => import('./tools/pdf/RemovePDFPassword.jsx')),
  'extract-images-from-pdf': lazy(() => import('./tools/pdf/ExtractImagesFromPDF.jsx')),
  'pdf-watermark': lazy(() => import('./tools/pdf/PDFWatermark.jsx')),
  'pdf-redaction': lazy(() => import('./tools/pdf/PDFRedaction.jsx')),
  'pdf-page-delete': lazy(() => import('./tools/pdf/PDFPageDelete.jsx')),
  'pdf-to-images': lazy(() => import('./tools/pdf/PDFToImages.jsx')),
  'add-cover-page': lazy(() => import('./tools/pdf/AddCoverPage.jsx')),
  'pdf-page-inspector': lazy(() => import('./tools/pdf/PdfPageInspector.jsx')),
  'fillable-pdf-form': lazy(() => import('./tools/pdf/FillablePDFForm.jsx')),
  // Image Tools
  'compress-image': lazy(() => import('./tools/images/CompressImage.jsx')),
  'convert-image-format': lazy(() => import('./tools/images/ConvertImageFormat.jsx')),
  'resize-image': lazy(() => import('./tools/images/ResizeImage.jsx')),
  'strip-image-metadata': lazy(() => import('./tools/images/StripImageMetadata.jsx')),
  'image-to-pdf': lazy(() => import('./tools/images/ImageToPDF.jsx')),
  'image-cropper': lazy(() => import('./tools/images/ImageCropper.jsx')),
  // Archive Tools
  'create-zip': lazy(() => import('./tools/archives/CreateZIP.jsx')),
  'extract-zip': lazy(() => import('./tools/archives/ExtractZIP.jsx')),
  'file-size-analyser': lazy(() => import('./tools/archives/FileSizeAnalyser.jsx')),
  // Text & Data Tools
  'word-counter': lazy(() => import('./tools/text/WordCounter.jsx')),
  'find-replace': lazy(() => import('./tools/text/FindReplace.jsx')),
  'remove-duplicate-lines': lazy(() => import('./tools/text/RemoveDuplicateLines.jsx')),
  'text-diff': lazy(() => import('./tools/text/TextDiff.jsx')),
  'csv-diff': lazy(() => import('./tools/text/CSVDiff.jsx')),
  'json-formatter': lazy(() => import('./tools/text/JSONFormatter.jsx')),
  'csv-json-converter': lazy(() => import('./tools/text/CSVJSONConverter.jsx')),
  'csv-encoding-fixer': lazy(() => import('./tools/text/CSVEncodingFixer.jsx')),
  'markdown-preview': lazy(() => import('./tools/text/MarkdownPreview.jsx')),
  'whitespace-cleaner': lazy(() => import('./tools/text/WhitespaceCleaner.jsx')),
  'bibtex-formatter': lazy(() => import('./tools/text/BibTeXFormatter.jsx')),
  'to-markdown': lazy(() => import('./tools/text/FileToMarkdown.jsx')),
  'data-anonymizer': lazy(() => import('./tools/research/DataAnonymizer.jsx')),
  // Privacy & Security Tools
  'strip-file-metadata': lazy(() => import('./tools/privacy/StripFileMetadata.jsx')),
  'sha256-hasher': lazy(() => import('./tools/privacy/SHA256Hasher.jsx')),
  'magic-byte-checker': lazy(() => import('./tools/privacy/MagicByteChecker.jsx')),
  'encrypt-decrypt-text': lazy(() => import('./tools/privacy/EncryptDecryptText.jsx')),
  'password-generator': lazy(() => import('./tools/privacy/PasswordGenerator.jsx')),
  'checksum-verifier': lazy(() => import('./tools/privacy/ChecksumVerifier.jsx')),
  'encoding-detector': lazy(() => import('./tools/privacy/EncodingDetector.jsx')),
};

const TOOL_IDS = new Set(ALL_TOOLS.map(t => t.id));

const focusMain = () =>
  document.getElementById('main-content')?.focus({ preventScroll: true });

// Parses "#<tool or page>?<params>". Task progress (?task=…&step=…) is
// validated here so components can trust route.task.
function getRouteFromHash() {
  const route = parseHash(window.location.hash, { pages: PAGE_IDS, toolIds: TOOL_IDS });
  return { ...route, task: getTaskFromParams(route.params) };
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    if (this.props.onError) {
      this.props.onError(error, info);
    }
  }
  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.state.error);
    }
    return this.props.children;
  }
}

function classifyError(error) {
  if (!error) return 'unknown';
  const msg = (error.message || '').toLowerCase();
  const name = (error.name || '').toLowerCase();
  if (!navigator.onLine) return 'offline';
  if (msg.includes('failed to fetch dynamically imported module') || msg.includes('loading chunk') || msg.includes('importing a module script failed')) {
    return 'chunk-load';
  }
  if (name === 'quotaexceedederror' || msg.includes('quotaexceeded')) return 'storage-full';
  if (msg.includes('out of memory') || name === 'rangeerror') return 'out-of-memory';
  return 'unknown';
}

function errorCopyFor(category) {
  switch (category) {
    case 'offline':
      return {
        headline: "You're offline and this tool isn't cached yet",
        explanation: "This tool's code hasn't been downloaded to your device yet. Connect to the internet, reload the page once, and every tool will work offline from then on.",
      };
    case 'chunk-load':
      return {
        headline: "Couldn't load this tool's code",
        explanation: "This usually happens after the site is updated — your browser is holding on to an older version. A hard refresh (Ctrl+Shift+R or ⌘+Shift+R) almost always fixes it.",
      };
    case 'storage-full':
      return {
        headline: 'Your browser is out of storage space',
        explanation: 'This tool tried to save something locally but your browser storage is full. Clearing other site data or using a fresh browser profile will help.',
      };
    case 'out-of-memory':
      return {
        headline: 'The file is too large for your browser to handle',
        explanation: "Try a smaller file, or split it first. Large PDFs (200+ pages) and very high-resolution images can push past your browser's memory limit.",
      };
    default:
      return {
        headline: 'This tool ran into an error',
        explanation: "Your files are still safe — nothing left your browser. Try again, and if the error keeps happening, tell us what you were doing so we can fix it.",
      };
  }
}

function ToolErrorFallback({ onReset, onReportProblem, error }) {
  const [showDetail, setShowDetail] = useState(false);
  const category = classifyError(error);
  const { headline, explanation } = errorCopyFor(category);

  return (
    <div className="error-card error-card--tool" role="alert">
      <div className="error-card-header">
        <strong>{headline}</strong>
      </div>
      <p className="error-card-message">{explanation}</p>

      {error && (
        <div className="error-card-detail">
          <button
            type="button"
            onClick={() => setShowDetail(v => !v)}
            aria-expanded={showDetail}
            className="error-card-detail-toggle"
          >
            {showDetail ? 'Hide technical details' : 'Show technical details'}
          </button>
          {showDetail && (
            <pre className="error-card-detail-pre">
              {error.message}{error.stack ? `\n\n${error.stack}` : ''}
            </pre>
          )}
        </div>
      )}

      <div className="error-card-actions">
        <button className="action-button error-card-action-primary" onClick={onReset}>
          Try Again
        </button>
        {category === 'chunk-load' && (
          <button
            type="button"
            className="action-button action-button--secondary"
            onClick={() => window.location.reload()}
          >
            Hard refresh
          </button>
        )}
        {onReportProblem && (
          <button
            type="button"
            className="error-card-report-btn"
            onClick={() => onReportProblem(error)}
          >
            Report this problem
          </button>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState(getRouteFromHash);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [errorResetKey, setErrorResetKey] = useState(0);
  const [globalDropActive, setGlobalDropActive] = useState(false);
  const [toolInstanceKey, setToolInstanceKey] = useState(0);
  const [feedbackContext, setFeedbackContext] = useState(null);
  const [tourOpen, setTourOpen] = useState(() => !hasDismissedTour());
  const [routeAnnouncement, setRouteAnnouncement] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const dragCounterRef = useRef(0);
  const { addRecentTool } = useRecentTools();
  const { logEvent, grantConsent, exportLog } = useUsageLog();
  const [prefs, setPref] = usePreferences();

  const currentToolId = route.toolId;
  const currentPage = route.page;

  const buildFeedbackContext = useCallback((error) => ({
    toolId: currentToolId,
    page: currentPage,
    url: window.location.href,
    userAgent: navigator.userAgent,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    online: navigator.onLine,
    errorMessage: error?.message || null,
    errorStack: error?.stack || null,
  }), [currentToolId, currentPage]);

  const openFeedback = useCallback((error) => {
    setFeedbackContext(buildFeedbackContext(error));
  }, [buildFeedbackContext]);

  const closeFeedback = useCallback(() => setFeedbackContext(null), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  // "Tell us" on a page's content-review line opens the feedback dialog.
  useEffect(() => {
    function onOpenFeedback() { openFeedback(null); }
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpenFeedback);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpenFeedback);
  }, [openFeedback]);

  const handleToolError = useCallback((error) => {
    logEvent('tool_error', {
      toolId: currentToolId,
      name: error?.name || 'Error',
      message: (error?.message || '').slice(0, 200),
    });
  }, [currentToolId, logEvent]);

  const handleTourClose = useCallback(() => setTourOpen(false), []);

  useEffect(() => {
    function onHashChange() {
      const newRoute = getRouteFromHash();
      discardDroppedFilesUnlessFor(newRoute.toolId);
      // A new route opens at the top. <main> is the scroll container, so
      // without this a footer link opens the next page at its bottom. Pages
      // that jump to an anchor (glossary ?term=) do so after they render.
      document.getElementById('main-content')?.scrollTo(0, 0);
      // Move focus with the page, as a full page load would. Otherwise a link
      // inside the old page takes focus with it when it unmounts, and a link in
      // the sidebar leaves the reader in the sidebar (WCAG 2.4.3).
      focusMain();
      setRoute(newRoute);
      setErrorResetKey(k => k + 1);
      // Track recently used tools on every navigation (sidebar clicks, hash changes, etc.)
      if (newRoute.toolId) {
        addRecentTool(newRoute.toolId);
        logEvent('tool_open', { toolId: newRoute.toolId });
      } else if (newRoute.page) {
        logEvent('page_open', { page: newRoute.page });
      }
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [addRecentTool, logEvent]);

  // WCAG 2.4.2 / 4.1.3 — update the tab title and announce hash-route changes
  // to screen readers via the polite live region rendered below the skip link.
  useEffect(() => {
    const tool = route.toolId ? ALL_TOOLS.find(t => t.id === route.toolId) : null;
    const title = tool ? tool.name : (route.page ? getPageMeta(route.page)?.title : null);
    document.title = title
      ? `${title} — RDM Toolkit`
      : 'RDM Toolkit — Research Data Management Tools';
    setRouteAnnouncement(`${title || 'Home'}, page loaded`);
  }, [route]);

  // Messages from tools ("file.pdf is ready to download") — see utils/announce.
  // A trailing no-break space alternates so that the same message twice in a
  // row is still a change, and is read again.
  useEffect(() => {
    function onAnnounce(e) {
      setAnnouncement(prev => (prev === e.detail ? `${e.detail}\u00A0` : e.detail));
    }
    window.addEventListener(ANNOUNCE_EVENT, onAnnounce);
    return () => window.removeEventListener(ANNOUNCE_EVENT, onAnnounce);
  }, []);

  useEffect(() => {
    function onResize() {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) setSidebarOpen(false);
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Lock body scroll when sidebar is open on mobile
  useEffect(() => {
    if (isMobile && sidebarOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }
  }, [isMobile, sidebarOpen]);

  // Task 4a — Global drag overlay visibility.
  //
  // Bound on `window` in the CAPTURE phase, which runs before the event reaches
  // its target. A tool's own drop target stops propagation of its drag events —
  // DropZone does, so that Task 4b does not re-route a drop the tool has already
  // handled — and in the bubble phase that also swallowed the drop/dragleave the
  // overlay needs to dismiss itself, stranding it on screen over the whole app.
  useEffect(() => {
    function onDragEnter() {
      dragCounterRef.current += 1;
      if (dragCounterRef.current === 1) {
        setGlobalDropActive(true);
      }
    }

    function onDragLeave() {
      dragCounterRef.current -= 1;
      if (dragCounterRef.current <= 0) {
        dragCounterRef.current = 0;
        setGlobalDropActive(false);
      }
    }

    function onDragFinished() {
      dragCounterRef.current = 0;
      setGlobalDropActive(false);
    }

    window.addEventListener('dragenter', onDragEnter, true);
    window.addEventListener('dragleave', onDragLeave, true);
    window.addEventListener('drop', onDragFinished, true);
    window.addEventListener('dragend', onDragFinished, true);

    return () => {
      window.removeEventListener('dragenter', onDragEnter, true);
      window.removeEventListener('dragleave', onDragLeave, true);
      window.removeEventListener('drop', onDragFinished, true);
      window.removeEventListener('dragend', onDragFinished, true);
    };
  }, []);

  // Task 4b — Global drop routing: a file dropped anywhere outside a tool's own
  // drop zone opens the tool that handles that file type. Stays on the bubble
  // phase, where a tool's stopPropagation() correctly means "already handled".
  useEffect(() => {
    function allowDrop(e) {
      e.preventDefault();
    }

    function onDrop(e) {
      e.preventDefault();

      const files = e.dataTransfer.files;
      if (!files || files.length === 0) return;

      const file = files[0];
      const ext = file.name.split('.').pop().toLowerCase();
      let targetToolId = EXT_TO_TOOL[ext] || 'file-size-analyser';

      if (ANY_FILE_TOOLS.has(currentToolId) || STAY_ON[ext]?.has(currentToolId)) {
        targetToolId = currentToolId;
      }

      setDroppedFiles(Array.from(files), targetToolId);

      if (targetToolId === currentToolId) {
        // Already on the target tool: the hash does not change, so nothing
        // remounts to collect the files — hand them to the open tool directly.
        window.dispatchEvent(new CustomEvent(DROPPED_FILES_EVENT));

        if (hasPendingDroppedFiles()) {
          // Nothing took them: most tools swap their drop zone out for an
          // editor once a file is loaded, so no listener was mounted.
          // Remount the tool so it starts over on the dropped file —
          // otherwise the drop looks like it did nothing, and the file would
          // be silently loaded by whichever tool is opened next.
          setToolInstanceKey(key => key + 1);
        }
      } else {
        window.location.hash = targetToolId;
      }
    }

    document.body.addEventListener('dragenter', allowDrop);
    document.body.addEventListener('dragover', allowDrop);
    document.body.addEventListener('drop', onDrop);

    return () => {
      document.body.removeEventListener('dragenter', allowDrop);
      document.body.removeEventListener('dragover', allowDrop);
      document.body.removeEventListener('drop', onDrop);
    };
  }, [currentToolId]);

  // Accepts a tool id, a page hash, or either with params
  // ('merge-pdfs?task=reb-package&step=1').
  const navigateTo = useCallback((target) => {
    window.location.hash = target;
    // Track recently used tools (pages like 'how-this-works' are not tool IDs)
    const path = target.split('?')[0];
    if (TOOL_IDS.has(path)) addRecentTool(path);
  }, [addRecentTool]);

  const goHome = useCallback(() => {
    window.location.hash = '';
    setRoute({ page: null, toolId: null });
  }, []);

  const currentTool = currentToolId ? ALL_TOOLS.find(t => t.id === currentToolId) : null;
  const ToolComponent = currentToolId ? toolComponents[currentToolId] : null;

  return (
    <div className="app-layout">
      {/* The click is handled here: the hash is the router, so letting the
          browser follow #main-content would open the home page instead. */}
      <a
        href="#main-content"
        className="skip-to-content"
        onClick={(e) => { e.preventDefault(); focusMain(); }}
      >
        Skip to main content
      </a>
      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden" id="route-announcer">
        {routeAnnouncement}
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden" id="tool-announcer">
        {announcement}
      </div>
      <Topbar
        onMenuToggle={() => setSidebarOpen(prev => !prev)}
        showMenuButton={isMobile}
        menuOpen={isMobile && sidebarOpen}
        onLogoClick={goHome}
        isHome={!currentToolId && !currentPage}
        currentPage={currentPage}
        onNavigate={navigateTo}
        onOpenFeedback={() => openFeedback(null)}
      />
      <div className="app-body">
        <Sidebar
          currentToolId={currentToolId}
          currentPage={currentPage}
          activeTask={route.task}
          browseMode={prefs.browseMode}
          onBrowseModeChange={mode => setPref('browseMode', mode)}
          onNavigate={navigateTo}
          isOpen={isMobile ? sidebarOpen : true}
          isDrawer={isMobile}
          onClose={closeSidebar}
        />
        <MainContent inert={isMobile && sidebarOpen}>
          {route.task && (
            <div className="workflow-bar-wrap">
              <WorkflowBar
                task={route.task}
                currentPath={currentToolId || currentPage}
                onNavigate={navigateTo}
              />
            </div>
          )}
          {!currentToolId && !currentPage && <HomePage onNavigate={navigateTo} />}
          {currentPage === 'tasks' && <Tasks onNavigate={navigateTo} />}
          {currentPage === 'thesis' && <ThesisAndDissertation onNavigate={navigateTo} />}
          {currentPage === 'glossary' && <Glossary term={route.params.term} />}
          {currentPage === 'how-this-works' && <HowThisWorks />}
          {currentPage === 'request-a-tool' && <RequestATool />}
          {currentPage === 'data-classification' && <DataClassification />}
          {currentPage === 'storage-calculator' && <StorageCalculator />}
          {currentPage === 'tri-agency-policy' && <TriAgencyPolicy />}
          {currentPage === 'drac-services' && <DRACServices />}
          {currentPage === 'acrobat-alternative' && <AcrobatAlternative />}
          {currentPage === 'lakehead-dataverse' && <LakeheadDataverse />}
          {currentPage === 'grants-identifiers' && <GrantsAndIdentifiers />}
          {currentPage === 'accessibility' && <AccessibilityStatement />}
          {currentPage === 'privacy' && <PrivacyStatement />}
          {currentPage === 'terms' && <TermsOfUse />}
          {currentPage && getReviewDate(currentPage) && (
            <div className="content-reviewed-wrap">
              <ContentReviewed page={currentPage} />
            </div>
          )}
          {currentToolId && ToolComponent && (
            <ErrorBoundary
              resetKey={errorResetKey}
              onError={handleToolError}
              fallback={(err) => (
                <ToolErrorFallback
                  onReset={() => setErrorResetKey(k => k + 1)}
                  onReportProblem={openFeedback}
                  error={err}
                />
              )}
            >
              <Suspense fallback={<ToolSkeleton />}>
                <div className="tool-page">
                  <header className="tool-header">
                    {currentTool?.categoryLabel && (
                      <div className="tool-header-kicker">
                        <span className="tool-header-emoji" aria-hidden="true">{currentTool.categoryEmoji}</span>
                        {currentTool.categoryLabel}
                      </div>
                    )}
                    <h1 className="tool-title">{currentTool?.name}</h1>
                    {currentTool?.description && (
                      <p className="tool-header-lede">{currentTool.description}</p>
                    )}
                  </header>
                  <ToolDisambiguation toolId={currentToolId} />
                  <ToolCaveats toolId={currentToolId} />
                  <ToolComponent
                    key={toolInstanceKey}
                    tool={currentTool}
                    navigateTo={navigateTo}
                  />
                  <HowItWorks toolId={currentToolId} />
                  <RelatedTools toolId={currentToolId} onNavigate={navigateTo} />
                </div>
              </Suspense>
            </ErrorBoundary>
          )}
          {currentToolId && !ToolComponent && (
            <div className="tool-page">
              <header className="tool-header">
                {currentTool?.categoryLabel && (
                  <div className="tool-header-kicker">
                    <span className="tool-header-emoji" aria-hidden="true">{currentTool.categoryEmoji}</span>
                    {currentTool.categoryLabel}
                  </div>
                )}
                <h1 className="tool-title">{currentTool?.name || 'Unknown Tool'}</h1>
              </header>
              <div className="tool-placeholder">
                <p className="tool-placeholder-text">This tool is coming soon.</p>
              </div>
            </div>
          )}
          <SiteFooter currentPage={currentPage} />
        </MainContent>
      </div>

      {/* Task 4 — Global file drop overlay */}
      {globalDropActive && (
        <div className="global-drop-overlay" aria-hidden="true">
          <div className="global-drop-inner">
            <span className="global-drop-icon">&#128229;</span>
            <p className="global-drop-message">
              Drop your file to get started &mdash; we&apos;ll take you to the right tool
            </p>
          </div>
        </div>
      )}

      <FeedbackModal
        isOpen={feedbackContext !== null}
        onClose={closeFeedback}
        context={feedbackContext || {}}
        log={exportLog()}
      />

      {tourOpen && (
        <WelcomeTour
          onClose={handleTourClose}
          onEnableUsageLog={grantConsent}
        />
      )}
    </div>
  );
}
