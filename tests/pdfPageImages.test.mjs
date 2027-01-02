import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PDFDocument } from '@cantoo/pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { assertFullyDrawn, hasUndrawnContent, listPageImages, resolvePageImage, toRgba } from '../src/utils/pdfPageImages.js';

// 1×1 transparent PNG, drawn on every page so pdf.js stores it document-wide.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('finds an image by its size without waiting for its pixels, on every page', async () => {
  const doc = await PDFDocument.create();
  const png = await doc.embedPng(PNG);
  for (let i = 0; i < 4; i++) doc.addPage([200, 200]).drawImage(png, { x: 10, y: 10, width: 90, height: 90 });
  const pdf = await pdfjs.getDocument({ data: await doc.save() }).promise;
  for (let i = 1; i <= 4; i++) {
    const images = listPageImages(await (await pdf.getPage(i)).getOperatorList(), pdfjs.OPS);
    assert.deepEqual(images.map(({ width, height }) => [width, height]), [[1, 1]], `page ${i}`);
  }
  // From the third page on, pdf.js keeps the picture in the document-wide store.
  const page = await pdf.getPage(4);
  const [image] = listPageImages(await page.getOperatorList(), pdfjs.OPS);
  assert.match(image.id, /^g_/);
  const decoded = await resolvePageImage(page, image, 5000);
  assert.equal(decoded?.width, 1);
  await pdf.loadingTask.destroy();
});

test('an image that never decodes gives up instead of hanging', async () => {
  const page = { objs: { get() {} }, commonObjs: { get() {} } };
  assert.equal(await resolvePageImage(page, { id: 'img_p0_1' }, 20), null);
});

test('reads 1-bit, RGB and RGBA pixels, and refuses an unknown layout', () => {
  assert.deepEqual([...toRgba({ width: 2, height: 1, data: Uint8Array.of(0b01000000) })], [0, 0, 0, 255, 255, 255, 255, 255]);
  assert.deepEqual([...toRgba({ width: 1, height: 1, data: Uint8Array.of(1, 2, 3) })], [1, 2, 3, 255]);
  assert.deepEqual([...toRgba({ width: 1, height: 1, data: Uint8Array.of(1, 2, 3, 4) })], [1, 2, 3, 4]);
  assert.equal(toRgba({ width: 4, height: 4, data: new Uint8Array(5) }), null);
});

test('the tools use the operators pdf.js still has', () => {
  for (const op of ['paintImageXObject', 'paintImageXObjectRepeat', 'paintInlineImageXObject']) {
    assert.equal(typeof pdfjs.OPS[op], 'number', op);
  }
  for (const tool of ['CompressPDF', 'ExtractImagesFromPDF']) {
    assert.doesNotMatch(readFileSync(`src/tools/pdf/${tool}.jsx`, 'utf8'), /paintJpegImageXObject|\bobjs\.get\(/, tool);
  }
});

test('a page with a picture or font that failed is refused, not saved with a hole', () => {
  const page = (objs, commonObjs = []) => ({ pageNumber: 3, objs: new Map(objs), commonObjs: new Map(commonObjs) });
  assert.equal(hasUndrawnContent(page([['img_p0_1', { width: 1 }]], [['g_f1', {}]])), false);
  assert.equal(hasUndrawnContent(page([['img_p0_1', null]])), true);
  assert.equal(hasUndrawnContent(page([], [['g_f1', 'Error during font loading']])), true);
  assert.throws(() => assertFullyDrawn(page([['img_p0_1', null]])), (e) => /page 3/.test(e.userMessage));
});
