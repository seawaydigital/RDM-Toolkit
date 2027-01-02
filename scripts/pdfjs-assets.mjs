// The data files PDF.js reads at run time, beside its own code.
//
// Without them PDF.js does not fail: it leaves the picture or the text out and
// writes a console warning. Every black-and-white office scan (CCITT G4,
// JBIG2) and every JPEG 2000 image rendered as a blank page, so PDF to Images
// saved empty pages and PDF Redaction would have erased the scan on a redacted
// page. vite.config.js copies these into the build and serves them in dev;
// src/utils/pdfThumbnails.js tells PDF.js where they are.
//
// Left out on purpose:
//   - LiberationSans-*.ttf: GPL-licensed, and only used on a computer that has
//     no Arial, Helvetica or Liberation font of its own.
//   - quickjs-eval.*: runs scripts inside a PDF, which this site never does.
//   - *_nowasm_fallback.js: for browsers without WebAssembly. A page that
//     cannot be drawn in full is refused instead (pdfPageImages.js).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SOURCES = [
  { folder: 'wasm', keep: (name) => /^(jbig2|openjpeg|qcms_bg)\.wasm$/.test(name) },
  { folder: 'cmaps', keep: (name) => name.endsWith('.bcmap') },
  { folder: 'standard_fonts', keep: (name) => /^Foxit.*\.pfb$/.test(name) },
];

/** Licence files for the data above; printed in third-party-licenses.txt. */
export const PDFJS_ASSET_LICENCES = [
  'wasm/LICENSE_JBIG2', 'wasm/LICENSE_PDFJS_JBIG2',
  'wasm/LICENSE_OPENJPEG', 'wasm/LICENSE_PDFJS_OPENJPEG',
  'wasm/LICENSE_QCMS', 'wasm/LICENSE_PDFJS_QCMS',
  'cmaps/LICENSE', 'standard_fonts/LICENSE_FOXIT',
];

/** → [{ fileName: 'pdfjs/<version>/wasm/jbig2.wasm', read() }]. The version keeps an old page off new files. */
export function pdfjsAssets(root) {
  const dir = join(root, 'node_modules/pdfjs-dist');
  const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return SOURCES.flatMap(({ folder, keep }) => {
    const names = readdirSync(join(dir, folder)).filter(keep);
    if (names.length === 0) throw new Error(`pdfjs-dist ${version} has no files the site needs in ${folder}/. See scripts/pdfjs-assets.mjs.`);
    return names.map((name) => ({
      fileName: `pdfjs/${version}/${folder}/${name}`,
      read: () => readFileSync(join(dir, folder, name)),
    }));
  });
}
