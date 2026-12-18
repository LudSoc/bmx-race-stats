# Architecture — suite BMX-Race

Document de référence (état au 18/12/2026). Il décrit **comment les 7 dépôts, les
sources de données, les builds, R2 et le front s'articulent**. Pour le détail d'une
API ou d'un indice, voir `CLAUDE.md` et `PROJECT-CONTEXT.md` ; pour les specs
fonctionnelles, `docs/superpowers/specs/`.

---

## 1. Les 7 dépôts

> **État réel (décembre 2026) : seul `bmx-race-tools` (le monorepo) est partagé et déployé.**
> Les 5 dépôts d'apps (`sqorz_hub`, `club_stats`, `h2h_stats`, `category_stats`,
> `ranking_stats`) ne sont **plus utilisés** : leur dernier travail date de septembre et
> les apps du monorepo ont évolué depuis (année de naissance, mentions légales, vue
> Catégorie par tranche nationale, CSS mobile…). **Toute évolution des apps se fait dans
> le monorepo.** `sqorz_stats` (`LudSoc/bmx-race-stats`) reste utilisé pour les **builds de
> données et le cron hebdomadaire** (et son Pages sert `common.js` et `categories-ref.json`
> en repli). Les lignes ci-dessous décrivent l'organisation d'origine.

Le dossier de travail `sqorz_tools/` n'est **pas** un dépôt : il regroupe 7 dépôts
git indépendants (un `.gitignore` à la racine protège les secrets en cas de futur
`git init`).

| Dossier | Dépôt GitHub | Rôle |
|---|---|---|
| `sqorz_stats` | `LudSoc/bmx-race-stats` | **Cœur** : app « Stats pilote », **tous les scripts de build des données**, workflow hebdo `build-index.yml`, `common.js` et `theme.css` canoniques, tests. |
| `bmx-race-tools` | `LudSoc/bmx-race-tools` | **Monorepo / site déployé** : copie du hub + des 4 outils (`stats/`, `club/`, `h2h/`, `category/`, `ranking/`). Reçoit les metas d'index via `sync-index-metas.yml`. |
| `sqorz_hub` | `LudSoc/bmx-race-hub` | Page d'accueil / recherche (`hub-search.json`). |
| `club_stats` | `LudSoc/bmx-race-club` | Outil Club. **Source canonique de `clubs.json`**, script `tools/sync-data.sh`. |
| `h2h_stats` | `LudSoc/bmx-race-head2head` | Outil Face-à-face. |
| `category_stats` | `LudSoc/bmx-race-category` | Outil Catégorie. |
| `ranking_stats` | `LudSoc/bmx-race-rankings` | Outil Classement (`perf-rankings.json`). |

### Quelle copie fait foi ?

| Fichier partagé | Copie canonique | Copies | Resynchronisation |
|---|---|---|---|
| `theme.css` | `sqorz_stats` | les 5 autres dépôts + monorepo | `sqorz_stats/tools/sync-theme.sh` (copie locale, puis 1 commit par dépôt) ; test `tests/theme.test.js` |
| `clubs.json` | `club_stats` | `sqorz_stats`, `h2h_stats`, `category_stats`, `ranking_stats`, `bmx-race-tools` | `club_stats/tools/sync-data.sh`. ⚠️ Le workflow hebdo lit la copie du **monorepo** (`bmx-race-tools/clubs.json`, checkout auxiliaire) : elle doit donc être poussée aussi. |
| `common.js` | `sqorz_stats` | aucune : les apps sœurs le chargent en ligne (`https://ludsoc.github.io/bmx-race-stats/common.js`, repli `../sqorz_stats/common.js`) | rien à copier. ⚠️ La copie `bmx-race-tools/common.js` est en retard (champ `age` au lieu de `by`) : elle ne sert que si le monorepo l'utilise directement — à vérifier avant de la supprimer ou la rafraîchir. |
| `perf-rankings.json` | généré par `sqorz_stats` (cron) | `ranking_stats`, `bmx-race-tools/ranking/` | workflows `sync-perf-rankings.yml` (lundi 11h40 UTC) et `sync-index-metas.yml` (11h30) ; `club_stats/tools/sync-data.sh` pour une copie manuelle. |
| `hub-search.json` | généré par `sqorz_stats` (cron) | `sqorz_hub`, `bmx-race-tools/stats/` | workflows `sync-hub-search.yml` (11h40) et `sync-index-metas.yml` (11h30). |
| `*.meta.json` des index | générées par `sqorz_stats` | `bmx-race-tools/stats/` | `sync-index-metas.yml`. |
| `pilots-lrp-2026.json` | importé à la main dans `sqorz_stats` (via `tools/reduce-lrp.cjs`) | `bmx-race-tools/stats/` | `sync-index-metas.yml`. |

