const assert = require('node:assert/strict');
const { test } = require('node:test');
const { pageEdges, printedPages, relabelPdfSections } = require('../lib/pdf-text.ts');

const page = (index, text) => ({ index, edges: pageEdges(text) });
const body = 'Janie saw her life like a great tree in leaf.\nShe had been in the yard since 1937.';

test('running heads and footers give the printed page, whatever text sits beside the number', () => {
  const pages = [
    page(9, `12 ZORA NEALE HURSTON\n${body}`),
    page(10, `Their Eyes Were Watching God 13\n${body}`),
    page(11, `Chapter 2 | 14\n${body}`),
    page(12, `${body}\n15`),
  ];
  assert.deepEqual(printedPages(pages), [12, 13, 14, 15]);
});

test('a number with no page in sequence near it is not a page number', () => {
  assert.deepEqual(printedPages([page(1, `Chapter 2\n${body}`), page(2, `1937\n${body}`), page(3, body)]), [undefined, undefined, undefined]);
});

test('a page with no number counts on from its neighbour; front matter before page 1 keeps none', () => {
  const pages = [page(1, 'Title page'), page(2, 'Contents'), page(3, `CHAPTER 1\n${body}`), page(4, `2 HURSTON\n${body}`), page(5, `Their Eyes 3\n${body}`), page(6, `CHAPTER 2\n${body}`), page(7, `5 HURSTON\n${body}`), page(8, `Their Eyes 6\n${body}`)];
  assert.deepEqual(printedPages(pages), [undefined, undefined, 1, 2, 3, 4, 5, 6]);
});

test('a separate run of text holding only the number is read too', () => {
  const pages = [20, 21].map((index) => ({ index, edges: pageEdges(`Their Eyes Were Watching God ${index + 100} Janie walked on.\n${body}`, ['Their Eyes Were Watching God', String(index + 100), 'Janie walked on.']) }));
  assert.deepEqual(printedPages(pages), [120, 121]);
});

test('books stored with PDF page labels get printed pages back on load', () => {
  const sections = [
    { location: 'PDF p. 1', text: 'Title page' },
    { location: 'PDF p. 3', text: `CHAPTER 1\n${body}` },
    { location: 'p. 2', text: `2\n${body}` },
    { location: 'PDF p. 5', text: `Their Eyes 3\n${body}` },
  ];
  assert.deepEqual(relabelPdfSections(sections).map((s) => s.location), ['PDF p. 1', 'p. 1', 'p. 2', 'p. 3']);
});

test('books from before page detection, labeled "p." by PDF index, get the printed page', () => {
  const sections = [
    { location: 'p. 1', text: 'Their Eyes Were Watching God' },
    { location: 'p. 3', text: 'ZORA NEALE HURSTON' },
    { location: 'p. 13', text: `Chapter 1\n${body}\nChapter 1 | 7` },
    { location: 'p. 14', text: `${body}\n8 | Their Eyes Were Watching God` },
    { location: 'p. 15', text: `${body}\nChapter 1 | 9` },
  ];
  assert.deepEqual(relabelPdfSections(sections).map((s) => s.location), ['PDF p. 1', 'PDF p. 3', 'p. 7', 'p. 8', 'p. 9']);
});
