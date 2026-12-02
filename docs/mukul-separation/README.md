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
