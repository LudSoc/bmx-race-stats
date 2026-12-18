'use strict';

// Range les engagés d'une page Lona Racing dans l'espace canonique des
// catégories : chaque catégorie Lona devient une classe dont les bandes d'âge
// sont recalculées depuis la grille FFC 2026 (categories-2026.json, pivot).
//
// Le libellé Lona (« Minis 1 (G de 2017) ») n'est pas reparsé ici : il est
// cherché tel quel dans categories-2026.json. Un libellé inconnu est une
// erreur — il doit d'abord être ajouté au référentiel, sinon il existerait
// deux autorités sur les tranches d'âge.
//
// Usage :
//   node build-lona.js <page-engages.html> [--year 2026] [--event "…"]
//                      [--date AAAA-MM-JJ] [--out fichier.json]
//   node build-lona.js --dir .cache/lona [--out lona-index.json]
//
// Le mode --dir lit le manifeste du dossier (manifest.json, écrit par
// tools/crawl-lona.cjs) et produit l'index de toutes les épreuves de la saison.
//
// La page est celle d'une grille WEBDEV (cellules <div id="A3_<ligne>_<col>">).
// Elle peut venir d'un relevé Playwright enregistré (voir tests/fixtures/) : le
// site Lona ne rend rien sans JavaScript, donc un simple GET ne suffit pas.

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');

// Exclusions RGPD (opposition art. 21 / erreurs d'attribution) : Lona publie
// noms, plaques et clubs — y compris de mineurs — la liste s'applique donc ici
// comme dans build-index.js. Chargement paresseux : rien n'est lu (ni secret
// exigé) tant qu'on ne filtre pas réellement des engagés.
const { lazyExclusions, filterCompetitors } = require('./build-exclusions.js');
const defaultExclusions = lazyExclusions();

const ROOT = __dirname;
const MAPPING_FILE = path.join(ROOT, 'categories-2026.json');

// Ordre des colonnes de la grille « Liste des engagés » (A3).
const COLUMNS = {
  lastName: 0,
  firstName: 1,
  plate: 2,
  club: 3,
  nip: 4,
  uci: 5,
  licence: 6,
  cruiser: 7,
  category: 8,
  total: 9,
};

// Un libellé de catégorie Lona, de club ou FFC : « … (G de 2019) »,
// « … (F de 2017 à 2019) », « … (de 1986 et -) » (la classe « Les as du
// guidon » n'a pas de sexe), « U9 Garçon », « Homme 17/29 », « Cruiser Homme… ».
const CATEGORY_RE = /\(\s*(?:G|H|F)\s+de\s+\d{4}|\(\s*de\s+\d{4}\s+et\s*-|\bU\s?\d{1,2}\b|\bCruiser\b|^(?:Homme|Femme)\b/;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text) {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (all, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    const key = e.toLowerCase();
    return key in ENTITIES ? ENTITIES[key] : all;
  });
}

