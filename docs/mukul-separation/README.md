# MUKUL separation — controlled migration record

**Status:** Preparation / staging only. No production changes are authorised.
**Date:** 2026-12-02
**Repository:** regtechnexusai/regtechnexusai.github.io

## Control references

- Production baseline branch: `main`
- Baseline commit: `ae4cb0c8f59e6d9fe323f61150b007e1efdd6f7c`
- Preservation branch: `archive/mukul-pre-separation-20261202`
- Staging branch: `mukul-separation-staging-20261202`
- Preservation branch verification: compared with `main`; result `identical`, 0 commits ahead, 0 behind.
- Production deployment, DNS changes, live redirects, merge to `main`, and deletion are explicitly out of scope until owner approval.

## Migration objective

Retire the MUKUL application from the RegTech Nexus AI production website only after MUKUL is independently operational on `https://mukulagri.com/`. Preserve the RegTech Nexus AI platform and all unrelated functionality.

## Initial repository inventory

The following references were found in the current repository:

- `mukul/index.html`
- `mukul/knowledge/`
- `mukul/farm-records/`
- `mukul/international/`
- Root homepage navigation: `index.html`
- Product listing: `creations/index.html`
- Footer/navigation reference: `banking-learning/digital-trade-finance/index.html`
- Search/AI discovery listing: `llms.txt`
- SEO metadata: `seo-config.json`
- Deployment exclusion: `.github/workflows/deploy-pages.yml`
- Live Lighthouse route coverage: `.github/workflows/live-lighthouse-quality.yml`
- Repository regression guard: `.github/scripts/regression_check.py`
- Browser regression suite: `tests/mukul/visual-regression.cjs`

This is an initial search inventory, not yet a complete dependency or asset inventory. Before implementation, search all tracked files for `/mukul`, `mukul/`, MUKUL-specific asset paths, service-worker registrations, storage keys, manifest references, sitemap entries, and build/deployment dependencies.

## Proposed redirect register — destinations pending live validation

| Legacy path | Candidate destination | Status |
|---|---|---|
| `/mukul/` | `https://mukulagri.com/` | Verify live response and content |
| `/mukul/knowledge/` | `https://mukulagri.com/mukul-agri/knowledge/` | Verify live response and content |
| `/mukul/farm-records/` | `https://mukulagri.com/mukul-agri/farm-records/` | Verify live response and data-export safeguards |
| `/mukul/international/` | `https://mukulagri.com/mukul-agri/international/` | Verify live response and content |
| `/mukul/knowledge/quiz.html` | Not yet established | Inventory source and target |
| `/mukul/knowledge/crop-quizzes.html` | Not yet established | Inventory source and target |
| `/mukul/farm-records/privacy.html` | Not yet established | Verify equivalent privacy notice |
| `/mukul/farm-records/source-register.html` | Not yet established | Verify equivalent source register |

Do not implement blanket redirects to the MUKUL homepage. Each legacy URL must have an equivalent destination, a deliberate retirement response, or a documented exception. Avoid redirect chains and loops.

## Mandatory data-preservation controls

Farm Records may use origin-scoped browser storage. Moving from `regtechnexusai.com` to `mukulagri.com` does not transfer localStorage, IndexedDB, cookies, Cache Storage, or service-worker state.

Before redirecting Farm Records:

1. Inspect the complete implementation to identify storage technologies, keys, schemas, exports, and service workers.
2. Test data export/import with representative records on staging.
3. Provide a clear export instruction and migration notice to existing users.
4. Do not claim automatic transfer unless a tested migration mechanism exists.
5. Retain the legacy application and its assets in the archive for rollback/reference.
6. Plan service-worker retirement and cache cleanup without prematurely breaking existing installed/cached clients.

## Planned implementation sequence

1. Complete repository-wide dependency, asset, route, storage, and service-worker inventory.
2. Validate all proposed destinations on the live MUKUL domain and verify content equivalence.
3. Build page-level redirects or retirement pages on the staging branch only.
4. Remove MUKUL navigation/listing references from RegTech pages while preserving unrelated links and components.
5. Update sitemap, SEO metadata, llms.txt, deployment rules, Lighthouse coverage, and regression tests consistently.
6. Keep archival source files and recovery instructions; do not irreversibly delete the preserved implementation.
7. Run repository CI, link/redirect checks, browser tests, mobile/desktop checks, and regression tests for unrelated RegTech products.
8. Submit a review package containing the diff, test evidence, route matrix, data-export evidence, rollback procedure, and known exceptions.

