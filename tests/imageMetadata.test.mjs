import test from 'node:test';
import assert from 'node:assert/strict';
import exifr from 'exifr';
import { findImageMetadata } from '../src/utils/imageMetadata.js';
import { stripJpegMetadata } from '../src/utils/jpegMetadata.js';
import { buildExifSegment, SAMPLE_PHOTO_EXIF } from '../src/utils/sampleFiles.js';
import { PHOTO, EXPECTED } from './jpeg-fixture.mjs';

const ascii = s => [...Buffer.from(s, 'latin1')];
const tiff = [...buildExifSegment(SAMPLE_PHOTO_EXIF)].slice(10); // after marker, length and "Exif\0\0"

const u32le = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
const u32be = n => u32le(n).reverse();
const riff = (type, data) => [...ascii(type), ...u32le(data.length), ...data, ...(data.length % 2 ? [0] : [])];
function webp(...chunks) {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32le(body.length), ...body]);
}
const chunk = (type, data) => [...u32be(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
const png = (...chunks) => new Uint8Array([0x89, ...ascii('PNG\r\n\x1a\n'), ...chunks.flat(), ...chunk('IEND', [])]);

test('JPEG: every kind of block is reported, and a stripped file reports none', () => {
  assert.deepEqual(findImageMetadata(PHOTO).blocks.sort(),
    ['Comment', 'EXIF', 'Extra data after the image', 'IPTC', 'Other application data', 'XMP']);
  assert.deepEqual(findImageMetadata(EXPECTED).blocks, []);
  assert.deepEqual(findImageMetadata(stripJpegMetadata(PHOTO).bytes).blocks, []);
});

test('WebP: EXIF and XMP are found, and the GPS position can be read', async () => {
  const file = webp(riff('VP8 ', [1, 2, 3]), riff('EXIF', tiff), riff('XMP ', ascii('<x/>')));
  const { blocks, exif } = findImageMetadata(file);
  assert.deepEqual(blocks.sort(), ['EXIF', 'XMP']);
  const gps = await exifr.parse(Buffer.from(exif), { gps: true });
  assert.ok(Math.abs(gps.latitude - 48.42) < 0.05, String(gps.latitude));
  assert.deepEqual(findImageMetadata(webp(riff('VP8 ', [1, 2, 3, 4]))).blocks, []);
});

test('WebP: an EXIF block that repeats the JPEG "Exif" prefix is still readable', async () => {
  const { exif } = findImageMetadata(webp(riff('EXIF', [...ascii('Exif\0\0'), ...tiff])));
  assert.equal((await exifr.parse(Buffer.from(exif))).Make !== undefined, true);
});

test('PNG: EXIF, text notes, XMP and the modification time are found', () => {
  const file = png(
    chunk('IHDR', new Array(13).fill(1)), chunk('tEXt', ascii('Author\0Jane')),
    chunk('iTXt', ascii('XML:com.adobe.xmp\0\0\0\0\0<x/>')), chunk('eXIf', tiff), chunk('tIME', [1, 2, 3, 4, 5, 6, 7]),
  );
  assert.deepEqual(findImageMetadata(file).blocks.sort(), ['EXIF', 'Modification time', 'Text notes', 'XMP']);
  assert.deepEqual(findImageMetadata(png(chunk('IHDR', new Array(13).fill(1)))).blocks, []);
});

test('other files and cut-off files report nothing instead of failing', () => {
  for (const bytes of [[], [0xff], ascii('BM????'), [...PHOTO.subarray(0, 30)], ascii('RIFF')]) {
    assert.ok(Array.isArray(findImageMetadata(new Uint8Array(bytes)).blocks));
  }
});
