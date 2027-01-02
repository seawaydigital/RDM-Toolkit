import { useState, useCallback } from 'react';
import { PDFDocument } from '@cantoo/pdf-lib';
import InfoCard from '../../components/ui/InfoCard';
import DropZone from '../../components/ui/DropZone';
import ActionButton from '../../components/ui/ActionButton';
import ResultPanel from '../../components/ui/ResultPanel';
import ErrorCard from '../../components/ui/ErrorCard';
import { X } from 'lucide-react';
import { formatFileSize } from '../../utils/fileValidation';
import { buildOutputFilename } from '../../utils/filename';
import { stripImageMetadata } from '../../utils/imageUtils';
import { findImageMetadata } from '../../utils/imageMetadata';
import EncryptedPDFError from '../../components/ui/EncryptedPDFError';
import { findPdfIdentityCarriers, stripPdfIdentityMetadata } from '../../utils/pdfMetadata';

const ACCEPTED_MIMES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
];

const ACCEPTED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'];

const VALIDATION_CONFIG = {
  allowedMimes: ACCEPTED_MIMES,
  allowedExtensions: ACCEPTED_EXTENSIONS,
  warnSize: 50 * 1024 * 1024,
  blockSize: 200 * 1024 * 1024,
  label: 'PDF or image',
};

function getExtension(filename) {
  const parts = filename.split('.');
  return parts.length > 1 ? parts.pop().toLowerCase() : '';
}

function isPDF(file) {
  return file.type === 'application/pdf' || getExtension(file.name) === 'pdf';
}

function isImage(file) {
  return file.type.startsWith('image/') || ['jpg', 'jpeg', 'png'].includes(getExtension(file.name));
}

async function readPDFMetadata(bytes) {
  try {
    // updateMetadata: false — by default pdf-lib stamps its own Producer and a
    // fresh ModificationDate into the Info dictionary on load, which would make
    // the "After" table show values that are not actually in the file.
    const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    if (pdfDoc.isEncrypted) return { locked: true };
    const carriers = findPdfIdentityCarriers(pdfDoc);
    return {
      title: pdfDoc.getTitle() || '',
      author: pdfDoc.getAuthor() || '',
      subject: pdfDoc.getSubject() || '',
      creator: pdfDoc.getCreator() || '',
      producer: pdfDoc.getProducer() || '',
      keywords: pdfDoc.getKeywords() || '',
      creationDate: pdfDoc.getCreationDate()?.toISOString() || '',
      modificationDate: pdfDoc.getModificationDate()?.toISOString() || '',
      'hidden carriers': carriers.length ? carriers.join(', ') : '',
    };
  } catch {
    return null;
  }
}

async function readImageMetadata(blob) {
  const { blocks } = findImageMetadata(await blob.arrayBuffer());
  return { 'hidden data': blocks.join(', ') };
}

async function stripPDFMetadata(bytes) {
  const pdfDoc = await PDFDocument.load(bytes);
  const removed = stripPdfIdentityMetadata(pdfDoc);
  return { bytes: await pdfDoc.save(), removed };
}