## Acceptance criteria

- Every identified legacy URL has an explicitly tested disposition.
- No redirect loops or unintended redirect chains.
- No broken links or unexpected 404s on either site.
- Farm Records users receive a tested and accurate data-export path before any redirect.
- MUKUL pages and assets work on `mukulagri.com`.
- RegTech homepage, navigation, ICMS, TradeGuard, PayScale, MD/CEO KPI, Policy Gap Analyzer, Student Hub, SEO, and deployment workflows pass regression tests.
- No MUKUL application code remains in the active RegTech delivery unless explicitly retained for a documented compatibility or transition purpose.
- The archival branch remains available for recovery.
- Production merge/deployment occurs only after explicit owner approval.

## Current state

- Preservation branch created from `main` and verified identical to the baseline.
- Staging branch created from `main`.
- This document records the migration controls and known initial inventory.
- No application files, production configuration, DNS, live routes, or production branch have been modified.


## Additional findings from targeted source search

- Farm Records explicitly reads and writes `localStorage` key `mukulFarmRecord`; the browser regression suite also asserts the stored record. This confirms that data is origin-scoped and will not automatically follow users to the new domain.
- Farm Records includes `mukul/farm-records/service-worker.js`, with cache name `mukul-farm-records-v0.7` and a precache list containing relative Farm Records assets and `/mukul/shared-shell.css`. Its activation logic must be inspected in full before defining retirement behaviour.
- The Knowledge quiz uses local progress persistence key `mukulQuizProgressV1`.
- The International page uses local preference key `mukul-international-language`.
- The old site includes additional public/legal paths `/mukul/farm-records/privacy.html` and `/mukul/farm-records/source-register.html`, plus Knowledge quiz paths `/mukul/knowledge/quiz.html` and `/mukul/knowledge/crop-quizzes.html`.
- Additional RegTech references were found in `fintech-intelligence-hub/digital-bank-readiness/index.html`, in addition to the previously listed homepage, Creations page and Digital Trade Finance page.
- Historical visual-standard snapshots exist under `mukul/standards/visual-standard-2026-10-25/`. These are archival snapshots and should not be treated as active public routes or blindly deleted.

## Live-domain verification limitation

The available web page retrieval could not access the MUKUL domain or its proposed destination pages during this preparation pass. Therefore the candidate destination paths remain unverified. Do not create live redirect rules until direct HTTP status, final URL, canonical URL, page title/content equivalence, and mobile rendering are confirmed for every destination.


## Regression and migration preflight — 2026-12-02

### Verified from source

| Control | Evidence | Result |
|---|---|---|
| Farm Records persistence | `mukul/farm-records/index.html` reads/writes `localStorage.mukulFarmRecord` | Origin-scoped; not transferred to `mukulagri.com` |
| Farm Records export | Existing UI generates `mukul-farm-record.csv` from the stored record | CSV export exists; no JSON export/import path was found in the inspected page |
| Farm Records service worker | `mukul/farm-records/service-worker.js` registers under the Farm Records path and uses cache `mukul-farm-records-v0.7` | Cache and service-worker retirement require a separately tested transition |
| Service-worker cache activation | Deletes older cache names beginning `mukul-farm-records-`, then claims clients | Does not itself migrate user data; do not rely on cache cleanup as data transfer |
| Additional local preferences | Knowledge quiz: `mukulQuizProgressV1`; International: `mukul-international-language` | Origin-scoped preferences/progress will not follow the new domain |
| Static CI trigger | `.github/workflows/regulatory-source-regression.yml` runs on pull requests and manual dispatch | Workflow definition exists in the baseline |
| Staging CI evidence | Queried both the earlier staging commit `2bc724e66989d72a064179f4fa42ac945682a866` and the latest preflight commit `f2c7b50e635d4f3af124c08e4b3f006c34be246f` for pull-request workflow runs and combined status | No runs and no status checks were returned; regression is **not yet passed** |
| Branch isolation | Compared `main` with `mukul-separation-staging-20261202` | 4 commits ahead, 0 behind; only this migration README is changed (151 additions) |

### Explicit regression status

