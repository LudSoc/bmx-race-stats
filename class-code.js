'use strict';

const CATS = (require('./categories-ref.json').categories) || {};

function inferClassSex(competitors) {
  let f = 0;
  let m = 0;
  for (const c of competitors || []) {
    if (!c) continue;
    if (c.gender === 0) f++;
    else if (c.gender === 1) m++;
  }
  if (f && m) return 'X';
  if (f) return 'F';
  if (m) return 'M';
  return '';
}

function trancheBase(trancheKey) {
  const k = String(trancheKey || '');
  let m = k.match(/^[fg](U\d+N?)$/i);
  if (m) return m[1].toUpperCase();
  m = k.match(/^(u\d+N?)$/i);
  if (m) return m[1].toUpperCase();
  m = k.match(/^(u\d+)[fh]$/i);
  if (m) return m[1].toUpperCase();
  return '';
}

function scoreCode(code) {
  let score = code.length;
  if (/^U\d+$/.test(code)) score -= 100;
  else if (/^U\d+(?:FR|GR|HR|F|G|H)$/.test(code)) score -= 50;
  return score;
}

function pickCode(codes) {
  let best = null;
  for (const code of codes) {
    if (best == null || scoreCode(code) < scoreCode(best) ||
        (scoreCode(code) === scoreCode(best) && code.localeCompare(best) < 0)) {
      best = code;
    }
  }
  return best;
}

function sameLevelAndSex(code, entry, sex) {
  const candidate = CATS[code];
  return !!candidate && candidate.sex === sex && candidate.level === entry.level;
}

function directCounterpart(code, entry, sex) {
  const swaps = sex === 'M'
    ? [[/FR$/, 'GR'], [/FNR$/, 'GNR'], [/F$/, 'G'], [/F$/, 'H'], [/F/, 'G'], [/F/, 'H']]
    : [[/GR$/, 'FR'], [/GNR$/, 'FNR'], [/G$/, 'F'], [/H$/, 'F'], [/G/, 'F'], [/H/, 'F']];
  for (const [pattern, replacement] of swaps) {
    const candidate = code.replace(pattern, replacement);
    if (candidate !== code && sameLevelAndSex(candidate, entry, sex)) return candidate;
  }
  return null;
}

function familyCounterpart(entry, sex) {
  const base = trancheBase(entry.trancheKey);
  if (!base) return null;
  const expected = `${sex === 'F' ? 'f' : 'g'}${base.toLowerCase()}`;
  const all = [];
  const preferred = [];
  for (const [code, candidate] of Object.entries(CATS)) {
    if (candidate.sex !== sex || candidate.level !== entry.level) continue;
    if (trancheBase(candidate.trancheKey) !== base) continue;
    all.push(code);
    if (String(candidate.trancheKey).toLowerCase() === expected) preferred.push(code);
  }
  return pickCode(preferred.length ? preferred : all);
}

function mixedCounterpart(entry) {
  const base = trancheBase(entry.trancheKey);
  if (!base) return null;
  const codes = [];
  for (const [code, candidate] of Object.entries(CATS)) {
    if (candidate.sex !== 'X' || candidate.level !== entry.level) continue;
    if (trancheBase(candidate.trancheKey) !== base) continue;
    codes.push(code);
  }
  return pickCode(codes);
}

function normalizeClassCode(code, sex) {
  if (!code || (sex !== 'F' && sex !== 'M' && sex !== 'X')) return code;
  const entry = CATS[code];
  if (!entry || entry.sex === sex) return code;
  if (entry.sex !== 'F' && entry.sex !== 'M' && entry.sex !== 'X') return code;

  let target = null;
  if (sex === 'X') target = mixedCounterpart(entry);
  else target = directCounterpart(code, entry, sex) || familyCounterpart(entry, sex);
  return target || code;
}

module.exports = { inferClassSex, normalizeClassCode };