function MetadataTable({ label, metadata }) {
  const entries = Object.entries(metadata).filter(([, v]) => v && v.length > 0);
  if (entries.length === 0) {
    return (
      <div className="metadata-table-section">
        <h2 className="metadata-table-label">{label}</h2>
        <p className="metadata-table-empty">No metadata found.</p>
      </div>
    );
  }
  return (
    <div className="metadata-table-section">
      <h2 className="metadata-table-label">{label}</h2>
      <table className="metadata-table" aria-label={label}>
        <tbody>
          {entries.map(([key, value]) => (
            <tr key={key}>
              <th scope="row" className="metadata-table-key">{key}</th>
              <td className="metadata-table-value">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function StripFileMetadata({ tool, navigateTo }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [beforeMetadata, setBeforeMetadata] = useState(null);
  const [result, setResult] = useState(null);
  const [locked, setLocked] = useState(false);

  const handleFileSelected = useCallback(async ([selectedFile]) => {
    setError(null);
    setResult(null);
    setBeforeMetadata(null);
    setLocked(false);

    try {
      if (isPDF(selectedFile)) {
        const bytes = await selectedFile.arrayBuffer();
        const meta = await readPDFMetadata(new Uint8Array(bytes));
        if (meta?.locked) {
          setLocked(true);
          return;
        }
        if (!meta) {
          setError('This PDF could not be read. It may be damaged.');
          return;
        }
        setBeforeMetadata(meta);
      } else if (isImage(selectedFile)) {
        setBeforeMetadata(await readImageMetadata(selectedFile));
      }
      setFile(selectedFile);
    } catch {
      setError('Failed to read the file. Please try a different file.');
    }
  }, []);

  const handleStrip = useCallback(async () => {
    if (!file) return;
    setLoading(true);
    setError(null);

    try {
      let blob;
      let ext;
      let removed = null;

      if (isPDF(file)) {
        const bytes = await file.arrayBuffer();
        const stripped = await stripPDFMetadata(new Uint8Array(bytes));
        removed = stripped.removed;
        blob = new Blob([stripped.bytes], { type: 'application/pdf' });
        ext = 'pdf';
      } else if (isImage(file)) {
        blob = await stripImageMetadata(file);
        ext = file.type === 'image/png' ? 'png' : 'jpg';
      } else {
        throw new Error('Unsupported file type.');
      }

      const url = URL.createObjectURL(blob);
      const filename = buildOutputFilename(file.name, 'metadata-stripped', ext);

      const afterMetadata = isPDF(file)
        ? await readPDFMetadata(new Uint8Array(await blob.arrayBuffer()))
        : await readImageMetadata(blob);

      setResult({
        filename,
        originalSize: file.size,
        resultSize: blob.size,
        downloadUrl: url,
        afterMetadata,
        removed,
      });
    } catch (e) {
      setError(e.message || 'Something went wrong while stripping metadata. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [file]);

  const handleRemoveFile = useCallback(() => {
    setFile(null);
    setError(null);
    setBeforeMetadata(null);
  }, []);

  const handleStartOver = useCallback(() => {
    if (result?.downloadUrl) {
      URL.revokeObjectURL(result.downloadUrl);
    }
    setFile(null);
    setResult(null);
    setError(null);
    setBeforeMetadata(null);
  }, [result]);

  if (result) {
    return (
      <div>
        <InfoCard description={tool.description} />

        <div className="metadata-comparison">
          {beforeMetadata && <MetadataTable label="Before (original)" metadata={beforeMetadata} />}
          {result.afterMetadata && <MetadataTable label="After (stripped)" metadata={result.afterMetadata} />}
          <div className="metadata-stripped-status">
            <span className="metadata-stripped-badge metadata-stripped-badge--success">Metadata stripped</span>
            {result.removed?.length > 0 && (
              <p className="metadata-stripped-note">Removed: {result.removed.join(', ')}.</p>
            )}
          </div>
        </div>

        <ResultPanel
          filename={result.filename}
          originalSize={result.originalSize}
          resultSize={result.resultSize}
          downloadUrl={result.downloadUrl}
          onStartOver={handleStartOver}
        />
      </div>
    );
  }

  return (
    <div>
      <InfoCard description={tool.description} />

      {error && <ErrorCard title="Error" message={error} />}
      {locked && <EncryptedPDFError onNavigate={navigateTo} />}

      {!file && (
        <DropZone
          accept=".pdf,.jpg,.jpeg,.png"
          validationConfig={VALIDATION_CONFIG}
          onFilesSelected={handleFileSelected}
          label="Drop a PDF or image file here"
        />
      )}

      {file && (
        <div className="strip-metadata-preview">
          <div className="strip-metadata-file-info">
            <p className="strip-metadata-file-name">{file.name}</p>
            <p className="strip-metadata-file-size">{formatFileSize(file.size)}</p>
            <p className="strip-metadata-file-type">
              {isPDF(file) ? 'PDF document' : 'Image file'}
            </p>
            <button className="tool-file-remove" onClick={handleRemoveFile} aria-label="Remove file">
              <X size={14} />
              Remove
            </button>
          </div>

          {beforeMetadata && <MetadataTable label="Current metadata" metadata={beforeMetadata} />}
        </div>
      )}

      {file && (
        <ActionButton
          label="Strip Metadata"
          onClick={handleStrip}
          loading={loading}
        />
      )}
    </div>
  );
}
