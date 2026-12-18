'use strict';

// Collecte les pages Engagés + résultats de Lona Racing pour toutes les épreuves
// listées sur la page d'accueil, et les range dans un dossier (défaut .cache/lona) :
//   - <AAAA-MM-JJ>__<slug>.html : grille A3 réduite aux cellules de données
//     (même format que tests/fixtures/lona-engages-*.html) ;
//   - <AAAA-MM-JJ>__<slug>.results.json : un classement par catégorie
//     ({ className, rows: [{ name, plate, rank }] }) lu sur le bouton « Courses » ;
//   - manifest.json : [{ name, date, club, file, results, url }] pour build-lona.js --dir.
//
// Lona est une application WEBDEV qui ne rend rien sans JavaScript : ce crawl
// passe par un navigateur. Playwright n'est pas une dépendance du projet ;
// l'installer à côté (npm i playwright-core) ou fournir NODE_PATH.
//
// Usage : node tools/crawl-lona.cjs [--out .cache/lona] [--limit N]

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BASE = 'https://lona-racing.fr/';

function loadPlaywright() {
  try {
    return require('playwright-core');
  } catch {}
  try {
    return require('playwright');
  } catch {}
  throw new Error(
    'playwright-core introuvable — installer le paquet (npm i playwright-core) ou passer NODE_PATH vers son dossier node_modules.'
  );
}

const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Texte de chaque cellule A3, groupé par ligne, dans l'ordre des colonnes.
async function readGrid(page) {
  return page.evaluate(() => {
    const rows = new Map();
    for (const el of document.querySelectorAll('div[id^="A3_"]')) {
      const m = /^A3_(\d+)_(\d+)$/.exec(el.id);
      if (!m) continue;
      const row = Number(m[1]);
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push({ c: Number(m[2]), text: el.innerText.replace(/\s+/g, ' ').trim() });
    }
    return [...rows.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, cols]) => cols.sort((a, b) => a.c - b.c));
  });
}

function renderPage(ev, iso, grid) {
  const lines = grid.map(
    (cols, r) =>
      '<tr>' +
      cols.map((c) => `<td><div id="A3_${r}_${c.c}">${esc(c.text)}</div></td>`).join('') +
      '</tr>'
  );
  return (
    '<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8"><title>' +
    esc(ev.name) +
    ' — ' +
    (iso || '') +
    '</title></head>\n<body>\n<!-- Liste des engagés Lona Racing, grille A3 réduite aux cellules de données -->\n<table>\n' +
    lines.join('\n') +
    '\n</table>\n</body></html>\n'
  );
}

async function readCategoryRows(page) {
  return page.evaluate(() => {
    const out = [];
    for (let r = 0; r < 500; r += 1) {
      if (!document.querySelector(`#A212_${r}_3`)) continue;
      const cell = (c) => {
        const el = document.querySelector(`#A212_${r}_${c}`);
        return el ? el.innerText.replace(/\s+/g, ' ').trim() : '';
      };
      out.push({ rank: cell(3), name: cell(4), plate: cell(6) });
    }
    return out;
  });
}

const normName = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

async function readCategoryList(page) {
  return page.evaluate(() => {
    const out = [];
    for (let r = 1; r <= 80; r += 1) {
      const el = document.querySelector(`#zrl_${r}_ATT_A159_1`);
      if (el) out.push({ r, name: el.value });
    }
    return out;
  });
}

// Classe une à une les catégories de l'épreuve ouverte pour lire le classement.
// L'ordre de la liste change après chaque retour : on repart toujours du nom
// pas encore lu, et le nom retenu est celui relu dans #A130 après le clic.
async function collectResults(page) {
  const total = await page.evaluate(() =>
    Number((document.querySelector('input[name="_A152_OCC"]') || {}).value || 0)
  );
  const categories = [];
  const seen = new Set();
  let prevSig = '';
  for (let guard = 0; guard < total + 2 && seen.size < total; guard += 1) {
    const list = await readCategoryList(page);
    const next = list.find((c) => !seen.has(normName(c.name)));
    if (!next) break;
    await page.locator(`#c-${next.r}-A150`).click();
    await page.waitForTimeout(1200);
    await page.waitForFunction(
      (prev) => {
        const heading = document.querySelector('#A130');
        const occ = document.querySelector('input[name="_A212_OCC"]');
        if (!heading || !/^CATEGORIE\s*:/i.test(heading.innerText.trim()) || !occ) return false;
        const n = Number(occ.value);
        if (!(n > 0)) return false;
        let rows = 0;
        let named = 0;
        let first = '';
        for (let i = 0; i < 500; i += 1) {
          if (!document.querySelector(`#A212_${i}_3`)) continue;
          const nm = document.querySelector(`#A212_${i}_4`);
          const name = nm ? nm.innerText.trim() : '';
          if (name) named += 1;
          if (!rows) first = name;
          rows += 1;
        }
        return rows === n && named === n && `${rows}|${first}` !== prev;
      },
      prevSig,
      { timeout: 15000 }
    );
    const heading = await page.evaluate(() => {
      const text = document.querySelector('#A130').innerText.replace(/\s+/g, ' ').trim();
      return text.replace(/^CATEGORIE\s*:\s*/i, '');
    });
    const rows = await readCategoryRows(page);
    prevSig = `${rows.length}|${rows[0] ? rows[0].name : ''}`;
    if (heading && !seen.has(normName(heading))) {
      categories.push({ className: heading, rows });
      seen.add(normName(heading));
    }
    if (seen.size < total) {
      await page.locator('#A129').click();
      await page.waitForFunction(
        (n) => {
          const heading = document.querySelector('#A130');
          const occ = document.querySelector('input[name="_A152_OCC"]');
          return (
            heading &&
            heading.innerText.includes('PAR CATEGORIE') &&
            occ &&
            Number(occ.value) === n &&
            document.querySelector('#c-1-A150')
          );
        },
        total,
        { timeout: 20000 }
      );
      await page.waitForTimeout(300);
    }
  }
  return categories;
}

