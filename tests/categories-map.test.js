// Mapping catégories Lona ↔ FFC (categories-2026.json) : ffcCode et garde-fous.
// Usage : node --test tests/categories-map.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const map = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'categories-2026.json'), 'utf8'));
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'categories-ref.json'), 'utf8'));
const classes = map.lona.classes;

test('le fichier est à jour avec son générateur', () => {
  execFileSync('node', [path.join(__dirname, '..', 'tools', 'build-categories-map.cjs'), '--check'], { stdio: 'pipe' });
});

test('« G de 2019 » (U9 garçon) est fusionné avec U9GR', () => {
  for (const label of ['Piou-Piou (G de 2019)', 'Poussins (G de 2018)', 'U9 Garçon']) {
    assert.equal(classes[label].ffcCode, 'U9GR', label);
  }
  assert.equal(classes['U9 Fille'].ffcCode, 'U9FR');
});

test('tout ffcCode existe au référentiel, est régional et de même sexe/format que la classe', () => {
  for (const [label, c] of Object.entries(classes)) {
    if (!c.ffcCode) continue;
    const r = ref.categories[c.ffcCode];
    assert.ok(r, `${label} → ${c.ffcCode} absent du référentiel`);
    assert.equal(r.level, 'regional', label);
    assert.equal(r.sex, c.sex, label);
    assert.equal(r.format, c.format, label);
  }
});

test('jamais de fusion pour Novice, classes mixtes, open, multi-tranches ou avec trou de grille', () => {
  for (const [label, c] of Object.entries(classes)) {
    if (!c.ffcCode) continue;
    assert.equal(c.trancheKeys.length, 1, `${label} : multi-tranches`);
    assert.notEqual(c.sex, 'X', label);
    assert.ok(!/novice/i.test(label), label);
    assert.ok(!/open/i.test(c.code), label);
  }
  assert.equal(classes['U11 Garçon Novice'].ffcCode, undefined);
  assert.equal(classes['U7 et U9 Fille'].ffcCode, undefined);
  assert.equal(classes['Femme 19 ans et +'].ffcCode, undefined);
  assert.equal(classes['Cruiser Homme'].ffcCode, undefined);
});

test('les années de naissance de la classe tiennent dans les âges de la tranche fusionnée', () => {
  for (const [label, c] of Object.entries(classes)) {
    if (!c.ffcCode) continue;
    const t = map.tranches[c.ffcTranche];
    assert.ok(t, label);
    const [a0, a1] = c.ages;
    if (a0 != null) assert.ok(t.ages[0] == null || a0 >= t.ages[0], `${label} : âge min`);
    if (a1 != null && t.ages[1] != null) assert.ok(a1 <= t.ages[1], `${label} : âge max`);
  }
});
