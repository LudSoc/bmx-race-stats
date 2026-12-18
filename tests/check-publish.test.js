// Tests du garde-fou de publication (tools/check-publish.cjs).
// Usage : node --test tests/check-publish.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('crypto');

const { checkBase } = require('../tools/check-publish.cjs');

function setup(doc, { ndjson, withMeta = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chk-'));
  const json = typeof doc === 'string' ? doc : JSON.stringify(doc);
  fs.writeFileSync(path.join(dir, 'x.json'), json);
  if (ndjson !== undefined) fs.writeFileSync(path.join(dir, 'x.events.ndjson'), ndjson);
  if (withMeta) {
    fs.writeFileSync(path.join(dir, 'x.meta.json'), JSON.stringify({
      index: { sha256: createHash('sha256').update(json).digest('hex') },
    }));
  }
  return dir;
}
const GOOD = { events: [{ a: 1 }, { a: 2 }], series: [] };

test('index valide, sans meta précédente : publiable', () => {
  assert.deepEqual(checkBase('x', { dir: setup(GOOD), prevMeta: null }), []);
});

test('JSON invalide, fichier absent, 0 épreuve : refusés', () => {
  assert.match(checkBase('x', { dir: setup('{pas du json'), prevMeta: null })[0], /JSON invalide/);
  assert.match(checkBase('x', { dir: fs.mkdtempSync(path.join(os.tmpdir(), 'chk-')), prevMeta: null })[0], /absent/);
  assert.match(checkBase('x', { dir: setup({ events: [] }), prevMeta: null })[0], /0 épreuve/);
});

test('taille sous 90 % de la publication précédente : refusé', () => {
  const dir = setup(GOOD);
  const size = fs.statSync(path.join(dir, 'x.json')).size;
  assert.deepEqual(checkBase('x', { dir, prevMeta: { index: { sizeBytes: Math.floor(size / 0.95) } } }), []);
  const errs = checkBase('x', { dir, prevMeta: { index: { sizeBytes: size * 2 } } });
  assert.equal(errs.length, 1);
  assert.match(errs[0], /moins de 90 %/);
});

test('ndjson : ligne invalide refusée ; meta incohérente refusée', () => {
  assert.match(checkBase('x', { dir: setup(GOOD, { ndjson: '{"a":1}\nnope\n' }), prevMeta: null })[0], /ligne 2 invalide/);
  const dir = setup(GOOD);
  fs.writeFileSync(path.join(dir, 'x.meta.json'), JSON.stringify({ index: { sha256: 'deadbeef' } }));
  assert.match(checkBase('x', { dir, prevMeta: null })[0], /sha256/);
});

test('forces de plateau : classes vides refusées', () => {
  assert.match(checkBase('x', { dir: setup({ v: 2, classes: {} }), prevMeta: null })[0], /aucune classe/);
  assert.deepEqual(checkBase('x', { dir: setup({ v: 2, classes: { a: 1 } }), prevMeta: null }), []);
});
