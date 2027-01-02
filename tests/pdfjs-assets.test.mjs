import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PDFJS_ASSET_LICENCES, pdfjsAssets } from '../scripts/pdfjs-assets.mjs';
import { collectLicences } from '../scripts/third-party-licenses.mjs';

const root = process.cwd();
const names = pdfjsAssets(root).map((file) => file.fileName);

test('the scan decoders, character maps and symbol fonts are shipped', () => {
  for (const wanted of ['wasm/jbig2.wasm', 'wasm/openjpeg.wasm', 'cmaps/UniGB-UCS2-H.bcmap', 'standard_fonts/FoxitDingbats.pfb']) {
    assert.ok(names.some((name) => name.endsWith(`/${wanted}`)), wanted);
  }
  assert.ok(names.every((name) => !/Liberation|quickjs|LICENSE/.test(name)));
});

test('their addresses match the ones the app asks PDF.js to use', () => {
  const { version } = JSON.parse(readFileSync('node_modules/pdfjs-dist/package.json', 'utf8'));
  const source = readFileSync('src/utils/pdfThumbnails.js', 'utf8');
  assert.match(source, /pdfjs\/\$\{pdfjsLib\.version\}\//);
  for (const folder of ['wasm', 'cmaps', 'standard_fonts']) {
    assert.ok(source.includes(`\${files}${folder}/`), folder);
    assert.ok(names.some((name) => name.startsWith(`pdfjs/${version}/${folder}/`)), folder);
  }
  assert.equal((readFileSync('src/tools/text/FileToMarkdown.jsx', 'utf8').match(/getDocument\(/g) ?? []).length, 0);
});

test('their licence texts are in the licences file', () => {
  const { text } = collectLicences({ root });
  for (const file of PDFJS_ASSET_LICENCES) assert.ok(text.includes(`[${file}]`), file);
});
