import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../src/utils/markdown.js';

const html = (md, options) => renderMarkdown(md, options);

test('a fenced code block keeps its lines, marks and blank lines exactly', () => {
  const md = '```r\nmy_var <- a * b * c\n\n- not a list\n# not a heading\n```\nafter';
  assert.equal(html(md),
    '<pre><code>my_var &lt;- a * b * c\n\n- not a list\n# not a heading</code></pre>\n<p>after</p>');
});

test('underscores and asterisks inside words, code and links are left alone', () => {
  assert.equal(html('the file_name_v2 column'), '<p>the file_name_v2 column</p>');
  assert.equal(html('run `a_b_c * d * e` now'), '<p>run <code>a_b_c * d * e</code> now</p>');
  assert.equal(html('[a_b_c](https://example.org/a_b_c)'), '<p><a href="https://example.org/a_b_c">a_b_c</a></p>');
});

test('emphasis, strong, strike and escapes', () => {
  assert.equal(html('**bold** and *it* and _it_ and ~~no~~ and ***both***'),
    '<p><strong>bold</strong> and <em>it</em> and <em>it</em> and <del>no</del> and <strong><em>both</em></strong></p>');
  assert.equal(html('\\*literal\\*'), '<p>*literal*</p>');
  assert.equal(html('2 * 3 * 4'), '<p>2 * 3 * 4</p>');
});

test('lines of one paragraph stay together; a blank line starts a new one', () => {
  assert.equal(html('one\ntwo\n\nthree'), '<p>one\ntwo</p>\n<p>three</p>');
  assert.equal(html('one  \ntwo'), '<p>one<br/>two</p>');
});

test('nested and ordered lists', () => {
  assert.equal(html('- a\n  - b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
  assert.equal(html('1. a\n2. b'), '<ol><li>a</li><li>b</li></ol>');
});

test('tables, with an escaped pipe and a short row', () => {
  assert.equal(html('| A | B |\n| --- | --- |\n| 1\\|2 | x |\n| 3 |'),
    '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1|2</td><td>x</td></tr><tr><td>3</td><td></td></tr></tbody></table>');
});

test('headings can be lowered so a preview adds no second h1', () => {
  assert.equal(html('# Title\n###### Deep'), '<h1>Title</h1>\n<h6>Deep</h6>');
  assert.equal(html('# Title', { headingOffset: 1 }), '<h2 data-level="1">Title</h2>');
});

test('quotes, rules and attribute escaping', () => {
  assert.equal(html('> a\n> b\n\n---'), '<blockquote><p>a\nb</p></blockquote>\n<hr/>');
  assert.equal(html('[x](https://e.org/"onmouseover=1)'), '<p><a href="https://e.org/&quot;onmouseover=1">x</a></p>');
});

test('odd input finishes and loses nothing', () => {
  for (const md of ['', '\n\n', '```', '- ', '|', '| a |', '>', '#', '***', '`', '[', '\u00000\u0000', '1. a\n   more\n# h']) {
    assert.equal(typeof html(md), 'string');
  }
  assert.match(html('1. a\n   more\n# h'), /a\nmore/);
});

test('a link address may contain brackets and be followed by a title', () => {
  assert.equal(html('([FAIR](https://example.org/FAIR_(data)))'), '<p>(<a href="https://example.org/FAIR_(data)">FAIR</a>)</p>');
  assert.equal(html('[a](https://example.org "Title") (b)'), '<p><a href="https://example.org">a</a> (b)</p>');
});