- **Repository static regression:** Not executed on the staging commit; no GitHub Actions run or status check is available.
- **MUKUL browser regression:** Not executed in this pass. The existing `tests/mukul/visual-regression.cjs` suite exercises the legacy application, including desktop/mobile layouts, bilingual UI, crop guidance, Farm Records save/CSV export, and privacy-page loading. It does not prove the independent domain is equivalent.
- **Live destination checks:** The following URLs could not be retrieved by the available page-verification service; HTTP status, final URL, canonical URL, page title/content, and mobile rendering remain unverified:
  - `https://mukulagri.com/`
  - `https://mukulagri.com/mukul-agri/knowledge/`
  - `https://mukulagri.com/mukul-agri/farm-records/`
  - `https://mukulagri.com/mukul-agri/international/`
  - `https://mukulagri.com/mukul-agri/farm-records/privacy.html`
  - `https://mukulagri.com/mukul-agri/farm-records/source-register.html`

### Release blockers and required completion evidence

1. **Farm Records data portability:** Existing functionality exports CSV only. Before redirecting the old Farm Records URL, add and test a clearly labelled structured export (preferably JSON preserving field names and `_savedAt`) and an import/restore path on the independent site, or provide another verified user-controlled migration method. Test a representative record round-trip. Do not claim automatic migration.
2. **Destination route parity:** Confirm every new-domain target exists and serves the correct page. Specifically map the two quiz routes and the privacy/source-register routes; do not redirect them to an unrelated homepage.
3. **CI:** Obtain a successful run of the repository static regression workflow against the proposed code branch. Obtain a successful browser run against both the legacy/staging routes and the independent-domain routes.
4. **Unrelated platform regression:** Confirm homepage, ICMS, TradeGuard, PayScale, MD/CEO KPI, Policy Gap Analyzer, Student Hub, SEO metadata, deployment assembly and workflows remain unchanged and pass the existing tests.
5. **Release governance:** Keep all redirect, navigation/SEO removal, service-worker retirement, deployment and deletion changes in staging until the owner approves production release.

### Current disposition

This pass completed source-level checks and updated this migration record only. No application code, redirect, SEO/navigation configuration, service-worker behaviour, DNS, production branch, or deployment was changed. The separation is **not release-ready** while destination verification, Farm Records portability, and executable regression evidence remain outstanding.


## Staged application separation implementation — 2026-12-02

**Branch:** `mukul-separation-app-staging-20261202`  
**Release status:** Staging only; not production-approved.

### Changes staged on the RegTech Nexus AI repository

- Removed MUKUL internal navigation links from the RegTech homepage and the Digital Trade Finance and Digital Bank Readiness pages.
- Removed the MUKUL portfolio card from Digital Creations; the portfolio regression inventory now expects four RegTech-owned projects.
- Removed the old RegTech-hosted MUKUL URL from `llms.txt`, `sitemap.xml`, and `seo-config.json`.
- Added `tests/mukul/separation-regression.cjs` to check navigation/portfolio/SEO separation and protect legacy routes and Farm Records local data.
- Expanded the MUKUL Playwright workflow path filters so relevant RegTech separation changes trigger both the separation checks and the existing bilingual/mobile/desktop MUKUL browser suite.

### Deliberately not changed

- No file under `mukul/` has been removed or redirected in this phase. The legacy application remains available during the migration window to avoid stranding local Farm Records data.
- No calculator, algorithm, ICMS, TradeGuard, PayScale, MD/CEO KPI, or unrelated RegTech product logic was changed.
- No production branch, DNS, Cloudflare, deployment configuration, or `mukulagri.com` repository/content was changed.

### Blocking items before full route retirement

- The live `mukulagri.com` pages could not be retrieved by the available verification service. HTTP status, final URL, canonical, content parity, and mobile rendering remain unverified.
- The independent MUKUL repository was not found among the connected GitHub repositories; this phase does not add an import/restore feature to the independent Farm Records application.
- The legacy Farm Records app currently has CSV export and stores data under origin-scoped `localStorage.mukulFarmRecord`. A tested structured export/import round-trip across the two domains is still required before redirecting or removing the legacy Farm Records route.
- The Knowledge quiz and International preferences are also origin-scoped; their migration/retention policy must be settled before route retirement.
- A full MUKUL route redirect map cannot be implemented safely until every destination route is verified. No redirect has been added.

### Required CI evidence

The pull request is configured to run:
1. Repository static regression via `.github/workflows/regulatory-source-regression.yml`.
2. Staged separation assertions via `tests/mukul/separation-regression.cjs`.
3. The existing Playwright MUKUL visual/interaction suite, including Farm Records save/CSV export, bilingual controls, mobile overflow, and route smoke checks.

CI results must be inspected after the PR is opened. No test is marked passed in this record before GitHub Actions reports success.
