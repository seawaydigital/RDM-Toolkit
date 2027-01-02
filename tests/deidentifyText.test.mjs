import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIdentifiers, replaceIdentifiers } from '../src/utils/deidentifyText.js';

const found = text => detectIdentifiers(text).map(i => `${i.type}:${i.text}`);
const redact = text => replaceIdentifiers(text, detectIdentifiers(text), { coded: false }).text;

test('a nine-digit number is one item, and none of it survives', () => {
  assert.deepEqual(found('SIN 123456789 on file'), ['sin:123456789']);
  assert.equal(redact('SIN 123456789 on file'), 'SIN [REDACTED] on file');
  assert.equal(redact('a 123-456-789, b 807-555-0142.'), 'a [REDACTED], b [REDACTED].');
});

test('replacing overlapping matches leaves the surrounding text alone', () => {
  const text = 'Before https://example.org/jane.doe@example.org/2024-01-05 after';
  assert.equal(redact(text), 'Before [REDACTED] after');
});

test('names with accents, titles, initials and particles', () => {
  assert.deepEqual(found('we met Élise Côté today'), ['name:Élise Côté']);
  assert.deepEqual(found('then José García spoke'), ['name:José García']);
  assert.deepEqual(found('ask Dr. Smith about it'), ['name:Dr. Smith']);
  assert.deepEqual(found('with Anna van der Berg and'), ['name:Anna van der Berg']);
  assert.deepEqual(found('by Mary J. Watson in'), ['name:Mary J. Watson']);
  assert.deepEqual(found("for Sean O'Connor-Lee, who"), ["name:Sean O'Connor-Lee"]);
});

test('a name split across a wrapped line is found, and a name does not swallow the next line', () => {
  assert.deepEqual(found('spoke to Jane\nDoe yesterday'), ['name:Jane\nDoe']);
  assert.deepEqual(found('with Jane Doe\nDate unknown'), ['name:Jane Doe']);
  assert.deepEqual(found('with Jane Doe\n\nNotes'), ['name:Jane Doe']);
});

test('emails, phones, postal codes, IPs and dates', () => {
  assert.deepEqual(found('hélène@example.org'), ['email:hélène@example.org']);
  assert.deepEqual(found('call (807) 555-0142 or +44 20 7946 0958'), ['phone:(807) 555-0142', 'phone:+44 20 7946 0958']);
  assert.deepEqual(found('lives in p7b 5e1'), ['postalcode:p7b 5e1']);
  assert.deepEqual(found('from 192.168.0.12 at'), ['ip:192.168.0.12']);
  assert.deepEqual(found('born 1990-03-05, 5 mars 1990 or March 5, 1990'),
    ['date:1990-03-05', 'date:5 mars 1990', 'date:March 5, 1990']);
});

test('codes are consistent, typed and numbered in reading order', () => {
  const text = 'Jane Doe (jane@example.org) met Sam Lee. Then Jane Doe left.';
  const { text: out, pairs } = replaceIdentifiers(text, detectIdentifiers(text), { coded: true });
  assert.equal(out, 'Person-1 (Email-1) met Person-2. Then Person-1 left.');
  assert.deepEqual(pairs, [['Jane Doe', 'Person-1'], ['jane@example.org', 'Email-1'], ['Sam Lee', 'Person-2']]);
});

test('putting the key back restores the original text', () => {
  const text = 'Élise Côté, P7B 5E1, 123 456 789; Élise Côté again on 2024-01-05.';
  const { text: out, pairs } = replaceIdentifiers(text, detectIdentifiers(text), { coded: true });
  const back = [...pairs].reverse().reduce((t, [original, code]) => t.replaceAll(code, original), out);
  assert.equal(back, text);
});

test('only the chosen items are replaced', () => {
  const text = 'Thunder Bay, Jane Doe';
  const items = detectIdentifiers(text).filter(i => i.text !== 'Thunder Bay');
  assert.equal(replaceIdentifiers(text, items, { coded: false }).text, 'Thunder Bay, [REDACTED]');
});

test('ordinary prose and numbers are left alone', () => {
  assert.deepEqual(found('the mean was 12.5 (n = 340) in section 3.2.1'), []);
  assert.deepEqual(found('We asked participants about sleep.'), []);
});
