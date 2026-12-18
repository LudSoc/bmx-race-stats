// Tests du convertisseur page Engagés Lona → classes canoniques.
// La grille FFC 2026 (categories-2026.json) est le pivot : les bandes sont
// recalculées depuis les âges et doivent retomber sur celles du référentiel.
// Usage : node --test tests/lona-parse.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { buildIndex, buildCollection, toSlimIndex } = require('../build-lona.js');

const ROOT = path.join(__dirname, '..');
const MAPPING = JSON.parse(fs.readFileSync(path.join(ROOT, 'categories-2026.json'), 'utf8'));
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'categories-ref.json'), 'utf8'));
// Relevé Playwright du 01/11/2026, réduit à la grille « Liste des engagés ».
const PAGE = fs.readFileSync(path.join(__dirname, 'fixtures', 'lona-engages-montmelian-2026-11-01.html'), 'utf8');
// Relevé du 14/06/2026 (#2 Coupe Loire) : libellés FFC (« U9 Garçon », « Homme 17/29 »…).
const PAGE_FFC = fs.readFileSync(path.join(__dirname, 'fixtures', 'lona-engages-coupe-loire-2026-06-14.html'), 'utf8');

const index = buildIndex({ html: PAGE, year: null, mapping: MAPPING });

function row(cols) {
  const divs = [];
  for (const [col, value] of Object.entries(cols)) divs.push(`<td><div id="A3_0_${col}">${value}</div></td>`);
  return `<table><tr>${divs.join('')}</tr></table>`;
}

test('page Engagés : 18 classes, 323 pilotes, effectifs annoncés respectés', () => {
  assert.equal(index.totals.classes, 18);
  assert.equal(index.totals.pilots, 323);
  assert.equal(index.classes.reduce((sum, c) => sum + c.total, 0), 323);
  for (const cls of index.classes) {
    assert.equal(cls.declaredTotal, cls.total, `${cls.className} : effectif annoncé`);
    assert.equal(cls.competitors.length, cls.total);
  }
  assert.deepEqual(index.anomalies, []);
});

test('chaque classe reprend code, tranches et format du référentiel', () => {
  for (const cls of index.classes) {
    const spec = MAPPING.lona.classes[cls.className];
    assert.ok(spec, `${cls.className} absent du référentiel`);
    assert.equal(cls.perpetualClassCode, spec.code);
    assert.equal(cls.sex, spec.sex);
    assert.equal(cls.format, spec.format);
    assert.deepEqual(cls.ages, spec.ages);
    assert.deepEqual(cls.trancheKeys, spec.trancheKeys);
    assert.deepEqual(cls.bands, spec.bands, `${cls.className} : bandes`);
    assert.match(cls.perpetualClassCode, /^LONA:[FM]\d{4}/);
  }
});

test('grille FFC 2026 : bandes recalculées, scissions jamais fusionnées', () => {
  assert.equal(index.totals.bands, 10);
  assert.equal(index.totals.splitBands, 4);
  const split = Object.fromEntries(index.splitBands.map((s) => [s.key, s.classes.sort()]));
  assert.deepEqual(split['U9/M/20p'], ['LONA:M2018', 'LONA:M2019']);
  assert.deepEqual(split['U11/M/20p'], ['LONA:M2016', 'LONA:M2017']);
  assert.deepEqual(split['U13/M/20p'], ['LONA:M2014', 'LONA:M2015']);
  assert.deepEqual(split['MASTER/M/20p'], ['LONA:M1986-', 'LONA:M1987-1996']);
});

test('cas limites du relevé : 40 ans et +, cruiser, libellé sans sexe', () => {
  const masters = index.classes.find((c) => c.perpetualClassCode === 'LONA:M1986-');
  assert.ok(masters, 'classe 40 ans et + attendue');
  assert.deepEqual(masters.bands, ['MASTER']);
  assert.deepEqual(masters.trancheKeys, ['m30p'], 'aucune tranche 40+ en 20″ : retombe sur Master');
  assert.equal(masters.sex, 'M');
  assert.equal(MAPPING.lona.classes[masters.className].sexSource, 'engages');

  const cruisers = index.classes.find((c) => c.perpetualClassCode === 'LONA:M1997-2013');
  assert.equal(cruisers.format, 'cruiser');
  assert.deepEqual(cruisers.trancheKeys, ['crU15G', 'crU17G', 'crM17-24', 'crM25-29']);
});

