// Tests de la normalisation des codes de classe à partir du sexe source.
// Le sexe n'est jamais écrit dans l'index : il sert uniquement à corriger
// un code de classe incohérent (ex. « U7 GARCON » codé U7FR).
// Usage : node --test tests/class-code.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { inferClassSex, normalizeClassCode } = require('../class-code.js');

test('inferClassSex : filles, garçons, mixte, inconnu', () => {
  assert.equal(inferClassSex([]), '');
  assert.equal(inferClassSex([{ gender: null }, {}]), '');
  assert.equal(inferClassSex([{ gender: 0 }, { gender: 0 }]), 'F');
  assert.equal(inferClassSex([{ gender: 1 }, { gender: 1 }]), 'M');
  assert.equal(inferClassSex([{ gender: 0 }, { gender: 1 }]), 'X');
  assert.equal(inferClassSex([{ gender: 0 }, { gender: null }]), 'F');
  assert.equal(inferClassSex([{ gender: 1 }, { gender: null }]), 'M');
  assert.equal(inferClassSex([{ gender: 0 }, { gender: 1 }, { gender: null }]), 'X');
});

test('normalizeClassCode : U7 filles/garçons/mixte', () => {
  assert.equal(normalizeClassCode('U7FR', 'F'), 'U7FR');
  assert.equal(normalizeClassCode('U7GR', 'M'), 'U7GR');
  assert.equal(normalizeClassCode('U7FR', 'M'), 'U7GR');
  assert.equal(normalizeClassCode('U7GR', 'F'), 'U7FR');
  assert.equal(normalizeClassCode('U7FR', 'X'), 'U7');
  assert.equal(normalizeClassCode('U7GR', 'X'), 'U7');
  assert.equal(normalizeClassCode('U7', 'F'), 'U7FR');
  assert.equal(normalizeClassCode('U7', 'M'), 'U7GR');
});

test('normalizeClassCode : autres tranches et niveaux', () => {
  assert.equal(normalizeClassCode('U9FR', 'M'), 'U9GR');
  assert.equal(normalizeClassCode('U9GR', 'F'), 'U9FR');
  assert.equal(normalizeClassCode('10FR', 'M'), '10GR');
  assert.equal(normalizeClassCode('10FR', 'X'), 'U11');
  assert.equal(normalizeClassCode('U11F', 'M'), 'U11G');
  assert.equal(normalizeClassCode('U11G', 'F'), 'U11F');
  assert.equal(normalizeClassCode('U11GR', 'F'), 'U11FR');
  assert.equal(normalizeClassCode('U7.C', 'M'), 'U7GR');
  assert.equal(normalizeClassCode('U7.C', 'X'), 'U7');
});

test('normalizeClassCode : cas sans cible ou incohérents', () => {
  assert.equal(normalizeClassCode('U11GNR', 'F'), 'U11GNR');
  assert.equal(normalizeClassCode('U11F', 'X'), 'U11F');
  assert.equal(normalizeClassCode('ZZZ', 'M'), 'ZZZ');
  assert.equal(normalizeClassCode(null, 'M'), null);
  assert.equal(normalizeClassCode('U7FR', ''), 'U7FR');
});

test('build-index : utilise la normalisation sans publier le sexe', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'build-index.js'), 'utf8');
  assert.match(src, /require\('\.\/class-code\.js'\)/);
  assert.match(src, /normalizeClassCode\(declared, inferClassSex\(f\.kept\)\)/);
  assert.ok(!src.includes('out.sx'), 'aucun champ sx dans les concurrents');
  assert.ok(!/perpetualClassCode: cls\.perpetualClassCode/.test(src), 'code de classe normalisé partout');
});