> Le dossier `bmx-race-tools/stats/` est une **copie divergente** de `sqorz_stats`
> (scripts de build, `index.html`, gros index figés au 17/09). C'est le site réellement
> servi : une évolution du front de `sqorz_stats` (ex. Lona) n'y arrive que quand
> `stats/index.html` est mis à jour. Voir « Dettes connues ».

---

## 2. Flux de données

```
 SOURCES                    BUILD (sqorz_stats, Node)               PUBLICATION                 FRONT
 ───────                    ─────────────────────────               ───────────                 ─────
 Sqorz  our.sqorz.com ───►  build-index.js ──► pilots-index.json ─┐
  (API JSON)                                 └► uci-index.json    │
                                              └► field-strength-fr│
 JSTiming (UEC)       ───►  build-uec.js ───► uec-index.json      │  garde-fou           ┌─► Cloudflare R2
  (HTML Inertia)                              └► field-strength-uec├─ tools/check-    ───┤   (gros index .json
 uci.org (Coupe du monde)►  build-uciworldcup.js► uci-worldcup-…  │  publish.cjs         │    + .events.ndjson)
 Lona Racing          ───►  tools/crawl-lona.cjs (Chrome)         │                      │
  (WEBDEV, sans API)        └► .cache/lona ► build-lona.js ► lona-index.json ───────────►│
                            tools/build-hub-search.cjs ► hub-search.json ──────────────────► commit (metas + petits
                            tools/build-perf-rankings.cjs ► perf-rankings.json ───────────►  fichiers) dans le dépôt
                                                                                           │
 excluded-pilots.json (HMAC) ─► appliqué par TOUS les builds (build-exclusions.js)         │
                                                                                           ▼
 GitHub Pages (bmx-race-tools) ◄─ sync-index-metas.yml (metas, hub-search, perf-rankings, LRP)
        │
        ▼
 navigateur : index.html ─► lit meta.json (même origine) ─► télécharge l'index sur R2
              (repli : release GitHub, puis fichier local) ─► cache client (Cache API
              `bmx-index-v1`, piloté par le sha256 de la meta) ; service-worker.js : shell
              seulement, JAMAIS les index (liste `NO_CACHE`).
```

Points à retenir :

- **Les gros index ne sont jamais commités** (`.gitignore`) : ils vivent sur R2. Seules
  les `*.meta.json` (sha256, taille, date) sont commitées — elles servent de
  pointeur de fraîcheur au cache client.
- Le front ne fait **aucun appel API au runtime** : tout vient des index.
- Les index secondaires (UCI, UEC, Coupe du monde, Lona, forces de plateau) sont
  **optionnels** : absents, l'app fonctionne sans.
- **Lona dans toute la suite** : `lona-index.json` est publié au **même schéma slim** que
  les autres index. Stats pilote, Catégorie, Club et Face-à-face le chargent comme UCI/UEC
  (`loadIndexCached`, meta `lona-index.meta.json` servie par le Pages de `bmx-race-stats`) ;
  Hub (`hub-search.json`) et Classement (`perf-rankings.json`) l'agrègent au build
  (`tools/build-hub-search.cjs`, `tools/build-perf-rankings.cjs`). Particularités :
  compte `lona` = régional ; catégories `LONA:…` (niveau régional dans Catégorie) ; noms de
  clubs ramenés au code Sqorz par `clubs.json` quand c'est sans ambiguïté (sinon nom Lona
  conservé — les clubs non rapprochés sont listés dans le log du build).
