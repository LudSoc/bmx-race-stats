'use strict';

// Garde-fou avant publication sur R2 (workflow build-index.yml).
// Refuse de publier un index vide, illisible ou anormalement réduit : dans ce
// cas les index déjà sur R2 (ceux de la semaine précédente) restent en place.
//
// Pour chaque base (ex. « pilots-index ») :
//   - <base>.json doit être un JSON valide, avec au moins 1 épreuve si le
//     fichier en contient une liste (`events`) ou des classes (`classes`) ;
//   - <base>.events.ndjson (s'il existe) : chaque ligne doit être du JSON ;
//   - la taille ne doit pas tomber sous 90 % de celle de la meta précédente
//     (<base>.meta.json à HEAD, donc la dernière publication réussie) — les
//     metas ne portent pas de nombre d'épreuves, la taille en est le proxy ;
//   - la meta fraîche doit décrire exactement le fichier présent (sha256).
// Une base sans meta précédente (premier run) n'a pas de contrôle de taille.
//
// Usage : node tools/check-publish.cjs [--dir .] base1 base2 …
// Code de sortie : 0 = tout est publiable, 1 = au moins un contrôle échoue.

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { execFileSync } = require('child_process');

const MIN_RATIO = 0.9;

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// Meta de la dernière publication (commit HEAD) ; null si absente.
function gitPrevMeta(base, dir) {
  try {
    const out = execFileSync('git', ['show', `HEAD:${path.posix.join(dir === '.' ? '' : dir, base + '.meta.json')}`], {
      cwd: dir, stdio: ['ignore', 'pipe', 'ignore'],
    });
    return JSON.parse(out.toString());
  } catch {
    return null;
  }
}

function checkBase(base, { dir = '.', prevMeta = gitPrevMeta(base, dir) } = {}) {
  const errors = [];
  const file = path.join(dir, base + '.json');
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch {
    return [`${base}.json absent`];
  }
  let doc;
  try {
    doc = JSON.parse(buf.toString('utf8'));
  } catch (e) {
    return [`${base}.json : JSON invalide (${e.message})`];
  }
  if (Array.isArray(doc.events) && doc.events.length === 0) errors.push(`${base}.json : 0 épreuve`);
  if (doc.classes !== undefined && (typeof doc.classes !== 'object' || !Object.keys(doc.classes).length)) {
    errors.push(`${base}.json : aucune classe`);
  }

  const checkSize = (label, size, prev) => {
    if (prev && Number.isFinite(prev.sizeBytes) && size < prev.sizeBytes * MIN_RATIO) {
      errors.push(`${label} : ${size} octets, soit moins de ${MIN_RATIO * 100} % des ${prev.sizeBytes} octets de la publication précédente`);
    }
  };
  checkSize(`${base}.json`, buf.length, prevMeta && prevMeta.index);

  const ndjson = path.join(dir, base + '.events.ndjson');
  if (fs.existsSync(ndjson)) {
    const nbuf = fs.readFileSync(ndjson);
    const lines = nbuf.toString('utf8').split('\n').filter(Boolean);
    if (!lines.length) errors.push(`${base}.events.ndjson : vide`);
    for (let i = 0; i < lines.length; i += 1) {
      try { JSON.parse(lines[i]); } catch { errors.push(`${base}.events.ndjson : ligne ${i + 1} invalide`); break; }
    }
    checkSize(`${base}.events.ndjson`, nbuf.length, prevMeta && prevMeta.events);
  }

  const metaFile = path.join(dir, base + '.meta.json');
  if (fs.existsSync(metaFile)) {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (meta.index && meta.index.sha256 !== sha256(buf)) errors.push(`${base}.meta.json : sha256 ≠ ${base}.json`);
  }
  return errors;
}

function main(argv) {
  const args = argv.slice(2);
  let dir = '.';
  const bases = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--dir') dir = args[++i];
    else bases.push(args[i]);
  }
  if (!bases.length) {
    console.error('usage : node tools/check-publish.cjs [--dir .] base1 base2 …');
    process.exit(2);
  }
  let failed = false;
  for (const base of bases) {
    const errors = checkBase(base, { dir });
    if (errors.length) {
      failed = true;
      for (const e of errors) console.error(`::error::garde-fou publication — ${e}`);
    } else {
      console.log(`OK  ${base}`);
    }
  }
  if (failed) {
    console.error('Publication interrompue : les index sur R2 restent ceux de la semaine précédente.');
    process.exit(1);
  }
}

if (require.main === module) main(process.argv);

module.exports = { checkBase, MIN_RATIO };