test('non-régression : 7FR / 7GR visent U9 (7-8 ans), pas U7', () => {
  assert.equal(REF.categories['7FR'].trancheKey, 'fU9');
  assert.equal(REF.categories['7GR'].trancheKey, 'gU9');
  assert.deepEqual(MAPPING.tranches.fU9.ages, [7, 8]);
  assert.deepEqual(MAPPING.tranches.gU9.ages, [7, 8]);
  assert.deepEqual(MAPPING.tranches.fU7.ages, [5, 6]);
});

test('libellé inconnu : erreur explicite, pas de classe inventée', () => {
  const html = row({ 0: 'DUPONT', 1: 'Ana', 2: '1A', 8: 'Minots (G de 2022)', 9: '1' });
  assert.throws(() => buildIndex({ html, year: null, mapping: MAPPING }), /Minots \(G de 2022\)/);
});

test('gabarit déplacé : la colonne Catégorie est détectée, pas supposée', () => {
  const html = row({ 0: 'DUPONT', 1: 'Ana', 5: 'Minis 1 (G de 2017)', 8: 'BDX' });
  assert.throws(() => buildIndex({ html, year: null, mapping: MAPPING }), /colonne « Catégorie » détectée en 5/);
});

test('toutes les épreuves : index agrégé, libellés FFC résolus sur la grille', () => {
  assert.equal(MAPPING.lona.totals.classes, 76, 'catalogue de la saison');
  assert.equal(MAPPING.lona.totals.pilots, 5304);

  const collection = buildCollection({
    mapping: MAPPING,
    entries: [
      { html: PAGE_FFC, event: '#2 COUPE LOIRE', date: '2026-06-14' },
      { html: PAGE, event: 'COUPE DES LACS - MONTMELIAN - FINALE', date: '2026-11-01' },
    ],
  });
  assert.equal(collection.totals.events, 2);
  assert.equal(collection.totals.classes, 14 + 18);
  assert.equal(collection.totals.pilots, 222 + 323);
  assert.deepEqual(
    collection.events.map((e) => e.date),
    ['2026-06-14', '2026-11-01']
  );

  const u9 = collection.events[0].classes.find((c) => c.className === 'U9 Garçon');
  assert.ok(u9, 'classe U9 Garçon attendue');
  assert.equal(u9.sex, 'M');
  assert.deepEqual(u9.ages, [7, 8]);
  assert.deepEqual(u9.bands, ['U9']);
  assert.deepEqual(u9.trancheKeys, ['gU9']);
  assert.equal(u9.perpetualClassCode, 'LONA:M2018-2019');

  const masters = collection.events[0].classes.find((c) => c.className === 'Homme 30 et +');
  assert.ok(masters, 'classe 30 et + attendue');
  assert.deepEqual(masters.ages, [30, null]);
  assert.deepEqual(masters.bands, ['MASTER']);
  assert.deepEqual(masters.trancheKeys, ['m30p']);
  assert.equal(masters.perpetualClassCode, 'LONA:M1996-');
});

// --- RGPD : la liste d'exclusion s'applique aussi à Lona (noms, plaques, clubs) ---
const os = require('os');
const { loadExclusions } = require('../build-exclusions.js');

function exclusionsFor(rules) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lona-excl-'));
  const file = path.join(dir, 'excluded-pilots.json');
  fs.writeFileSync(file, JSON.stringify({ version: 2, excluded: rules }), 'utf8');
  return loadExclusions(file, { secret: null });
}

