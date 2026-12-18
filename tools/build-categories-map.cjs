'use strict';

// Génère categories-2026.json : la grille FFC 2026 sert de pivot unique.
//
// Trois sources y sont raccordées par tranche d'âge :
//   - categories-ref.json  (codes Sqorz, 206 codes FR)
//   - lrp-categories.json  (libellés LRP 2026)
//   - lona-racing.fr       (catégories d'engagés, relevé Montmélian 01/11/2026)
//
// La grille FFC 2026 (âge = année de l'épreuve − année de naissance) est la
// seule autorité sur les bornes d'âge. Les tranches du référentiel Sqorz sont
// des intervalles d'âge explicites (une organisation peut fusionner deux bandes
// officielles : « Homme 17/24 » = U19 + U23), donc chaque tranche est décrite
// ici par ses bornes, puis recoupée avec les bandes de la grille.
//
// Usage : node tools/build-categories-map.cjs [--check]

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'categories-2026.json');
const CHECK = process.argv.includes('--check');

// Année de référence : la grille FFC est publiée par saison, les bandes d'âge
// sont stables mais les années de naissance se recalculent à chaque saison.
const EVENT_YEAR = 2026;

// --- Grille FFC 2026 (année de naissance → catégorie) -----------------------
// FFC 2026, art. 6.1.002 : catégorie d'âge = âge atteint dans l'année.
const GRID = [
  { code: 'U7', label: 'U7', ages: [5, 6] },
  { code: 'U9', label: 'U9', ages: [7, 8] },
  { code: 'U11', label: 'U11', ages: [9, 10] },
  { code: 'U13', label: 'U13', ages: [11, 12] },
  { code: 'U15', label: 'U15', ages: [13, 14] },
  { code: 'U17', label: 'U17', ages: [15, 16] },
  { code: 'U19', label: 'U19', ages: [17, 18] },
  { code: 'U23', label: 'U23', ages: [19, 22] },
  { code: 'SENIOR', label: 'Sénior 23-29', ages: [23, 29] },
  { code: 'MASTER', label: 'Master 30 et +', ages: [30, null] },
];

// --- Tranches du référentiel Sqorz, décrites en âge ------------------------
// [clé, sexe, format, bornes d'âge, note éventuelle]
const TRANCHES = [
  ['fU7', 'F', '20p', [5, 6]],
  ['gU7', 'M', '20p', [5, 6]],
  ['u7', 'X', '20p', [5, 6], 'Classe U7 sans sexe (libellés mixtes).'],
  ['fU9', 'F', '20p', [7, 8]],
  ['gU9', 'M', '20p', [7, 8]],
  ['u9', 'X', '20p', [7, 8], 'Classe U9 sans sexe (libellés mixtes).'],
  ['fU11', 'F', '20p', [9, 10]],
  ['gU11', 'M', '20p', [9, 10]],
  ['gU11N', 'M', '20p', [9, 10], 'Suffixe N = niveau national, pas une tranche d’âge.'],
  ['u11', 'X', '20p', [9, 10], 'Classe U11 sans sexe (libellés mixtes).'],
  ['fU13', 'F', '20p', [11, 12]],
  ['gU13', 'M', '20p', [11, 12]],
  ['gU13N', 'M', '20p', [11, 12], 'Suffixe N = niveau national.'],
  ['u13', 'X', '20p', [11, 12], 'Classe U13 sans sexe (libellés mixtes).'],
  ['fU15', 'F', '20p', [13, 14]],
  ['gU15', 'M', '20p', [13, 14]],
  ['gU15N', 'M', '20p', [13, 14], 'Suffixe N = niveau national.'],
  ['u15', 'X', '20p', [13, 14], 'Classe U15 sans sexe (libellés mixtes).'],
  ['fU17', 'F', '20p', [15, 16]],
  ['gU17', 'M', '20p', [15, 16]],
  ['gU17N', 'M', '20p', [15, 16], 'Suffixe N = niveau national.'],
  ['u17', 'X', '20p', [15, 16], 'Classe U17 sans sexe (libellés mixtes).'],
  ['u19f', 'F', '20p', [17, 18]],
  ['u19h', 'M', '20p', [17, 18]],
  ['u23f', 'F', '20p', [19, 22]],
  ['u23h', 'M', '20p', [19, 22]],
  ['f15p', 'F', '20p', [15, null], 'Femme 15+ (orga de club, ESC Bicross).'],
  ['f17-24', 'F', '20p', [17, 24], 'Bande U19+U23 et 23-24 ans.'],
  ['f17p', 'F', '20p', [17, null], 'Femme 17+ : ouverte, seule tranche F couvrant 23-24 ans.'],
  ['f25p', 'F', '20p', [25, null]],
  ['m17-24', 'M', '20p', [17, 24], 'Bande U19+U23 et 23-24 ans.'],
  ['m17-29', 'M', '20p', [17, 29], 'Open 17/29 (Bretagne).'],
  ['m17p', 'M', '20p', [17, null], 'Homme 17+ (indoor).'],
  ['m25-29', 'M', '20p', [25, 29]],
  ['m30-39', 'M', '20p', [30, 39]],
  ['m30p', 'M', '20p', [30, null], 'Master 30+ : aucune tranche 40+ en 20″ au référentiel.'],
  ['mOpen', 'M', '20p', [null, null], 'Open toutes tranches (code détourné, Bretagne).'],
  ['ef', 'F', '20p', [19, null], 'Élite = niveau, pas une bande d’âge de la grille.'],
  ['eh', 'M', '20p', [19, null], 'Élite = niveau, pas une bande d’âge de la grille.'],
  ['sf', 'F', '20p', [null, null], 'Supercross : classe ouverte réservée (derby).'],
  ['sg', 'M', '20p', [null, null], 'Supercross : classe ouverte réservée (derby).'],
  ['tt', 'X', 'tt', [15, null], 'Contre-la-montre chronométré, format hors Annexe 2/3.'],
  ['crU15F', 'F', 'cruiser', [13, 14]],
  ['crU15G', 'M', 'cruiser', [13, 14]],
  ['crU17F', 'F', 'cruiser', [15, 16]],
  ['crU17G', 'M', 'cruiser', [15, 16]],
  ['crU19F', 'F', 'cruiser', [17, 18]],
  ['crF17-29', 'F', 'cruiser', [17, 29]],
  ['crF30p', 'F', 'cruiser', [30, null]],
  ['crM17-24', 'M', 'cruiser', [17, 24]],
  ['crM17-29', 'M', 'cruiser', [17, 29]],
  ['crM25-29', 'M', 'cruiser', [25, 29]],
  ['crM30-39', 'M', 'cruiser', [30, 39]],
  ['crM40-44', 'M', 'cruiser', [40, 44]],
  ['crM40p', 'M', 'cruiser', [40, null]],
  ['crM45p', 'M', 'cruiser', [45, null]],
  ['crOpenF', 'F', 'cruiser', [null, null], 'Cruiser open (13/29 ou 30+ selon l’orga).'],
  ['crOpenM', 'M', 'cruiser', [null, null], 'Cruiser open (13/29, 30+ ou 34 et moins selon l’orga).'],
];