async function openCourseResults(page, k) {
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(2500);
  const courseBtn = page.locator('button.BTN-Defaut').nth(k);
  if (!(await courseBtn.count())) throw new Error('bouton Courses absent');
  await courseBtn.scrollIntoViewIfNeeded();
  await courseBtn.click();
  await page.waitForFunction(
    () => {
      const heading = document.querySelector('#A130');
      return heading && document.querySelector('#zrl_1_ATT_A159_1');
    },
    { timeout: 30000 }
  );
  await page.waitForFunction(
    () =>
      document.readyState === 'complete' &&
      typeof window.clWDUtil === 'object' &&
      typeof window._PAGE_ === 'object',
    { timeout: 30000 }
  );
  return collectResults(page);
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? null : args[i + 1];
  };
  const outDir = path.resolve(opt('out') || path.join(ROOT, '.cache', 'lona'));
  const limit = opt('limit') ? Number(opt('limit')) : Infinity;
  const resultsOnly = args.includes('--results-only');
  const { chromium } = loadPlaywright();

  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1700, height: 1100 } });

  if (resultsOnly) {
    const manifestFile = path.join(outDir, 'manifest.json');
    if (!fs.existsSync(manifestFile)) throw new Error(`manifeste introuvable : ${manifestFile}`);
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    for (let k = 0; k < manifest.length; k += 1) {
      const row = manifest[k];
      const resultsFile = row.results || row.file.replace(/\.html$/, '.results.json');
      if (fs.existsSync(path.join(outDir, resultsFile))) continue;
      try {
        const categories = await openCourseResults(page, k);
        fs.writeFileSync(path.join(outDir, resultsFile), JSON.stringify(categories, null, 1) + '\n');
        row.results = resultsFile;
        console.log(`${k + 1}/${manifest.length} ${row.date} ${row.name} → ${resultsFile} (${categories.length} classements)`);
      } catch (err) {
        console.log(`  ! résultats indisponibles pour ${row.name} : ${err.message}`);
      }
    }
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + '\n');
    await browser.close();
    return;
  }

  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(3000);

  // Lignes du calendrier : #zrl_<n>_A18 (date), A17 (nom), A20 (club).
  const events = await page.evaluate(() => {
    const out = [];
    for (let i = 1; i <= 100; i += 1) {
      const name = document.querySelector(`#zrl_${i}_A17`);
      if (!name) continue;
      out.push({
        index: i,
        name: name.innerText.trim(),
        date: ((document.querySelector(`#zrl_${i}_A18`) || {}).innerText || '').trim(),
        club: ((document.querySelector(`#zrl_${i}_A20`) || {}).innerText || '').trim(),
      });
    }
    return out;
  });
  console.log(`${events.length} épreuves listées`);

  const manifest = [];
  for (let k = 0; k < Math.min(events.length, limit); k += 1) {
    const ev = events[k];
    const [d, m, y] = (ev.date || '').split('/');
    const iso = d && m && y ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : null;
    const file = `${iso || 'sans-date'}__${slug(ev.name)}.html`;
    try {
      await page.goto(BASE, { waitUntil: 'networkidle', timeout: 90000 });
      await page.waitForTimeout(2500);
      const btn = page.getByRole('button', { name: 'Engagés' }).nth(k);
      if (!(await btn.count())) throw new Error('bouton Engagés absent');
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
      await page.waitForTimeout(1500);
      try {
        await page.waitForFunction(
          () => {
            const cell = document.querySelector('div[id^="A3_"][id$="_8"]');
            return cell && cell.innerText.trim().length > 3;
          },
          { timeout: 25000 }
        );
      } catch {
        console.log(`  ! pas de grille A3 pour ${ev.name}`);
      }
      await page.waitForTimeout(800);
      const grid = await readGrid(page);
      fs.writeFileSync(path.join(outDir, file), renderPage(ev, iso, grid));
      const pilots = grid.filter((cols) => (cols.find((c) => c.c === 8) || {}).text).length;
      const url = page.url();
      const resultsFile = file.replace(/\.html$/, '.results.json');
      let categories = [];
      try {
        categories = await openCourseResults(page, k);
        fs.writeFileSync(path.join(outDir, resultsFile), JSON.stringify(categories, null, 1) + '\n');
      } catch (err) {
        console.log(`  ! résultats indisponibles pour ${ev.name} : ${err.message}`);
      }
      manifest.push({ name: ev.name, date: iso, club: ev.club, file, results: resultsFile, url });
      console.log(`${k + 1}/${events.length} ${iso} ${ev.name} → ${file} (${pilots} lignes, ${categories.length} classements)`);
    } catch (err) {
      console.log(`  ✗ ${ev.name} : ${err.message}`);
    }
  }

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  console.log(`\n${manifest.length} pages écrites dans ${outDir}`);
  await browser.close();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  });
}

module.exports = { slug, renderPage, readGrid };
