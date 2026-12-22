import test from 'node:test';
import assert from 'node:assert/strict';
import { PdfView } from '../src/js/pdf.js';

/** PDF-Attrappe, deren Seiten erst auf Abruf „fertig laden“. */
function fakeView() {
  const view = new PdfView({ getView: () => ({}), getSize: () => ({}), onRaster() {} });
  const jobs = {};
  view.pdf = { getPage: n => new Promise((resolve, reject) => {
    jobs[n] = { done: () => resolve({ getViewport: () => ({ width: n * 100, height: n }) }), fail: () => reject(new Error('kaputt')) };
  }) };
  return { view, jobs };
}

test('Überholter Seitenwechsel wird verworfen', async () => {
  const { view, jobs } = fakeView();
  const a = view.setPage(2), b = view.setPage(3);
  jobs[3].done();
  assert.deepEqual(await b, { width: 300, height: 3 });
  jobs[2].done();
  assert.equal(await a, null);
  assert.equal(view.page, 3);
});

test('Fehler beim Laden lässt die bisherige Seite stehen', async () => {
  const { view, jobs } = fakeView();
  const p = view.setPage(2);
  jobs[2].fail();
  await assert.rejects(p, /kaputt/);
  assert.equal(view.page, 1);
});