// --- Catégories Lona Racing -------------------------------------------------
// Catalogue de la saison 2026 : les 76 libellés rencontrés sur les 18 épreuves
// (5 304 engagés) des pages Engagés. Deux familles de libellés cohabitent :
//   - les libellés de club, qui encodent l’année de naissance
//     (« Minis 1 (G de 2017) », « Les as du guidon - 40 ans et + (de 1986 et -) ») ;
//   - les libellés FFC, qui encodent la bande d’âge (« U9 Garçon »,
//     « Homme 17/29 », « Cruiser Homme 45 et + »).
// Les bornes d’âge sont toujours recoupées avec la grille FFC ; `birthYears`
// n’est qu’une projection (année de l’épreuve − âge) pour les codes stables.
// trancheKeys : tranches Sqorz couvrant la classe (jamais fusionnées avec une
// autre source : Lona scinde parfois une seule bande FFC en deux courses).
const LONA_SEASON = {
  season: EVENT_YEAR,
  events: 18,
  pilots: 5304,
  url: 'https://lona-racing.fr/',
  source: 'relevé des pages Engagés de la saison 2026 (18 épreuves)',
};

const LONA_CLASSES = [
  { label: 'U7 et U9 Garçon + Fille', sex: 'X', birthYears: [2018, 2021], count: 50, trancheKeys: ['u7', 'u9'], note: 'Classe mixte : garçons et filles dans la même course.' },
  { label: 'U11 et U13 Garçon et Fille', sex: 'X', birthYears: [2014, 2017], count: 26, trancheKeys: ['u11', 'u13'], note: 'Classe mixte : garçons et filles dans la même course.' },
  { label: 'U15 et + Garçon et Fille + Cruiser', sex: 'X', birthYears: [2013, null], count: 22, format: 'cruiser', trancheKeys: ['crU15F', 'crU15G', 'crU17F', 'crU17G', 'crF17-29', 'crF30p', 'crM17-29', 'crM30-39', 'crM40p'], note: 'Classe mixte : garçons et filles dans la même course.' },
  { label: 'U9 Garçon', sex: 'M', birthYears: [2018, 2019], count: 804, trancheKeys: ['gU9'] },
  { label: 'U13 Garçon', sex: 'M', birthYears: [2014, 2015], count: 690, trancheKeys: ['gU13'] },
  { label: 'U11Garçon', sex: 'M', birthYears: [2016, 2017], count: 673, trancheKeys: ['gU11'] },
  { label: 'U15 Garçon', sex: 'M', birthYears: [2012, 2013], count: 545, trancheKeys: ['gU15'] },
  { label: 'U17 Garçon', sex: 'M', birthYears: [2010, 2011], count: 329, trancheKeys: ['gU17'] },
  { label: 'U7 Garçon', sex: 'M', birthYears: [2020, 2021], count: 325, trancheKeys: ['gU7'] },
  { label: 'Cruiser Homme', sex: 'M', birthYears: [null, null], count: 169, format: 'cruiser', trancheKeys: ['crOpenM'] },
  { label: 'U11 Fille', sex: 'F', birthYears: [2016, 2017], count: 130, trancheKeys: ['fU11'] },
  { label: 'Homme 30 et +', sex: 'M', birthYears: [1996, null], count: 113, trancheKeys: ['m30p'] },
  { label: 'U13 Fille', sex: 'F', birthYears: [2014, 2015], count: 98, trancheKeys: ['fU13'] },
  { label: 'U11 Garçon Novice', sex: 'M', birthYears: [2016, 2017], count: 93, trancheKeys: ['gU11'], note: 'Novice : niveau, pas une tranche d’âge.' },
  { label: 'U9 Fille', sex: 'F', birthYears: [2018, 2019], count: 78, trancheKeys: ['fU9'] },
  { label: 'Homme 17 ans et +', sex: 'M', birthYears: [2009, null], count: 77, trancheKeys: ['m17p'] },
  { label: 'U15 Fille et +', sex: 'F', birthYears: [2013, null], count: 71, trancheKeys: ['fU15', 'f15p'] },
  { label: 'Homme 17/29', sex: 'M', birthYears: [1997, 2009], count: 61, trancheKeys: ['m17-29'] },
  { label: 'U19 Homme', sex: 'M', birthYears: [2008, 2009], count: 43, trancheKeys: ['u19h'] },
  { label: 'U13-U15 Garçon Novice', sex: 'M', birthYears: [2012, 2015], count: 41, trancheKeys: ['gU13', 'gU15'] },
  { label: 'Piou-Piou (G de 2019)', sex: 'M', birthYears: [2019, 2019], count: 37, trancheKeys: ['gU9'] },
  { label: 'Piccolos (G de 2020 et 2021)', sex: 'M', birthYears: [2020, 2021], count: 36, trancheKeys: ['gU7'] },
  { label: 'Homme 19/24', sex: 'M', birthYears: [2002, 2007], count: 34, trancheKeys: ['m17-24'] },
  { label: 'U7 Fille', sex: 'F', birthYears: [2020, 2021], count: 32, trancheKeys: ['fU7'] },
  { label: 'Minis 2 (G de 2016)', sex: 'M', birthYears: [2016, 2016], count: 32, trancheKeys: ['gU11'] },
  { label: 'Poussins (G de 2018)', sex: 'M', birthYears: [2018, 2018], count: 31, trancheKeys: ['gU9'] },
  { label: 'Minis 1 (G de 2017)', sex: 'M', birthYears: [2017, 2017], count: 28, trancheKeys: ['gU11'] },
  { label: 'U15 Fille', sex: 'F', birthYears: [2012, 2013], count: 27, trancheKeys: ['fU15'] },
  { label: 'Cruiser Homme 17 ans et +', sex: 'M', birthYears: [2009, null], count: 26, format: 'cruiser', trancheKeys: ['crM17-29', 'crM30-39', 'crM40p'] },
  { label: 'Cruiser Homme 45 et +', sex: 'M', birthYears: [1981, null], count: 26, format: 'cruiser', trancheKeys: ['crM45p'] },
  { label: 'Cruiser Homme 15 ans et +', sex: 'M', birthYears: [2011, null], count: 25, format: 'cruiser', trancheKeys: ['crU17G', 'crM17-29', 'crM30-39', 'crM40p'] },
  { label: 'Cruiser Femme 17 ans et +', sex: 'F', birthYears: [2009, null], count: 25, format: 'cruiser', trancheKeys: ['crF17-29', 'crF30p'] },
  { label: 'U7 et U9 Fille', sex: 'F', birthYears: [2018, 2021], count: 21, trancheKeys: ['fU7', 'fU9'] },
  { label: 'Cruiser Femme', sex: 'F', birthYears: [null, null], count: 20, format: 'cruiser', trancheKeys: ['crOpenF'] },
  { label: 'U13 + U15 Fille', sex: 'F', birthYears: [2012, 2015], count: 19, trancheKeys: ['fU13', 'fU15'] },
  { label: 'Cruiser Homme 30/39', sex: 'M', birthYears: [1987, 1996], count: 19, format: 'cruiser', trancheKeys: ['crM30-39'] },
  { label: 'Cadets 1 (G de 2015)', sex: 'M', birthYears: [2015, 2015], count: 19, trancheKeys: ['gU13'] },
  { label: 'Juniors CDL (G de 2010 et 2011)', sex: 'M', birthYears: [2010, 2011], count: 18, trancheKeys: ['gU17'] },
  { label: 'Les as du guidon - 40 ans et + (de 1986 et -)', sex: 'M', birthYears: [1986, null], count: 18, trancheKeys: ['m30p'] },
  { label: 'Cruiser Homme 17/29', sex: 'M', birthYears: [1997, 2009], count: 17, format: 'cruiser', trancheKeys: ['crM17-29'] },
  { label: 'Cruiser Femme 30 et +', sex: 'F', birthYears: [1996, null], count: 17, format: 'cruiser', trancheKeys: ['crF30p'] },
  { label: 'Ecoliers (G de 2012 et 2013)', sex: 'M', birthYears: [2012, 2013], count: 17, trancheKeys: ['gU15'] },
  { label: 'Cadets 2 (G de 2014)', sex: 'M', birthYears: [2014, 2014], count: 17, trancheKeys: ['gU13'] },
  { label: 'U17 Cruiser Garçon', sex: 'M', birthYears: [2010, 2011], count: 16, format: 'cruiser', trancheKeys: ['crU17G'] },
  { label: 'U17 FILLE', sex: 'F', birthYears: [2010, 2011], count: 16, trancheKeys: ['fU17'] },
  { label: 'Elites CDL (G de 1997 à 2009)', sex: 'M', birthYears: [1997, 2009], count: 16, trancheKeys: ['m17-24', 'm25-29'] },
  { label: 'Homme 25/29', sex: 'M', birthYears: [1997, 2001], count: 15, trancheKeys: ['m25-29'] },
  { label: 'Homme 17/24', sex: 'M', birthYears: [2002, 2009], count: 14, trancheKeys: ['m17-24'] },
  { label: 'U15 Cruiser Garçon', sex: 'M', birthYears: [2012, 2013], count: 14, format: 'cruiser', trancheKeys: ['crU15G'] },
  { label: 'Cruiser Homme 40/44', sex: 'M', birthYears: [1982, 1986], count: 14, format: 'cruiser', trancheKeys: ['crM40-44'] },
  { label: 'Femme 19 ans et +', sex: 'F', birthYears: [2007, null], count: 14, trancheKeys: ['u23f', 'f25p'] },
  { label: 'U19 Dame', sex: 'F', birthYears: [2008, 2009], count: 12, trancheKeys: ['u19f'] },
  { label: 'U9 -U7 Fille', sex: 'F', birthYears: [2018, 2021], count: 11, trancheKeys: ['fU7', 'fU9'] },
  { label: 'Homme 19 et +', sex: 'M', birthYears: [2007, null], count: 10, trancheKeys: ['eh'], note: 'Open 19+ : aucune tranche d’âge 19+ hors Élite (eh, niveau).' },
  { label: 'U13 -U15Garçon Novice', sex: 'M', birthYears: [2012, 2015], count: 10, trancheKeys: ['gU13', 'gU15'] },
  { label: 'Femmes 13-24 ans (F de 2002 à 2013)', sex: 'F', birthYears: [2002, 2013], count: 10, trancheKeys: ['fU15', 'fU17', 'u19f', 'u23f'] },
  { label: 'Seniors - 30-39 ans (H de 1987 à 1996)', sex: 'M', birthYears: [1987, 1996], count: 10, trancheKeys: ['m30-39'] },
  { label: 'Poussines (F de 2017 à 2019)', sex: 'F', birthYears: [2017, 2019], count: 10, trancheKeys: ['fU9', 'fU11'] },
  { label: 'U9-U7 Fille', sex: 'F', birthYears: [2018, 2021], count: 9, trancheKeys: ['fU7', 'fU9'] },
  { label: 'U 7 et U9 Fille', sex: 'F', birthYears: [2018, 2021], count: 9, trancheKeys: ['fU7', 'fU9'] },
  { label: 'U7-U9 Fille', sex: 'F', birthYears: [2018, 2021], count: 9, trancheKeys: ['fU7', 'fU9'] },
  { label: 'U9 + U7 Fille', sex: 'F', birthYears: [2018, 2021], count: 8, trancheKeys: ['fU7', 'fU9'] },
  { label: 'Jeunes Cruisers (G de 1997 à 2013)', sex: 'M', birthYears: [1997, 2013], count: 8, format: 'cruiser', trancheKeys: ['crU15G', 'crU17G', 'crM17-24', 'crM25-29'] },
  { label: 'Cruiser Dame 17 ans et +', sex: 'F', birthYears: [2009, null], count: 7, format: 'cruiser', trancheKeys: ['crF17-29', 'crF30p'] },
  { label: 'Cruiser Femme 17/29', sex: 'F', birthYears: [1997, 2009], count: 7, format: 'cruiser', trancheKeys: ['crF17-29'] },
  { label: 'Cadettes (F de 2014 à 2016)', sex: 'F', birthYears: [2014, 2016], count: 7, trancheKeys: ['fU11', 'fU13'] },
  { label: 'U15-U17 Fille et Femme 17 +', sex: 'F', birthYears: [2013, null], count: 6, trancheKeys: ['fU15', 'f15p'] },
  { label: 'U17 FILLE et Dame', sex: 'F', birthYears: [2010, 2011], count: 5, trancheKeys: ['fU17'] },
  { label: 'Homme 25 et +', sex: 'M', birthYears: [2001, null], count: 5, trancheKeys: ['m25-29', 'm30p'] },
  { label: 'U15 + U17 Cruiser Garçon + Femme', sex: 'X', birthYears: [2010, 2013], count: 5, format: 'cruiser', trancheKeys: ['crU15G', 'crU15F', 'crU17G', 'crU17F'], note: 'Classe mixte : garçons et filles dans la même course.' },
  { label: 'Cruiser Fille + U17 Fille + Femme 17 ans et +', sex: 'F', birthYears: [2011, null], count: 5, format: 'cruiser', trancheKeys: ['crU17F', 'crF17-29', 'crF30p'] },
  { label: 'U15-U17 Cruiser Fille', sex: 'F', birthYears: [2010, 2013], count: 5, format: 'cruiser', trancheKeys: ['crU15F', 'crU17F'] },
  { label: 'U17 FILLE +Femme 17 et +', sex: 'F', birthYears: [2011, null], count: 5, trancheKeys: ['fU17', 'f17p'] },
  { label: 'Piccolettes (F de 2020 à 2021)', sex: 'F', birthYears: [2020, 2021], count: 5, trancheKeys: ['fU7'] },
  { label: 'U17 FILLE + Femme 17 et +', sex: 'F', birthYears: [2011, null], count: 4, trancheKeys: ['fU17', 'f17p'] },
  { label: 'Femmes 25 ans et + (F de 2001 et -)', sex: 'F', birthYears: [2001, null], count: 4, trancheKeys: ['f25p'] },
];