function cellText(html) {
  return decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// Extrait la grille : { ligne: { colonne: texte } }.
function readCells(html) {
  const rows = new Map();
  const re = /<div[^>]*\bid="A3_(\d+)_(\d+)"[^>]*>([\s\S]*?)<\/div>/g;
  let m;
  while ((m = re.exec(html))) {
    const row = Number(m[1]);
    const col = Number(m[2]);
    if (!rows.has(row)) rows.set(row, {});
    rows.get(row)[col] = cellText(m[3]);
  }
  return rows;
}

function readRows(html, cells = readCells(html)) {
  const rows = [];
  for (const index of [...cells.keys()].sort((a, b) => a - b)) {
    const cols = cells.get(index);
    const pick = (name) => cols[COLUMNS[name]] || '';
    const category = pick('category');
    if (!category) continue;
    rows.push({
      lastName: pick('lastName'),
      firstName: pick('firstName'),
      plate: pick('plate'),
      club: pick('club'),
      nip: pick('nip'),
      uci: pick('uci'),
      licence: pick('licence'),
      cruiser: pick('cruiser'),
      category,
      declaredTotal: Number(pick('total')) || null,
    });
  }
  return rows;
}

// Vérifie que la grille est toujours celle attendue : si le site change de
// gabarit, la colonne « Catégorie » n'est plus là où on la lit.
function assertLayout(cells) {
  const hits = new Map();
  for (const cols of cells.values()) {
    for (const [col, value] of Object.entries(cols)) {
      if (CATEGORY_RE.test(value)) hits.set(Number(col), (hits.get(Number(col)) || 0) + 1);
    }
  }
  const best = [...hits.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) {
    throw new Error('aucune colonne « Catégorie » reconnue — la page n’est pas une liste d’engagés Lona');
  }
  if (best[0] !== COLUMNS.category) {
    throw new Error(
      `colonne « Catégorie » détectée en ${best[0]} au lieu de ${COLUMNS.category} — ` +
        'le gabarit de la page a changé, mettre à jour COLUMNS.'
    );
  }
}

const normKey = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// Le classement Lona vient d'une grille texte : nombre ou DNS/DSQ/DNF.
// Même encodage que l'application (>= 100000) pour que l'affichage suive.
function rankValue(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  const up = normKey(s).toUpperCase();
  if (/\bDNS\b/.test(up)) return 103000;
  if (/\bDSQ\b/.test(up)) return 101000;
  if (/\bDNF\b/.test(up)) return 100000;
  return null;
}

// Recopie le rang sur les engagés à partir des classements par catégorie.
function applyResults(classes, results, anomalies) {
  if (!Array.isArray(results) || !results.length) return;
  const byClass = new Map();
  for (const cat of results) {
    const key = normKey(cat.className);
    if (key) byClass.set(key, cat.rows || []);
  }
  const seen = new Set();
  for (const cls of classes.values()) {
    const key = normKey(cls.className);
    const rows = byClass.get(key);
    if (!rows) {
      anomalies.push({
        code: cls.perpetualClassCode,
        level: 'warning',
        message: 'classement absent pour cette catégorie',
      });
      continue;
    }
    seen.add(key);
    const byPilot = new Map();
    for (const row of rows) {
      const nameKey = normKey(row.name);
      if (!nameKey) continue;
      if (!byPilot.has(nameKey)) byPilot.set(nameKey, []);
      byPilot.get(nameKey).push(row);
    }
    let unmatched = 0;
    for (const c of cls.competitors) {
      const nameKey = normKey(`${c.lastName} ${c.firstName}`);
      const cands = byPilot.get(nameKey) || [];
      const plate = normKey(c.plate);
      const hit =
        (plate && cands.find((r) => normKey(r.plate) === plate)) ||
        (cands.length === 1 ? cands[0] : null);
      if (!hit) {
        unmatched += 1;
        continue;
      }
      const rk = rankValue(hit.rank);
      if (rk != null) c.rank = rk;
      else unmatched += 1;
    }
    if (unmatched) {
      anomalies.push({
        code: cls.perpetualClassCode,
        level: 'warning',
        message: `${unmatched} engagé(s) sans rang dans le classement`,
      });
    }
  }
  for (const key of byClass.keys()) {
    if (seen.has(key)) continue;
    anomalies.push({
      code: 'LONA',
      level: 'warning',
      message: `classement sans catégorie d'engagés correspondante : ${key}`,
    });
  }
}

const low = (ages) => (ages[0] == null ? -Infinity : ages[0]);
const high = (ages) => (ages[1] == null ? Infinity : ages[1]);
// Une classe « contenue » dans une bande : elle n'en déborde pas sur la voisine.
const contains = (outer, inner) => low(outer) <= low(inner) && high(outer) >= high(inner);

// Bandes de la grille recoupées par l'intervalle d'âges de la classe.
function bandsFor(ages, grid) {
  return grid
    .filter((band) => low(band.ages) <= high(ages) && low(ages) <= high(band.ages))
    .map((band) => band.code);
}

function buildIndex({ html, year, mapping, event, date, results, exclusions = defaultExclusions, stats }) {
  const cells = readCells(html);
  assertLayout(cells);

  const allRows = readRows(html, cells);
  if (!allRows.length) throw new Error('aucun engagé trouvé dans la page');

  // Exclusions RGPD : retirées AVANT tout calcul (effectifs, classes, rangs).
  const filtered = filterCompetitors(allRows, exclusions, { account: 'lona', date });
  const rows = filtered.kept;
  if (stats) stats.excluded = (stats.excluded || 0) + filtered.dropped; // compteur seul : jamais de nom dans la sortie
  const droppedByCategory = new Map();
  if (filtered.dropped) {
    const keptSet = new Set(rows);
    for (const r of allRows) {
      if (!keptSet.has(r)) droppedByCategory.set(r.category, (droppedByCategory.get(r.category) || 0) + 1);
    }
  }

  const eventYear = mapping._meta.eventYear;
  if (year != null && year !== eventYear) {
    throw new Error(
      `la page porte des années de naissance de la saison ${year}, ` +
        `mais la grille du référentiel est ${eventYear} — régénérer categories-2026.json pour cette saison`
    );
  }

  const grid = mapping.grid.bands.map((band) => ({ code: band.code, ages: band.ages }));
  const classes = new Map();
  const anomalies = [];
  const unknown = new Set();

  for (const row of rows) {
    const spec = mapping.lona.classes[row.category];
    if (!spec) {
      unknown.add(row.category);
      continue;
    }
    if (!classes.has(row.category)) {
      // Garde-fou : le référentiel est généré, mais les âges doivent rester la
      // projection des années de naissance sur la saison.
      const youngestYear = spec.birthYears[1] ?? spec.birthYears[0];
      const expectedMinAge = youngestYear == null ? null : eventYear - youngestYear;
      if (expectedMinAge != null && expectedMinAge !== spec.ages[0]) {
        anomalies.push({
          code: spec.code,
          level: 'warning',
          message: `âge mini ${spec.ages[0]} ≠ ${expectedMinAge} déduit de l’année de naissance ${youngestYear}`,
        });
      }
      classes.set(row.category, {
        className: row.category,
        perpetualClassCode: spec.code,
        sex: spec.sex,
        format: spec.format,
        ages: spec.ages,
        birthYears: spec.birthYears, // classe à une seule année : le front en déduit « né en »
        bands: bandsFor(spec.ages, grid),
        trancheKeys: spec.trancheKeys,
        total: 0,
        declaredTotal: row.declaredTotal,
        competitors: [],
      });
    }
    const cls = classes.get(row.category);
    cls.total += 1;
    cls.competitors.push({
      lastName: row.lastName,
      firstName: row.firstName,
      plate: row.plate,
      club: row.club,
      nip: row.nip,
      uci: row.uci,
      licence: row.licence,
      cruiser: row.cruiser,
      rank: null,
    });
  }

  if (unknown.size) {
    throw new Error(
      'catégories absentes de categories-2026.json :\n  ' +
        [...unknown].join('\n  ') +
        '\nAjouter ces classes au générateur (tools/build-categories-map.cjs), régénérer, puis relancer.'
    );
  }

  if (date && date.slice(0, 4) !== String(eventYear)) {
    throw new Error(`date ${date} hors de la saison ${eventYear}`);
  }

  applyResults(classes, results, anomalies);

  // Le référentiel et la grille doivent dire la même chose sur les bandes.
  for (const cls of classes.values()) {
    const spec = mapping.lona.classes[cls.className];
    const expected = [...spec.bands].sort().join(',');
    const got = [...cls.bands].sort().join(',');
    if (expected !== got) {
      anomalies.push({
        code: cls.perpetualClassCode,
        level: 'warning',
        message: `bandes recalculées (${got || '∅'}) ≠ référentiel (${expected})`,
      });
    }
    // L'effectif annoncé par Lona inclut les pilotes retirés par la liste d'exclusion.
    const expectedTotal = cls.declaredTotal == null ? null : cls.declaredTotal - (droppedByCategory.get(cls.className) || 0);
    if (expectedTotal != null && expectedTotal !== cls.total) {
      anomalies.push({
        code: cls.perpetualClassCode,
        level: 'warning',
        message: `effectif annoncé ${cls.declaredTotal}, ${cls.total} lignes lues`,
      });
    }
  }

  const sorted = [...classes.values()].sort((a, b) => b.total - a.total || a.className.localeCompare(b.className));
  // Une bande FFC scindée = plusieurs courses Lona **entièrement** contenues
  // dans cette bande. Une classe qui s'étend sur deux bandes n'est pas une
  // scission (elle est déjà multi-bandes).
  const bandKeys = new Map();
  for (const cls of sorted) {
    for (const band of grid) {
      if (!contains(band.ages, cls.ages)) continue;
      const key = `${band.code}/${cls.sex}/${cls.format}`;
      if (!bandKeys.has(key)) bandKeys.set(key, []);
      bandKeys.get(key).push(cls.perpetualClassCode);
    }
  }
  const splitBands = [...bandKeys.entries()]
    .filter(([, codes]) => codes.length > 1)
    .map(([key, codes]) => ({ key, classes: codes, split: codes.length }));
  const bandCodes = new Set(sorted.flatMap((cls) => cls.bands));

  return {
    generated: new Date().toISOString(),
    source: {
      event: event || null,
      date: date || null,
      year: eventYear,
      reference: 'categories-2026.json',
    },
    classes: sorted,
    totals: {
      classes: sorted.length,
      pilots: rows.length,
      bands: bandCodes.size,
      bandGroups: bandKeys.size,
      splitBands: splitBands.length,
    },
    splitBands,
    anomalies,
  };
}

// Index agrégé de plusieurs épreuves : une entrée par page Engagés.
// entries : [{ html, event, date, club, url }].
function buildCollection({ entries, mapping, exclusions, stats }) {
  const events = entries
    .map((e) => {
      const idx = buildIndex({
        html: e.html,
        year: null,
        mapping,
        event: e.event,
        date: e.date,
        results: e.results,
        exclusions,
        stats,
      });
      return {
        event: e.event || null,
        date: e.date || null,
        club: e.club || null,
        url: e.url || null,
        totals: idx.totals,
        splitBands: idx.splitBands,
        anomalies: idx.anomalies,
        classes: idx.classes,
      };
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.event.localeCompare(b.event));

  const bandSet = new Set();
  for (const ev of events) for (const cls of ev.classes) for (const band of cls.bands) bandSet.add(band);
  const pilots = events.reduce((sum, ev) => sum + ev.totals.pilots, 0);
  const classes = events.reduce((sum, ev) => sum + ev.totals.classes, 0);

  return {
    generated: new Date().toISOString(),
    season: mapping._meta.eventYear,
    reference: 'categories-2026.json',
    totals: { events: events.length, classes, pilots, bands: bandSet.size },
    events,
  };
}

// Forme PUBLIÉE (lona-index.json) : même schéma slim que les autres index
// (uci-worldcup-index…) — { orgs, events:[{account, event, classes, series}] } avec
// les compétiteurs en clés courtes fn/ln/gn/rank/plate. Toutes les apps de la
// suite la chargent donc par BmxCommon.loadIndexCached comme n'importe quel index,
// sans adaptateur. Minimisation RGPD : ni n° de licence, ni NIP, ni code UCI, ni
// champ cruiser ne sont publiés (aucune app ne les utilise) ; l'année de
// naissance (`by`) n'est écrite que si la catégorie ne couvre qu'UNE année.
const LONA_ORG = { accountCode: 'lona', accountName: 'Lona Racing' };

// Sqorz désigne un club par un code court (« MONTME »), Lona par son nom complet
// (« MONTMELIAN BMX »). Pour que le même club ne soit pas compté deux fois dans les
// outils Club/Hub, le nom Lona est ramené au code Sqorz quand clubs.json (la table
// code → nom complet) le désigne SANS ambiguïté ; sinon le nom Lona est conservé tel
// quel (aucune fusion hasardeuse).
const clubKey = (s) =>
  String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function loadClubCodes() {
  const candidates = [
    ...(process.env.CLUBS_JSON ? [path.join(ROOT, process.env.CLUBS_JSON)] : []),
    path.join(ROOT, 'clubs.json'),
    path.join(ROOT, '..', 'bmx-race-tools', 'clubs.json'),
    path.join(ROOT, '..', 'club_stats', 'clubs.json'),
  ];
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) return new Map();
  const mapping = JSON.parse(fs.readFileSync(file, 'utf8')).mapping || {};
  const byName = new Map(); // nom normalisé → code ; null si plusieurs codes pour ce nom
  for (const [code, info] of Object.entries(mapping)) {
    const key = clubKey(info && info.name);
    if (!key) continue;
    byName.set(key, byName.has(key) ? null : code);
  }
  return byName;
}

function toSlimIndex(collection, { clubCodes = new Map(), stats } = {}) {
  const resolveClub = (name) => {
    if (!name) return name;
    const code = clubCodes.get(clubKey(name));
    if (stats) {
      const bucket = code ? 'merged' : 'kept';
      stats[bucket] = stats[bucket] || new Map();
      stats[bucket].set(name, (stats[bucket].get(name) || 0) + 1);
    }
    return code || name;
  };
  const events = collection.events
    .map((ev) => ({
      account: { ...LONA_ORG },
      event: {
        eventId: (ev.url || '').split('/').filter(Boolean).pop() || `${ev.date}-${ev.event}`,
        eventName: ev.event,
        eventDate: ev.date,
        eventEndDate: ev.date,
        ...(ev.url ? { url: ev.url } : {}),
      },
      classes: ev.classes.map((cls) => {
        const by = cls.birthYears && cls.birthYears[0] != null && cls.birthYears[0] === cls.birthYears[1] ? cls.birthYears[0] : null;
        return {
          className: cls.className,
          perpetualClassCode: cls.perpetualClassCode,
          total: cls.total,
          sex: cls.sex,
          format: cls.format,
          ages: cls.ages,
          bands: cls.bands,
          competitors: cls.competitors.map((c) => ({
            fn: c.firstName,
            ln: c.lastName,
            rank: c.rank ?? null,
            ...(c.plate ? { plate: c.plate } : {}),
            ...(c.club ? { gn: resolveClub(c.club) } : {}),
            d: [],
            ...(by != null ? { by } : {}),
          })),
        };
      }),
      series: [],
    }))
    .sort((a, b) => b.event.eventDate.localeCompare(a.event.eventDate) || a.event.eventName.localeCompare(b.event.eventName));
  return {
    generated: collection.generated,
    season: collection.season,
    orgs: [{ ...LONA_ORG }],
    totals: collection.totals,
    events,
    series: [],
  };
}

// Lit le dossier de pages : manifest.json + une page HTML par épreuve.
function readDir(dir) {
  const manifestFile = path.join(dir, 'manifest.json');
  if (!fs.existsSync(manifestFile)) {
    throw new Error(`manifeste introuvable : ${manifestFile} (lancer tools/crawl-lona.cjs ${dir})`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (!Array.isArray(manifest) || !manifest.length) {
    throw new Error(`manifeste vide : ${manifestFile}`);
  }
  return manifest.map((row) => {
    const file = path.join(dir, row.file);
    if (!fs.existsSync(file)) throw new Error(`page absente : ${file}`);
    let results = null;
    if (row.results) {
      const resultsFile = path.join(dir, row.results);
      if (fs.existsSync(resultsFile)) results = JSON.parse(fs.readFileSync(resultsFile, 'utf8'));
    }
    return {
      html: fs.readFileSync(file, 'utf8'),
      event: row.name || row.event || row.file,
      date: row.date || null,
      club: row.club || null,
      url: row.url || null,
      results,
    };
  });
}

// Écriture atomique : fichier temporaire dans le même dossier puis rename. Un
// build interrompu ne laisse jamais un JSON tronqué à la place de l'ancien.
function writeAtomic(file, content) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

// Écrit l'index et son .meta.json (même forme que les autres index : sha256 +
// taille + date ; plus les totaux, utiles au garde-fou du workflow).
function writeIndexWithMeta(out, collection) {
  const clubStats = {};
  const slim = toSlimIndex(collection, { clubCodes: loadClubCodes(), stats: clubStats });
  const merged = clubStats.merged ? clubStats.merged.size : 0;
  const kept = clubStats.kept ? [...clubStats.kept.keys()] : [];
  console.log(`Clubs : ${merged} rapproché(s) du code Sqorz, ${kept.length} conservé(s) sous leur nom Lona${kept.length ? ' — ' + kept.join(', ') : ''}`);
  const json = JSON.stringify(slim) + '\n';
  writeAtomic(out, json);
  const meta = {
    generated: collection.generated.slice(0, 10),
    index: { sha256: createHash('sha256').update(json, 'utf8').digest('hex'), sizeBytes: Buffer.byteLength(json, 'utf8') },
    totals: collection.totals,
  };
  const metaFile = out.replace(/\.json$/, '') + '.meta.json';
  writeAtomic(metaFile, JSON.stringify(meta, null, 2) + '\n');
  return metaFile;
}

function main(argv) {
  const args = argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? null : args[i + 1];
  };
  const dir = opt('dir');
  const file = args.find((a) => !a.startsWith('--') && a !== dir && !/^\d{4}$/.test(a) && !/^\d{4}-\d{2}-\d{2}$/.test(a));

  if (!file && !dir) {
    console.error(
      'usage : node build-lona.js <page-engages.html> [--year 2026] [--out fichier.json]\n' +
        '        node build-lona.js --dir .cache/lona [--out lona-index.json]'
    );
    process.exit(2);
  }

  const mapping = JSON.parse(fs.readFileSync(MAPPING_FILE, 'utf8'));
  const pad = (s, n) => String(s).padEnd(n);
  const out = opt('out') || (dir ? 'lona-index.json' : null);

  if (dir) {
    let collection;
    const stats = {};
    try {
      collection = buildCollection({ entries: readDir(dir), mapping, stats });
    } catch (err) {
      console.error(`✗ ${err.message}`);
      process.exit(1);
    }
    // Rien d'exploitable : on n'écrase pas l'ancien index par un index vide.
    if (!collection.events.length) {
      console.error('✗ 0 épreuve dans le dossier — index non écrit');
      process.exit(1);
    }
    if (stats.excluded) console.log(`Exclusions RGPD : ${stats.excluded} engagé(s) retiré(s)`);
    const metaFile = out ? writeIndexWithMeta(out, collection) : null;
    for (const ev of collection.events) {
      console.log(
        `${ev.date || '????-??-??'}  ${pad(ev.totals.pilots, 4)} pilotes  ${pad(ev.totals.classes, 3)} classes  ${ev.event}`
      );
      for (const a of ev.anomalies) console.log(`    ⚠ ${a.code} : ${a.message}`);
    }
    console.log(
      `\n${collection.totals.events} épreuves · ${collection.totals.classes} classes · ` +
        `${collection.totals.pilots} pilotes · ${collection.totals.bands} bandes`
    );
    if (out) console.log(`\nécrit : ${out} + ${metaFile}`);
    return;
  }

  if (!fs.existsSync(file)) {
    console.error(`✗ page introuvable : ${file}`);
    process.exit(1);
  }
  const yearArg = opt('year');
  let index;
  try {
    index = buildIndex({
      html: fs.readFileSync(file, 'utf8'),
      year: yearArg ? Number(yearArg) : null,
      mapping,
      event: opt('event'),
      date: opt('date'),
    });
  } catch (err) {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  }

  if (out) {
    fs.writeFileSync(out, JSON.stringify(index, null, 1) + '\n');
  }

  for (const cls of index.classes) {
    console.log(
      `${pad(cls.total, 4)}  ${pad(cls.perpetualClassCode, 16)} ${pad(cls.bands.join('+') || '∅', 14)} ${cls.className}`
    );
  }
  console.log(
    `\n${index.totals.classes} classes · ${index.totals.pilots} pilotes · ` +
      `${index.totals.bands} bandes · ${index.totals.splitBands} bandes scindées`
  );
  if (index.splitBands.length) {
    for (const split of index.splitBands) {
      console.log(`  scindée : ${split.key} → ${split.classes.join(' / ')}`);
    }
  }
  for (const a of index.anomalies) {
    console.log(`  ⚠ ${a.code} : ${a.message}`);
  }
  if (out) console.log(`\nécrit : ${out}`);
}

if (require.main === module) main(process.argv);

module.exports = { writeAtomic, toSlimIndex, buildIndex, buildCollection, readDir, readRows, readCells, cellText, bandsFor, contains, COLUMNS };