- **Catégories Lona ↔ FFC (app Catégorie)** : `categories-2026.json` (généré par
  `tools/build-categories-map.cjs`, grille FFC 2026 en pivot) relie chaque classe Lona
  à une ou plusieurs tranches d'âge Sqorz. Quand une classe tombe dans **une seule**
  tranche, elle porte un `ffcCode` : le code **régional** Sqorz correspondant
  (« Piou-Piou (G de 2019) », « Poussins (G de 2018) », « U9 Garçon » → `U9GR` ;
  « Homme 19/24 » → `H1724R`…). L'app Catégorie (`catSourceKey`) fusionne alors ces
  courses avec la catégorie Sqorz ; un ancien lien `?cat=LONA:M2019` est redirigé.
  Ne sont **pas** fusionnées (elles gardent leur code `LONA:…`) : classes multi-tranches
  (« U7 et U9 Fille », « Elites CDL »), mixtes, « open », **Novice** (niveau, pas une
  tranche d'âge) et classes avec un trou de grille (« Femme 19 ans et + », 23-24 ans).
  Aujourd'hui 38 classes sur 76 (4 415 pilotes sur 5 304). Le fichier est servi par le
  Pages de `bmx-race-stats` (il suffit qu'il soit commité dans `sqorz_stats`) ; absent,
  l'app garde les codes `LONA:…`. `tools/build-perf-rankings.cjs` applique le même mapping (sinon le Classement afficherait deux « U9 Garçon »). Stats pilote et Club ne l'utilisent pas. **Dans le monorepo**, la vue Catégorie est organisée par tranche nationale (`nat:<tranche>`, âge + sexe du pilote) : elle lit `stats/categories-2026.json` (copié par `sync-index-metas.yml`) pour connaître le sexe, le format et la tranche (`ffcTranche`) de chaque classe `LONA:…` ; un pilote Lona sans année de naissance (classe multi-années) est rangé dans la tranche unique de sa classe.

---

## 3. Le workflow hebdomadaire (`.github/workflows/build-index.yml`)

Déclenché chaque **lundi 3h UTC** (ou à la main : `workflow_dispatch`). Node 24 en CI.

| # | Étape | Si ça échoue |
|---|---|---|
| 1 | Vérifier le secret `EXCLUDE_HMAC_KEY` (charge réellement `excluded-pilots.json`, contrôle le « vector ») | **Arrêt avant tout crawl** : jamais de republication sans exclusions. |
| 2 | Récupérer `clubs.json` (checkout creux de `bmx-race-tools`) | Arrêt. |
| 3 | Générer : `build-index.js` (FR + UCI + forces FR), `build-uec.js`, `build-uciworldcup.js`, `tools/build-hub-search.cjs`, `tools/build-perf-rankings.cjs` | Arrêt : rien n'est publié. |
| 4 | Vérifier que la LRP respecte les exclusions (`tools/reduce-lrp.cjs` ne doit rien changer) | Arrêt. |
| 5 | Détecter les changements (sha256 vs meta commitée) | — |
| 6 | **Garde-fou** `tools/check-publish.cjs` : JSON valides, ≥ 1 épreuve, NDJSON lisible, taille ≥ **90 %** de la publication précédente, meta cohérente avec le fichier | **Arrêt : rien n'est publié ni commité** ; R2 garde les index de la semaine précédente. |
| 7 | Publier les 10 fichiers sur R2 (`aws s3 cp`) | Arrêt. |
| 3b | **Lona (étape isolée, `continue-on-error`, AVANT la génération)** : `npm i --no-save playwright-core`, crawl via le Chrome du runner (`CHROME_PATH`), `build-lona.js --dir .cache/lona`, garde-fou. Placée avant pour que `hub-search.json` et `perf-rankings.json` voient les pilotes Lona. | Avertissement `::warning::` ; repli : l'ancien `lona-index.json` est repris depuis R2 pour hub-search / perf-rankings ; il n'est **pas** republié et sa meta n'est pas commitée. Les autres index ne sont pas affectés. |
| 7b | Publier `lona-index.json` sur R2 (seulement si 3b a réussi) | — |
| 9 | `git rm --cached` des gros fichiers s'ils étaient encore suivis | — |
| 10 | Commit des metas + `perf-rankings.json` + `hub-search.json` (+ `lona-index.meta.json` si Lona a réussi), puis push | — |

Les écritures de `build-index.js`, `build-uec.js`, `build-uciworldcup.js`,
`build-field.js` et `build-lona.js` sont **atomiques** (fichier temporaire puis
`rename`) : un build interrompu ne laisse jamais un JSON tronqué.

Ensuite, dans le monorepo : `sync-index-metas.yml` (lundi 11h30 UTC) recopie les
metas ; il **échoue** si un téléchargement échoue 3 fois ou si le JSON reçu est
invalide, et ne tourne qu'une instance à la fois (`concurrency`). Puis les
workflows `sync-hub-search.yml` / `sync-perf-rankings.yml` (11h40).

### Inventaire de fraîcheur

| Fichier | Régénéré chaque semaine ? | Où |
|---|---|---|
| `pilots-index`, `uci-index`, `uec-index`, `uci-worldcup-index`, `field-strength-fr/uec` | oui (cron) | R2 + meta commitée |
| `lona-index` | oui (cron, étape isolée) | R2 + meta commitée |
| `hub-search.json`, `perf-rankings.json` | oui (cron) | commités, copiés par les workflows de sync |
| `pilots-lrp-2026.json` | **non** — import manuel FFC, réduit par `tools/reduce-lrp.cjs` ; le workflow vérifie seulement qu'il respecte les exclusions | commité |
| `categories-ref.json` | **non** — référentiel **maintenu à la main** (v4), lu par `class-code.js` (build) et `tools/build-categories-map.cjs` | commité |
| `categories-2026.json` | **non** — généré à la demande (voir § 7, changement de saison) ; lu à l'exécution par l'app Catégorie (`ffcCode`) | commité, servi par le Pages de `bmx-race-stats` |
| `clubs.json` | **non** — statique, canonique dans `club_stats` | commité |

---

## 4. Chaîne RGPD

Principe : une personne qui a exercé son droit d'opposition / d'effacement (art. 17/21)
**ne doit apparaître dans aucune publication**.

- `excluded-pilots.json` ne contient **aucun nom en clair** : des empreintes
  HMAC-SHA256 du couple prénom/nom, calculées avec le secret `EXCLUDE_HMAC_KEY`
  (secret GitHub Actions + fichier local hors dépôt). Un champ `vector` auto-teste le
  secret : un mauvais secret fait **refuser le build** (jamais de publication « à côté »).
- `build-exclusions.js` : `lazyExclusions()` (chargement paresseux) et
  `filterCompetitors()`. Appliqué par `build-index.js`, `build-uec.js`,
  `build-uciworldcup.js`, **`build-lona.js`**, `tools/build-hub-search.cjs`,
  `tools/reduce-lrp.cjs`. `tools/build-perf-rankings.cjs` ne lit que les index déjà
  filtrés (il n'a donc pas besoin de la liste) ; les `*.events.ndjson` sont écrits à
  partir des mêmes données filtrées.
- **LRP** : importée à la main, donc non régénérée par le cron — l'étape 4 du workflow
  échoue si elle ne reflète pas la liste d'exclusion.
- **Lona** publie noms, plaques, clubs (y compris de mineurs) : la liste est appliquée
  *avant* tout calcul (effectifs, rangs). Les compteurs de log n'affichent jamais de nom.
- Données minimales : l'index ne contient plus l'âge mais l'année de naissance (`by`). Pour Lona, **ni n° de licence, ni NIP, ni code UCI** ne sont publiés ; `by` n'est écrit que si la catégorie ne couvre qu'une année de naissance.
- ⚠️ Les index **figés** de `bmx-race-tools/stats/` (au 17/09) ne passent pas par ces
  exclusions — voir « Dettes connues ».

---

## 5. Inventaire des fichiers (`sqorz_stats`)

| Catégorie | Fichiers |
|---|---|
| **Sources** (édités à la main) | `index.html`, `common.js`, `theme.css`, `service-worker.js`, `manifest.json`, `build-*.js`, `class-code.js`, `tools/*`, `categories-ref.json`, `lrp-categories.json`, `excluded-pilots.json`, `clubs.json` (copie), `docs/`, `tests/` |
| **Générés, commités** | `*.meta.json`, `perf-rankings.json`, `hub-search.json`, `categories-2026.json` (par `tools/build-categories-map.cjs`), `pilots-lrp-2026.json` (par `tools/reduce-lrp.cjs`) |
| **Générés, NON commités, publiés sur R2** | `pilots-index.json`, `uci-index.json`, `uec-index.json`, `uci-worldcup-index.json`, `lona-index.json`, `field-strength-{fr,uec}.json`, `*.events.ndjson` |
| **Cache local** (`.cache/`, ignoré) | `.cache/uec/`, `.cache/uciworldcup/` (pages brutes, sha256 d'URL + ETag), `.cache/lona/` (pages + `manifest.json`) |

---

## 5 bis. Stockage des données (il n'y a pas de base de données)

Aucun serveur, aucune base SQL/NoSQL : tout est **fichiers JSON statiques**.

| Couche | Technologie | Contenu | Cycle de vie |
|---|---|---|---|
| Source de vérité de la semaine | JSON générés par les scripts Node (`pilots-index.json`…) | Épreuves → classes → compétiteurs (schéma « slim ») | Reconstruits intégralement chaque lundi, jamais modifiés en place |
| Stockage des gros index | **Cloudflare R2** (bucket public) | Index + `.events.ndjson` | Écrasés à chaque publication, après garde-fou ; pas de versions |
| Pointeurs de fraîcheur | `*.meta.json` commitées dans git (servies par GitHub Pages) | sha256, taille, date, totaux | Une par index ; c'est elle qui invalide le cache client |
| Petits fichiers de données | Git (`hub-search.json`, `perf-rankings.json`, `clubs.json`, `categories-*.json`, `pilots-lrp-2026.json`) | Recherche, classements, référentiels | Commités ; copiés vers le monorepo par les workflows de sync |
| Cache navigateur des index | **Cache API** `bmx-index-v1` (`BmxCommon.loadIndexCached`) | Copie de l'index, clé = sha256 de la meta | Re-téléchargé seulement si le sha256 change |
| Préférences utilisateur | **`localStorage`** (même origine, partagé entre outils) | `bmx.favs.pilots`, `bmx.favs.clubs`, `bmx.recent` (20 derniers) + réglages propres à chaque app | Local au navigateur, jamais envoyé nulle part |
| Cache de crawl (dev/CI) | Dossier `.cache/` (ignoré par git) | Pages brutes UEC, Coupe du monde, Lona | Permet de rejouer les builds hors-ligne |

Conséquences :
- **Pas de migration de schéma** : un changement de format se traite en changeant le build **et** le front dans le même lot ; la `RESULTS_CACHE_VERSION` de `index.html` invalide les caches de résultats calculés.
- **Pas de sauvegarde « base »** : la reconstruction complète est la sauvegarde ; l'historique se retrouve en rejouant les crawls (Sqorz, JSTiming, UCI) ou, pour Lona, depuis `.cache/lona`.
- **RGPD** : supprimer une personne = l'ajouter à `excluded-pilots.json` puis relancer le workflow ; il n'y a aucune autre copie serveur à purger (hors index figés du monorepo, voir « Dettes connues »).
- **Écriture concurrente** : inexistante côté utilisateur (lecture seule). Côté builds, écritures atomiques et un seul workflow à la fois (`concurrency`).

---

## 6. Lancer les tests et les builds en local

Node 22 en local, 24 en CI. Aucune dépendance npm (pas de `package.json`).

```sh
# Tests (dans chaque dépôt)
node --test tests/*.test.js

# Builds
node build-index.js [FR|UCI]          # réseau : API Sqorz (long)
node build-uec.js [--limit N]         # réseau + cache .cache/uec
node build-uciworldcup.js             # rejouable hors-ligne depuis .cache/uciworldcup
node build-lona.js --dir .cache/lona  # rejouable hors-ligne depuis .cache/lona
node tools/check-publish.cjs pilots-index uci-index …   # garde-fou (compare à la meta HEAD)

# Lona : recollecter les pages (navigateur requis)
npm i --no-save playwright-core && CHROME_PATH=/chemin/chrome node tools/crawl-lona.cjs

# Tester l'app
python3 -m http.server 8765   # puis http://localhost:8765/index.html
                              # (en localhost, les fichiers locaux passent avant R2)
```

---

## 7. Procédures

### Changement de saison Lona
`categories-2026.json` est propre à **2026** : un libellé inconnu, ou une année de
naissance d'une autre saison, est une **erreur** (le build Lona échoue, l'ancien index
reste sur R2). Pour la saison suivante :
1. Dans `tools/build-categories-map.cjs` : `EVENT_YEAR`, la grille FFC de la saison (`GRID`), `LONA_SEASON` et `LONA_CLASSES` (catalogue des libellés Lona, relevé sur la saison). Les années de naissance se recalculent à chaque saison ; les bandes d'âge sont stables.
2. `node tools/build-categories-map.cjs` pour régénérer le fichier de la saison (recalcule aussi les `ffcCode`). Contrôler dans la sortie les classes qui perdent ou gagnent un `ffcCode`, et la liste d'anomalies.
3. `node tools/build-categories-map.cjs --check` pour vérifier qu'il est à jour (échoue sinon).
4. Adapter les noms de fichiers (`categories-2026.json`, `reference`) si l'année change, relancer les tests (`tests/lona-parse.test.js`, `tests/class-code.test.js`), puis `node build-lona.js --dir .cache/lona` après un nouveau crawl.
5. Lors du 1ᵉʳ run de la saison, la taille de l'index peut chuter sous 90 % de la précédente : le garde-fou refuse alors la publication — supprimer/mettre à jour `lona-index.meta.json` pour « repartir de zéro ».

### Demande d'effacement (RGPD)
1. Calculer l'empreinte : `EXCLUDE_HMAC_KEY=… node -e "const {hmacKey}=require('./build-exclusions.js');console.log(hmacKey('Prénom','Nom'))"` (jamais le nom en clair dans le dépôt).
2. L'ajouter dans `excluded-pilots.json` (voir les règles d'écriture en tête de `build-exclusions.js` ; champ `account`/`from` possibles).
3. Régénérer/réinjecter la LRP : `node tools/reduce-lrp.cjs` puis copier dans `bmx-race-tools/stats/pilots-lrp-2026.json`.
4. Lancer le workflow `build-index.yml` à la main : les index R2 sont republiés sans la personne, puis les syncs propagent `hub-search.json` / `perf-rankings.json`.
5. Vérifier que `bmx-race-tools/stats/` ne conserve pas de copie figée de la personne.

### Ajouter une source
1. Un `build-<source>.js` : lecture réseau avec timeout + retry + User-Agent, **`filterCompetitors`** sur les compétiteurs, écriture atomique de `<source>-index.json` (+ `.meta.json`, + `.events.ndjson` si besoin).
2. Un test de parsing sur fixture dans `tests/`.
3. `build-index.yml` : l'ajouter à la génération, au garde-fou, à l'upload R2 ; **isolée** (`continue-on-error`) si la source est fragile ; ajouter la meta au `git add`.
4. `.gitignore` (gros fichiers), `service-worker.js` (`NO_CACHE`), `index.html` (chargement optionnel R2 → local), `sync-index-metas.yml` si la meta doit atteindre le site.

---

## 8. Dettes connues

- **Monolithe `index.html`** (~4 100 lignes, une IIFE de ~2 800 lignes) : à découper avec vérification navigateur à chaque extraction.
- **Utilitaires de build dupliqués** (`norm`, `sleep`, `sha256`, fetch avec retry, `writeAtomic`) dans `build-*.js` : à mutualiser dans un module partagé.
- **Monorepo `bmx-race-tools/stats/`** : copie divergente de `sqorz_stats` (scripts, `index.html`, `common.js`) et **gros index figés au 17/09** (~95 Mo) qui échappent aux exclusions RGPD. Le front les utilise en dernier recours (`./pilots-index.json` après R2 et release) : tant que R2 répond, ils ne servent pas. Retirer de l'index git (`git rm --cached`) ou purger l'historique : décisions à prendre explicitement.
- **Lona non propagé au site déployé** : les copies des apps dans `bmx-race-tools/` (`stats/`, `category/`, `club/`, `h2h/`, `ranking/`, hub à la racine) divergent des dépôts d'origine ; Lona n'y apparaît que lorsque ces copies reprennent les changements.
- **Pas de CI de tests** (choix assumé) : les tests se lancent à la main avant commit.
- **Playwright à la volée** en CI (`npm i --no-save`) : version non épinglée ; épingler si le crawl devient instable.
- **Secrets locaux** (`R2-auth.txt`, `EXCLUDE_HMAC_KEY.txt`) dans `sqorz_tools/` : à sortir de l'arborescence de travail.
