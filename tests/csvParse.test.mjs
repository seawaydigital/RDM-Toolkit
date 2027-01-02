import test from 'node:test';
import assert from 'node:assert/strict';
import {
  csvToObjects, detectDelimiter, inexactJsonNumbers, jsonToCsv, parseDelimited,
} from '../src/utils/csvParse.js';

test('reads quoted separators, doubled quotes and line breaks inside a cell', () => {
  assert.deepEqual(
    parseDelimited('id,note\r\n1,"two\r\nlines, and ""quotes"""\r\n'),
    [['id', 'note'], ['1', 'two\r\nlines, and "quotes"']],
  );
});

test('finds the separator from the first row, ignoring quoted text', () => {
  assert.equal(detectDelimiter('a,b\n1;2;3;4,5'), ',');
  assert.equal(detectDelimiter('nom;âge\nÉlise;3,5'), ';');
  assert.equal(detectDelimiter('a\tb\n1,1\t2'), '\t');
  assert.equal(detectDelimiter('"x;y;z",b'), ',');
  assert.equal(detectDelimiter('one column only\n1'), ',');
});

test('a semicolon file keeps its decimal commas', () => {
  assert.deepEqual(parseDelimited('nom;note\nÉlise;3,5'), [['nom', 'note'], ['Élise', '3,5']]);
});

test('drops a byte-order mark and reads lone carriage returns', () => {
  assert.deepEqual(parseDelimited('\uFEFFa,b\r1,2\r'), [['a', 'b'], ['1', '2']]);
});

test('a quote in the middle of a cell is an ordinary character', () => {
  assert.deepEqual(parseDelimited('size,n\n5" pipe,2'), [['size', 'n'], ['5" pipe', '2']]);
});

test('refuses an unclosed quote', () => {
  assert.throws(() => parseDelimited('a,b\n1,"2'), /never closed/);
});

test('CSV to objects refuses input that would lose a value', () => {
  assert.deepEqual(csvToObjects('a,b\n1'), [{ a: '1', b: '' }]);
  assert.throws(() => csvToObjects('a,a\n1,2'), /"a" appears more than once/);
  assert.throws(() => csvToObjects('a,,\n1,2,3'), /have no name/);
  assert.throws(() => csvToObjects('a,b\n1,2,3'), /Row 2 has 3 cells/);
  assert.throws(() => csvToObjects('a,b'), /at least one data row/);
});

test('JSON to CSV keeps nested values and quotes what needs quoting', () => {
  assert.equal(
    jsonToCsv('[{"id":1,"tags":["x","y"]},{"id":2,"note":"a\\r\\nb","ok":false}]'),
    'id,tags,note,ok\n1,"[""x"",""y""]",,\n2,,"a\r\nb",false',
  );
  assert.throws(() => jsonToCsv('{"a":1}'), /must be a list/);
  assert.throws(() => jsonToCsv('[1]'), /must be an object/);
});

test('CSV and JSON round-trip', () => {
  const csv = 'id,note\n1,"a, ""b"""\n2,"line 1\nline 2"';
  assert.equal(jsonToCsv(JSON.stringify(csvToObjects(csv))), csv);
});

test('flags numbers JavaScript rounds, and only those', () => {
  assert.deepEqual(
    inexactJsonNumbers('{"a":12345678901234567890,"b":9007199254740993,"c":0.1,"d":1.50,"e":1e3,"f":"12345678901234567890","g":9007199254740992,"h":100000000000000000000}'),
    ['12345678901234567890', '9007199254740993'],
  );
});
