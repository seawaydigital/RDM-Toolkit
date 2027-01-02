import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, degrees } from '@cantoo/pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pageView, centredStart } from '../src/utils/pageView.js';

// pdf.js is the referee: it reports where text ends up on the page as shown.
async function whereTextLands({ rotate, crop, left, bottom, turn = 0, text = 'X', size = 12 }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([600, 800]);
  page.setRotation(degrees(rotate));
  if (crop) page.setCropBox(...crop);
  const view = pageView(page);
  const at = typeof left === 'function' ? left(view, font) : { left, bottom };
  page.drawText(text, { ...view.toPage(at.left, at.bottom), size, font, rotate: degrees(view.rotation + turn) });

  const shown = await pdfjs.getDocument({ data: await doc.save(), verbosity: 0 }).promise;
  const p = await shown.getPage(1);
  const viewport = p.getViewport({ scale: 1 });
  const item = (await p.getTextContent()).items.find(i => i.str === text);
  const m = pdfjs.Util.transform(viewport.transform, item.transform);
  return {
    view, viewport,
    left: m[4],
    bottom: viewport.height - m[5],
    angle: (Math.round((Math.atan2(-m[1], m[0]) * 180) / Math.PI) + 360) % 360,
  };
}

const near = (a, b) => Math.abs(a - b) < 0.01;

for (const rotate of [0, 90, 180, 270, -90, 450]) {
  for (const crop of [null, [50, 20, 400, 700], [-100, -100, 900, 1000]]) {
    test(`text lands where asked and reads upright: /Rotate ${rotate}, crop ${crop ?? 'none'}`, async () => {
      const r = await whereTextLands({ rotate, crop, left: 40, bottom: 30 });
      assert.ok(near(r.left, 40), `left ${r.left}`);
      assert.ok(near(r.bottom, 30), `bottom ${r.bottom}`);
      assert.equal(r.angle, 0);
      assert.ok(near(r.view.width, r.viewport.width) && near(r.view.height, r.viewport.height));
    });
  }
}

test('centredStart puts the middle of turned text on the middle of the page', async () => {
  for (const rotate of [0, 90]) {
    for (const turn of [0, 45, -45]) {
      const text = 'CONFIDENTIAL';
      const size = 40;
      let box;
      const r = await whereTextLands({
        rotate, turn, text, size,
        left: (view, font) => {
          box = { w: font.widthOfTextAtSize(text, size), h: size * 0.7 };
          return centredStart(view, box.w, box.h, turn);
        },
      });
      const rad = (turn * Math.PI) / 180;
      const midX = r.left + (box.w / 2) * Math.cos(rad) - (box.h / 2) * Math.sin(rad);
      const midY = r.bottom + (box.w / 2) * Math.sin(rad) + (box.h / 2) * Math.cos(rad);
      assert.ok(near(midX, r.viewport.width / 2) && near(midY, r.viewport.height / 2), `${rotate}/${turn}: ${midX},${midY}`);
    }
  }
});