test('RGPD : un pilote exclu est absent de l’index Lona, effectifs recalés', () => {
  const target = index.classes.flatMap((c) => c.competitors.map((p) => ({ cls: c, p })))
    .find(({ p }) => p.lastName === 'ALLIOD' && p.firstName === 'Lohen');
  assert.ok(target, 'pilote de test présent dans le relevé');
  const exclusions = exclusionsFor([{ firstName: 'Lohen', lastName: 'ALLIOD' }]);

  const filtered = buildIndex({ html: PAGE, year: null, mapping: MAPPING, exclusions, date: '2026-11-01' });
  assert.equal(filtered.totals.pilots, 322);
  const names = filtered.classes.flatMap((c) => c.competitors.map((p) => `${p.firstName} ${p.lastName}`));
  assert.equal(names.includes('Lohen ALLIOD'), false);
  assert.equal(JSON.stringify(filtered).includes('20260246975'), false, 'plus de trace de la licence');
  // L'effectif annoncé par Lona inclut le pilote retiré : pas de fausse anomalie.
  assert.deepEqual(filtered.anomalies, []);
});

test('RGPD : buildCollection applique la liste à chaque épreuve', () => {
  const exclusions = exclusionsFor([{ firstName: 'Lohen', lastName: 'ALLIOD' }]);
  const collection = buildCollection({
    mapping: MAPPING,
    exclusions,
    entries: [{ html: PAGE, event: 'MONTMELIAN', date: '2026-11-01' }],
  });
  assert.equal(collection.totals.pilots, 322);
  assert.equal(JSON.stringify(collection).includes('ALLIOD'), false);
});

// --- Forme publiée : schéma slim commun à tous les index, sans identifiants sensibles ---
test('index publié : schéma slim, pas de licence/NIP/UCI, `by` seulement si une seule année', () => {
  const collection = buildCollection({
    mapping: MAPPING,
    exclusions: exclusionsFor([]),
    entries: [{ html: PAGE, event: 'MONTMELIAN', date: '2026-11-01', url: 'https://lona-racing.fr/x/PAGE_Accueil/ABC' }],
  });
  const slim = toSlimIndex(collection);
  assert.deepEqual(slim.orgs, [{ accountCode: 'lona', accountName: 'Lona Racing' }]);
  assert.equal(slim.events.length, 1);
  const ev = slim.events[0];
  assert.deepEqual(ev.account, { accountCode: 'lona', accountName: 'Lona Racing' });
  assert.equal(ev.event.eventId, 'ABC');
  assert.equal(ev.event.eventDate, '2026-11-01');
  assert.deepEqual(ev.series, []);

  const raw = JSON.stringify(slim);
  for (const secret of ['20260246975', '10168312966', '41733101281']) {
    assert.equal(raw.includes(secret), false, 'ni licence, ni NIP, ni code UCI dans la publication');
  }
  const pilot = ev.classes.flatMap((c) => c.competitors).find((c) => c.ln === 'ALLIOD');
  assert.deepEqual(Object.keys(pilot).sort(), ['by', 'd', 'fn', 'gn', 'ln', 'plate', 'rank']);
  assert.equal(pilot.by, 2019, 'catégorie « G de 2019 » : une seule année');
  assert.equal(pilot.gn, 'MONTMELIAN BMX');

  const multi = ev.classes.find((c) => c.className === 'U9 Garçon');
  if (multi) for (const c of multi.competitors) assert.equal('by' in c, false, 'catégorie sur 2 années : pas de by');
  assert.equal(ev.classes.reduce((n, c) => n + c.competitors.length, 0), 323);
});

test('index publié : le nom de club Lona est ramené au code Sqorz seulement sans ambiguïté', () => {
  const collection = buildCollection({
    mapping: MAPPING,
    exclusions: exclusionsFor([]),
    entries: [{ html: PAGE, event: 'MONTMELIAN', date: '2026-11-01' }],
  });
  const clubCodes = new Map([['montmelian bmx', 'MONTME']]);
  const slim = toSlimIndex(collection, { clubCodes });
  const clubs = new Set(slim.events[0].classes.flatMap((c) => c.competitors.map((p) => p.gn)));
  assert.ok(clubs.has('MONTME'), 'MONTMELIAN BMX → MONTME');
  assert.equal(clubs.has('MONTMELIAN BMX'), false);
  // Sans table (ou nom ambigu = null) : le nom Lona est conservé.
  const raw = toSlimIndex(collection, { clubCodes: new Map([['montmelian bmx', null]]) });
  assert.ok(raw.events[0].classes.some((c) => c.competitors.some((p) => p.gn === 'MONTMELIAN BMX')));
});