// --- Utilitaires d'intervalles ---------------------------------------------
const low = (a) => (a[0] == null ? -Infinity : a[0]);
const high = (a) => (a[1] == null ? Infinity : a[1]);
const overlaps = (a, b) => low(a) <= high(b) && low(b) <= high(a);
const contains = (outer, inner) => low(outer) <= low(inner) && high(outer) >= high(inner);

const ageOf = (birthYear) => EVENT_YEAR - birthYear;

function birthYearsFor(ages) {
  const [a, b] = ages;
  if (a == null) return [null, null];
  return b == null ? [null, EVENT_YEAR - a] : [EVENT_YEAR - b, EVENT_YEAR - a];
}

function bandOf(age) {
  return GRID.find((b) => low(b.ages) <= age && high(b.ages) >= age) || null;
}

// Lit le sexe et les années de naissance directement dans le libellé Lona :
// « (G de 2019) », « (F de 2017 à 2019) », « (H de 1987 à 1996) »,
// « (de 1986 et -) » (année de naissance et antérieures).
// Libellés FFC : le sexe est un mot (« U9 Garçon », « Homme 17/29 »,
// « U19 Dame »), sans année de naissance.
function parseLonaLabel(label) {
  const female = /fille|femme|dame/i.test(label);
  const male = /gar[çc]on|homme/i.test(label);
  const sexMatch = label.match(/\((G|H|F) /);
  const sex = female && male ? 'X' : female ? 'F' : male ? 'M' : sexMatch ? (sexMatch[1] === 'F' ? 'F' : 'M') : null;
  const range = label.match(/de (\d{4})(?: (?:à|et) (\d{4}))?/);
  if (!range) return { sex, birthYears: null };
  const first = Number(range[1]);
  if (range[2]) return { sex, birthYears: [first, Number(range[2])] };
  // « de 1986 et - » : année de naissance et antérieures (pas une année seule).
  return { sex, birthYears: /et -/.test(label) ? [first, null] : [first, first] };
}

function trancheRef(key) {
  const spec = TRANCHES.find((t) => t[0] === key);
  if (!spec) throw new Error(`tranche inconnue : ${key}`);
  return spec;
}

// Constats qui ne se déduisent pas des données (relevé terrain, trous de grille).
const STATIC_ANOMALIES = [
  {
    code: 'Jeunes Cruisers (G de 1997 à 2013)',
    level: 'warning',
    message: 'format cruiser déduit du seul libellé — la colonne « Cruiser » de la page Engagés est vide',
  },
  {
    code: 'Les as du guidon - 40 ans et + (de 1986 et -)',
    level: 'info',
    message: 'aucune tranche 40+ en 20″ au référentiel : la classe retombe sur Master 30+ (m30p)',
  },
  {
    code: 'F25+R (categories-ref.json)',
    level: 'info',
    message: 'code senior détourné pour des U11, exclu du référentiel (trancheKey null) — hors grille',
  },
];

// --- Construction -----------------------------------------------------------
const ref = JSON.parse(fs.readFileSync(path.join(ROOT, 'categories-ref.json'), 'utf8'));
const lrp = JSON.parse(fs.readFileSync(path.join(ROOT, 'lrp-categories.json'), 'utf8'));

const anomalies = [...STATIC_ANOMALIES];
const warn = (code, message) => anomalies.push({ code, level: 'warning', message });

const refByCall = new Map();
for (const [code, entry] of Object.entries(ref.categories)) {
  if (!entry.trancheKey) continue;
  if (!refByCall.has(entry.trancheKey)) refByCall.set(entry.trancheKey, []);
  refByCall.get(entry.trancheKey).push(code);
}

const lrpByCall = new Map();
for (const [label, entry] of Object.entries(lrp.categories || {})) {
  if (!lrpByCall.has(entry.trancheKey)) lrpByCall.set(entry.trancheKey, []);
  lrpByCall.get(entry.trancheKey).push(label);
}

const grid = GRID.map((b) => ({
  code: b.code,
  label: b.label,
  ages: b.ages,
  birthYears: birthYearsFor(b.ages),
}));

const tranches = {};
for (const [key, sex, format, ages, note] of TRANCHES) {
  const touched = GRID.filter((b) => overlaps(b.ages, ages));
  const entry = {
    sex,
    format,
    ages,
    bands: touched.map((b) => b.code),
    refCodes: (refByCall.get(key) || []).sort(),
    lrp: (lrpByCall.get(key) || []).sort(),
  };
  // Bande FFC identique à la tranche : c'est le seul cas où les deux se
  // confondent (les autres tranches couvrent plusieurs bandes ou les débordent).
  const exact = GRID.find((b) => low(b.ages) === low(ages) && high(b.ages) === high(ages));
  if (exact) entry.band = exact.code;
  if (note) entry.note = note;
  tranches[key] = entry;
}

// Contrôle : tout code du référentiel doit pointer sur une tranche décrite ici.
for (const [code, entry] of Object.entries(ref.categories)) {
  if (!entry.trancheKey) continue;
  if (!tranches[entry.trancheKey]) {
    throw new Error(`categories-ref.json : ${code} → tranche non décrite « ${entry.trancheKey} »`);
  }
  // Le libellé « N ans » doit tomber dans les bornes de la tranche (grille FFC).
  const m = String(entry.label || '').match(/(\d+) ans/);
  if (m && entry.status !== 'excluded') {
    const age = Number(m[1]);
    const t = tranches[entry.trancheKey];
    if (!(low(t.ages) <= age && high(t.ages) >= age)) {
      warn(`${code} (${entry.label})`, `l’âge ${age} sort de la tranche « ${entry.trancheKey} » (${t.ages[0]}–${t.ages[1] ?? '∞'})`);
    }
  }
}
for (const [label, entry] of Object.entries(lrp.categories || {})) {
  if (!tranches[entry.trancheKey]) {
    throw new Error(`lrp-categories.json : « ${label} » → tranche non décrite « ${entry.trancheKey} »`);
  }
}

// Contrôle : les catégories Lona se recalculent depuis leur libellé.
const lona = {};
let lonaPilots = 0;
for (const cls of LONA_CLASSES) {
  const parsed = parseLonaLabel(cls.label);
  if (parsed.sex !== cls.sex) {
    if (parsed.sex != null) {
      throw new Error(`Lona « ${cls.label} » : sexe du libellé ${parsed.sex} ≠ ${cls.sex}`);
    }
    // Libellé sans marqueur (ex. « Les as du guidon - 40 ans et + ») : le sexe
    // vient des engagés du relevé et doit être reconfirmé à chaque épreuve.
    warn(cls.label, `libellé sans marqueur de sexe — sexe ${cls.sex} déduit des ${cls.count} engagés`);
  }
  // Libellé de club : l’année de naissance y est écrite, elle doit coller.
  // Libellé FFC (« Homme 17/29 ») : pas d’année, seuls les âges font foi.
  const yearsInLabel = /de \d{4}/.test(cls.label);
  if (yearsInLabel) {
    const [y0, y1] = parsed.birthYears || [null, null];
    if (y0 !== cls.birthYears[0] || y1 !== cls.birthYears[1]) {
      throw new Error(`Lona « ${cls.label} » : années ${cls.birthYears} ≠ libellé ${parsed.birthYears}`);
    }
  }
  // Années de naissance les plus récentes = âge minimal (le plus jeune).
  const ages =
    cls.birthYears[0] == null
      ? [null, null]
      : cls.birthYears[1] == null
        ? [ageOf(cls.birthYears[0]), null]
        : [ageOf(cls.birthYears[1]), ageOf(cls.birthYears[0])];
  const format = cls.format || '20p';
  const bands = GRID.filter((b) => overlaps(b.ages, ages)).map((b) => b.code);

  // Libellé FFC : les bandes et l’âge cités doivent tomber dans les bornes.
  if (!yearsInLabel) {
    for (const m of cls.label.matchAll(/U\s?(\d{1,2})(?!\d)/gi)) {
      const band = GRID.find((b) => b.code === `U${m[1]}`);
      if (!band) throw new Error(`Lona « ${cls.label} » : bande U${m[1]} inconnue de la grille`);
      if (!contains(ages, band.ages)) {
        throw new Error(`Lona « ${cls.label} » : la bande ${band.code} sort des bornes ${ages}`);
      }
    }
    const open = cls.label.match(/(\d{1,2})\s*(?:ans\s*)?et\s*\+/i);
    if (open && !/U\s?\d/i.test(cls.label) && Number(open[1]) !== ages[0]) {
      throw new Error(`Lona « ${cls.label} » : âge de départ ${open[1]} ≠ ${ages[0]}`);
    }
  }

  for (const key of cls.trancheKeys) {
    const t = trancheRef(key);
    if (t[2] !== format) throw new Error(`Lona « ${cls.label} » : format de « ${key} » incompatible`);
    if (cls.sex !== 'X' && t[1] !== cls.sex && t[1] !== 'X') {
      throw new Error(`Lona « ${cls.label} » : sexe de « ${key} » incompatible`);
    }
    if (!overlaps(t[3], ages)) throw new Error(`Lona « ${cls.label} » : « ${key} » hors bornes d’âge`);
  }

  // Couverture d'âge : trous = âges de la classe sans aucune tranche Sqorz.
  const missing = [];
  if (ages[0] == null) {
    if (!cls.trancheKeys.some((k) => trancheRef(k)[3][0] == null && trancheRef(k)[3][1] == null)) {
      missing.push('plage ouverte');
    }
  } else {
    const bounds = cls.trancheKeys.map((k) => trancheRef(k)[3]);
    const cap = ages[1] != null ? ages[1] : Math.max(...bounds.map((b) => b[1] ?? ages[0]));
    for (let age = ages[0]; age <= cap; age++) {
      if (!bounds.some((b) => overlaps(b, [age, age]))) missing.push(age);
    }
    if (ages[1] == null) {
      const open = bounds.filter((b) => b[1] == null);
      if (!open.length) missing.push(`≥ ${cap + 1}`);
      else if (open[0][0] > cap + 1) {
        for (let age = cap + 1; age < open[0][0]; age++) missing.push(age);
      }
    }
  }
  if (missing.length) {
    warn(cls.label, `aucune tranche Sqorz pour l’âge ${missing.join(', ')} — classe à ne jamais fusionner`);
  }

  lonaPilots += cls.count;
  lona[cls.label] = {
    sex: cls.sex,
    sexSource: parsed.sex ? 'label' : 'engages',
    format,
    birthYears: cls.birthYears,
    ages,
    bands,
    trancheKeys: cls.trancheKeys,
    // Code lisible et stable : sexe + années de naissance (« 1986- » = et antérieures).
    // Classe sans année (cruiser open) : LONA:MOPEN / LONA:FOPEN.
    code:
      cls.birthYears[0] == null
        ? `LONA:${cls.sex}OPEN`
        : `LONA:${cls.sex}${cls.birthYears[0]}${
            cls.birthYears[1] === cls.birthYears[0] ? '' : '-' + (cls.birthYears[1] ?? '')
          }`,
    ...(cls.note ? { note: cls.note } : {}),
    pilots: cls.count,
  };
}

if (lonaPilots !== LONA_SEASON.pilots) {
  throw new Error(`Lona : ${lonaPilots} pilotes recensés ≠ ${LONA_SEASON.pilots} annoncés`);
}

// Deux libellés peuvent couvrir le même intervalle d’âge (« Homme 17/29 » et
// « Elites CDL (G de 1997 à 2009) ») : le code de base est suffixé #1, #2…
// dans l’ordre alphabétique des libellés. L’identité d’une classe reste son
// libellé Lona ; le code n’est qu’une clé stable et unique.
// Un cruiser de même intervalle qu’une classe 20″ reçoit le suffixe :CR.
const byCode = new Map();
for (const [label, cls] of Object.entries(lona)) {
  if (!byCode.has(cls.code)) byCode.set(cls.code, []);
  byCode.get(cls.code).push(label);
}
for (const [code, labels] of byCode) {
  if (labels.length < 2) continue;
  const cruisers = labels.filter((l) => lona[l].format === 'cruiser');
  const rest = labels.filter((l) => lona[l].format !== 'cruiser');
  if (cruisers.length && rest.length) {
    for (const label of cruisers) lona[label].code = `${code}:CR`;
  }
  rest.sort();
  if (rest.length > 1) {
    rest.forEach((label, i) => {
      lona[label].code = `${code}#${i + 1}`;
    });
  }
  if (cruisers.length || rest.length > 1) {
    warn(code, `${labels.length} libellés pour le même intervalle — codes suffixés : ${labels.sort().join(' / ')}`);
  }
}

// Code Sqorz vers lequel une classe Lona est fusionnée dans l'app Catégorie :
// uniquement si la classe tombe dans UNE seule tranche, sans trou de grille, ni
// « Novice » (niveau, pas une tranche), ni classe mixte/open. Code régional du
// référentiel en priorité (Lona = courses de clubs et de comités).
const SKIP_FFC = new Set(['eh', 'mOpen', 'sg', 'sf', 'crOpenM', 'crOpenF']);
const regionalCode = (trancheKey) => {
  const codes = (tranches[trancheKey].refCodes || []).filter((c) => ref.categories[c] && ref.categories[c].level === 'regional');
  const [lo, hi] = tranches[trancheKey].ages;
  const range = lo != null && hi != null ? `${lo}${hi}` : null;
  return (
    codes.find((c) => /^U\d+[GFH]R$/.test(c)) ||
    (range && codes.find((c) => c.includes(range) && c.endsWith('R'))) ||
    (range && codes.find((c) => c.includes(range))) ||
    codes.find((c) => /^[A-Z]+\d*[+-]?\d*R$/.test(c)) ||
    codes[0] ||
    null
  );
};
const warnedGap = new Set(anomalies.filter((a) => /aucune tranche Sqorz/.test(a.message)).map((a) => a.code));
for (const [label, cls] of Object.entries(lona)) {
  if (cls.trancheKeys.length !== 1 || cls.sex === 'X') continue;
  const key = cls.trancheKeys[0];
  if (SKIP_FFC.has(key) || /novice/i.test(label) || warnedGap.has(label)) continue;
  const code = regionalCode(key);
  if (code) {
    cls.ffcCode = code;
    cls.ffcTranche = key;
  }
}

const output = {
  _meta: {
    title: 'Référentiel unifié des catégories BMX — grille FFC 2026 en pivot',
    version: 1,
    updated: '2026-12-16',
    eventYear: EVENT_YEAR,
    ageRule: 'âge = année de l’épreuve − année de naissance',
    reference: 'FFC 2026, art. 6.1.002 — bandes U7 (5-6) à Master (30 et +)',
    generatedBy: 'tools/build-categories-map.cjs',
    sources: {
      grid: 'ffc.fr / ffcpaca.fr — catégories d’âge 2026',
      sqorz: 'categories-ref.json',
      lrp: 'lrp-categories.json',
      lona: `${LONA_SEASON.source} — ${LONA_SEASON.pilots} engagés`,
    },
    decisionLog: [
      'La grille FFC 2026 borne les âges ; les tranches Sqorz sont des intervalles explicites qui peuvent fusionner plusieurs bandes (m17-24 = U19 + U23 + 23-24 ans).',
      'Une bande FFC scindée en deux courses (Lona, comités) n’est jamais fusionnée : les codes LONA:… restent distincts et portent la tranche en métadonnée.',
      '7FR / 7GR visaient la tranche U7 alors que la grille 2026 place 7 ans en U9 : corrigés (le libellé reste « 7 ans »).',
      'Les catégories Lona se recalculent à chaque saison : les âges sont dérivés de l’année de l’épreuve, le mapping n’est pas figé entre deux grilles FFC.',
      'Lona : deux familles de libellés (club avec année de naissance, FFC avec bande d’âge) sont ramenées aux mêmes bandes FFC ; une classe sans année (cruiser open) reçoit le code LONA:<sexe>OPEN.',
      'Une classe Lona qui tombe dans une seule tranche (hors Novice, open, mixte) porte un ffcCode : code régional Sqorz dans lequel l’app Catégorie la fusionne (ex. « Piou-Piou (G de 2019) » → U9GR). Les classes multi-tranches gardent leur code LONA:….',
      'Deux libellés Lona de même intervalle d’âge reçoivent des codes suffixés #1/#2 : l’identité d’une classe reste son libellé.',
    ],
  },
  grid: {
    eventYear: EVENT_YEAR,
    ageRule: 'âge = année de l’épreuve − année de naissance',
    bands: grid,
  },
  tranches,
  lona: {
    season: LONA_SEASON,
    classes: lona,
    totals: {
      classes: Object.keys(lona).length,
      pilots: lonaPilots,
      events: LONA_SEASON.events,
      multiBandClasses: Object.values(lona).filter((c) => c.bands.length > 1).length,
    },
  },
  anomalies,
};

const serialized = JSON.stringify(output, null, 2) + '\n';

if (CHECK) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (current !== serialized) {
    console.error('categories-2026.json n’est pas à jour — relancer sans --check.');
    process.exit(1);
  }
  console.log('categories-2026.json est à jour.');
} else {
  fs.writeFileSync(OUT, serialized);
  console.log(`categories-2026.json écrit (${Object.keys(tranches).length} tranches, ${Object.keys(lona).length} classes Lona, ${lonaPilots} pilotes).`);
}

for (const a of anomalies) console.log(`  [${a.level}] ${a.code} — ${a.message}`);
