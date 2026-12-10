# Karikku performance audit — 14 October 2026

## Baseline and safety

Measured before performance implementation using the existing production build. Repeatable fixture: disposable MongoDB replica set, 2,000 products, 20 categories, 12,000 sales across 90 days, 300 expenses, 200 customers. Five API samples per endpoint. Browser contexts are fresh, service worker disabled for repeatability. Mobile uses Chromium CPU throttling (4x), not a physical low-end device. One browser scenario adds 100ms per product request; that is simulated latency, not live internet timing. Raw evidence: `performance/baseline.json`.

Live database inspection used only native-driver reads: no model initialization, login, writes, index changes or transactions. Live counts are 17 products, 3 categories, 5 sales, 2 expenses, 5 customers, 11 day sessions. Warm database round trips are 55–61ms; connection was 627ms. Examined product/sales plans use indexes with 0ms server execution, examining 17/5/5 documents respectively. This does not measure authenticated live HTTP, checkout or browser performance. The sandbox initially timed out; the bounded read-only probe succeeded outside the network sandbox. Raw evidence: `performance/live-readonly.json`.

## Architecture

Next.js 16.3.5 App Router / React 19.2.8, JavaScript/JSX; Node.js catch-all API dispatcher; MongoDB/Mongoose 9.10.0; JWT HTTP-only cookies plus fresh database verification, ADMIN/CASHIER permission gates. One shop, not a multitenant product. Mongo connection/promise reused globally, pool 15. App Router server layout provides user/settings; client workspaces share the dynamic section route. Context owns cart; hooks fetch APIs; Dexie provides local catalog/display/offline foundation. Checkout remains online and transactional with a shared settings revision lock, idempotency and fresh product/category validation. Payments are recorded methods, not an integrated processor. No stock, barcode/SKU, loose units, wholesale, custom mixes, purchasing or Electron code is implemented in this repository.

Reference data already has 15s browser caching/deduplication with mutation invalidation. Financial/product HTTP results are not retained there. Service worker caches static assets and serves an offline navigation fallback. NetworkStatus synchronizes a local catalog/settings on mount and visible-tab intervals. MongoDB aggregation supplies reports/dashboard; customer directory computes completed-sale history via lookup. Cloudinary uploads and optional Google Drive backups are the external services. No Redis/CDN/queue service is configured in source; deployment/database regions and provider resource usage are not established.

## Performance Audit — ranked before changes

### High: POS startup and unrelated JavaScript

- Location: `src/app/(dashboard)/[section]/page.js` imports every client workspace, including charts and Settings.
- Measurement: POS downloads 1,867,258 decoded JS bytes. First menu readiness: 2,682ms desktop; 8,257ms under 4x CPU throttle.
- Root cause evidence: the shared route includes all screens' client references; all measured section pages download the same JS total.
- Fix: isolate high-traffic POS and Sales in dedicated route modules; retain existing layout, auth and permission checks.
- Risk: routing/security/query-prop regressions; test anonymous, cashier and admin navigation and duplicate-sale query behavior.

### High: duplicate, serial catalog work

- Location: `src/lib/offline/cache-manager.js`, `src/hooks/useOfflineProducts.js`, `src/components/offline/network-status.jsx`.
- Measurement: opening POS makes 40 product page requests, 20 duplicate requests, for 2,000 products. First menu readiness under artificial 100ms request delay: 4,382ms.
- Root cause: `force:true` bypasses active sync sharing, so NetworkStatus and POS each download all 20 pages serially. Every page also counts/sorts the same catalog. Ordinary dashboard/report pages download the same catalog in the background.
- Fix: share overlapping forced synchronizations with safe mutation invalidation; introduce a projected POS catalog read with larger bounded pages and bounded concurrency; retain full atomic catalog publication and price validation at checkout.
- Risk: stale in-flight results overwriting edits, partial snapshots, missing configured products. Verify product changes during sync, failures, category deactivation, and all search/page boundaries.

### Medium: search delay and repeated IndexedDB work

- Location: `src/components/pos/pos-workspace.js`, `src/hooks/useOfflineProducts.js`.
- Measurement: settled desktop search samples are 342/335ms, with no search HTTP. Throttled mobile samples reach 951ms.
- Root cause evidence: local search is still debounced by 300ms; each query/page reloads both IndexedDB tables, sorts the entire catalog and reconstructs categories.
- Fix: subscribe to the catalog independently of query/page, normalize/sort once per catalog update, filter/slice in memory; remove the network-oriented debounce for local search.
- Risk: changed search/category/availability behavior; compare complete result sets and page boundaries.

### Medium: large-fixture reports and customer directory

- Reports 90-day median 465ms, dashboard 371ms, customer directory 204ms, sales summary 150ms.
- Locations: `src/services/reports.js`, `src/services/customers.js`, `src/services/dashboard-overview.js`.
- Reports instantiate a date formatter for every day and repeatedly search result arrays; dashboard's previous comparison requests full report data to use only summary. Customer lookup is database-side and indexed, but covers all customers before pagination because filtering/sorting uses history-derived values.
- Fix priority: measure stage timings and remove confirmed redundant work without changing totals or history filters. Do not invent an index fix for the small live database.
- Risk: date/financial/aggregation semantics. Compare exact fixture output before/after.

### Low / verified acceptable at current live size

- Warm live selected database reads: 55–61ms with indexed plans; no evidence of a 20s query or missing index in the examined paths.
- Fixture reference APIs: 13–29ms. Existing settings read is read-only and avoids checkout's settings lock; retain it.
- Keep all financial transactions, authentication revocation, server price/discount/tax validation, cached display freshness and existing receipt layout.

## Baseline API table (production fixture, median of five)

| API | ms | Decoded response bytes |
| --- | ---: | ---: |
| Products first page (100) | 47.0 | 37,434 |
| Products page 20 | 43.6 | 37,435 |
| Product search | 29.0 | 458 |
| Categories | 16.5 | 3,765 |
| Settings | 13.5 | 766 |
| Sales 90 days with summary | 149.8 | 15,280 |
| Reports 90 days | 465.4 | 64,021 |
| Dashboard 90 days | 371.4 | 64,982 |
| Customers | 204.4 | 9,010 |
| Expenses | 20.7 | 1,079 |
| Day sessions | 28.5 | 116 |
| Users | 16.5 | 267 |
| Loyalty settings | 14.2 | 731 |

## Changes Implemented

| File(s) | Change and performance purpose | Correctness safeguards |
| --- | --- | --- |
| `src/app/(dashboard)/{pos,sales,dashboard,reports}/page.js`, `[section]/page.js` | Dedicated server route modules stop unrelated workspaces from loading with each high-traffic screen. | Same shared layout; fresh authentication; explicit admin gates for dashboard/reports; cashier POS/Sales access and `duplicate` query retained. |
| `src/services/catalog.js`, `src/lib/http.js` | Added `view=pos` projection and an explicit maximum of 500 per catalog page. Ordinary API limits remain 100. | Existing role, active/category, search, availability and summary filters remain; variants/add-ons/prices/image fields required for POS retained. No new full-table API. |
| `src/lib/offline/cache-manager.js`, `src/lib/client.js` | Overlapping forced and background refreshes share one current-generation task. Fetch remaining pages in batches of at most four. Expose existing mutation generation for publication checks. | Never publish partially downloaded catalogs; atomically replace local records; mark missing active records unavailable; reject/retry snapshots invalidated by local mutations. Retry at most three attempts; old completion cannot clear a newer task. |
| `src/hooks/useOfflineProducts.js`, `src/lib/catalog-search.js`, `src/components/pos/pos-workspace.js` | Read/normalize/sort IndexedDB catalog on catalog changes; search/filter/page in memory immediately. Removed the 300ms debounce for local search. | Same name/category substring matching, trim/case behavior, special category, sort, pagination and sold-out display. LiveQuery continues to observe database updates. |
| `src/services/reports.js`, `src/components/dashboard/dashboard-workspace.js` | Dashboard comparison requests a totals-only report instead of all product/category/hourly/cashier facets. | Both report paths use the same summary aggregation stages and calculation. Default report/dashboard responses and financial semantics retained. No financial caching. |
| `src/lib/request-timing.js`, `src/lib/http.js`, `src/services/catalog.js`, `src/services/reports.js` | Added product query/count, report aggregation/daily/closing and synchronous JSON serialization timings. Opt-in slow production logging with `POS_PERFORMANCE_LOG=1`. | Request-scoped AsyncLocalStorage; no credentials, customer values, bodies or query strings logged. Existing conflict/auth responses and synchronous response return contract retained. |

The original receipt work, existing fresh settings reads, auth revocation, settings revision lock, idempotency, price validation and transaction sequencing remain in place. No production printer settings were changed during this performance audit.

## Final Benchmark Report

Measured fixture observations, not hosted-performance guarantees. Browser numbers are one fresh context per scenario, not statistical p95s; repeat measurements are appropriate on the deployment/checkout hardware. JavaScript sizes are decoded bytes (parse workload), not gzip transfer sizes. Baseline/after were separate processes; machine load, startup and warmup affect wall-clock measurements. Deterministic request/bundle reductions and removal of the explicit 300ms debounce support the conclusions; do not attribute every faster unchanged API to these fixes.

| Operation | Before | After | Observed reduction |
| --- | ---: | ---: | ---: |
| POS first menu, desktop | 2,682ms | 449ms | 83.3% |
| POS first menu, +100ms artificial request latency | 4,382ms | 921ms | 79.0% |
| POS first menu, mobile viewport / CPU 4x | 8,257ms | 1,286ms | 84.4% |
| POS catalog product requests | 40 (20 duplicates) | 4 (0 duplicates) | 90% |
| POS decoded JavaScript | 1,867,258 bytes | 1,235,335 bytes | 33.8% |
| Dashboard ready after initial network settles | 1,859ms | 808ms | 56.5% |
| Dashboard decoded JavaScript | 1,867,258 bytes | 1,106,123 bytes | 40.8% |
| Reports ready after initial network settles | 1,896ms | 911ms | 51.9% |
| Reports decoded JavaScript | 1,867,258 bytes | 1,153,012 bytes | 38.3% |
| Desktop search, middle/last product | 342 / 335ms | 12 / 6ms | Approx. 96–98% |
| CPU-throttled search, middle/last product | 583 / 952ms | 22 / 23ms | Approx. 96–98% |
| Same 100 catalog records, ordinary vs POS view | 37,434 bytes | 28,834 bytes | 23.0% |
| 90-day dashboard comparison, full vs summary-only report (same final run) | 126.9ms / 64,003 bytes | 30.1ms / 176 bytes | 76.3% time / 99.7% bytes |

The first search sample in the original harness could resolve before filtering because that product was already visible. It is excluded above; the second and third queries require genuinely different results. The harness now also waits for one matching card. Dashboard/report readiness uses initial network idle, including background catalog work; it is not a React Profiler commit measurement. POS readiness waits for the actual menu card. Chromium heap snapshots decreased from approximately 18.2MB to 14.3MB for desktop POS; these rounded snapshots are not leak/soak evidence.

Raw artifacts: `performance/baseline.json`, `performance/optimized-catalog.json` (first major batch), `performance/reports-stage-before.json` (query stages before summary implementation), `performance/after.json` (browser comparison), `performance/final-api.json` (final API medians/projections). Full report output hashes can vary because existing top-product ties are not deterministically ordered; equivalence checks instead verify exact summaries, expected completed orders/sales, daily totals and payment totals. Report UI tests separately check rankings and export behavior.

### Final API measurements

Median of five production-fixture HTTP reads, including auth and response transfer. The initial baseline table above is retained verbatim. No causal percentage is assigned to unchanged endpoints whose timings varied across runs.

| API | Final median ms | Decoded response bytes |
| --- | ---: | ---: |
| Ordinary products first page (100) | 14.6 | 37,434 |
| Ordinary products page 20 | 15.2 | 37,435 |
| Server product search | 14.7 | 458 |
| POS catalog page (500) | 26.8 | 143,817 |
| POS catalog page (100) | 17.0 | 28,834 |
| Categories | 14.8 | 3,765 |
| Settings | 14.9 | 766 |
| Sales 90 days with summary | 52.1 | 15,280 |
| Reports 90 days | 126.9 | 64,003 |
| Summary-only reports 90 days | 30.1 | 176 |
| Dashboard 90 days | 189.9 | 64,978 |
| Customers | 79.3 | 9,010 |
| Expenses | 15.1 | 1,079 |
| Day sessions (no open session fixture) | 15.6 | 116 |
| Users | 14.2 | 267 |
| Loyalty settings | 15.8 | 731 |

Stage evidence in `reports-stage-before.json`: one full-report request spent 94.6ms in the sales aggregation, 1.9ms expenses, 4.1ms daily processing and 0.5ms serialization. This rules out optimizing the small date loop as the main report fix. A final summary request spent 14.3ms in sales aggregation, 1.7ms expenses, 0.1ms serialization and 16.1ms server total. Its 30.1ms median HTTP duration is a different metric from that single server-stage sample.

### Database/index changes

None. No index declaration, migration, synchronization, deletion, query hint or production database write was introduced. Live plans examined product active/name and active/category/name reads and date-sorted recent sales; all used existing indexes. Product reads examined 17 / 5 documents, sales 5; server execution was 0ms at this small scale. Compound product sort has an in-memory sort in the chosen live plan; the examined cardinality does not justify adding a speculative index. Customer history already has the customer/status/date compound index. Expensive full report/customer aggregation plans and operational hosting resource metrics were not measured on live data.

### Cache and request-sharing rules

| Resource | Layer / TTL | Invalidation | Fallback |
| --- | --- | --- | --- |
| Settings/categories/expense categories/loyalty settings | Existing in-memory browser reference cache / 15s | Before and after mutations; expired authentication | Normal API error/retry; no public/private shared HTTP cache |
| Catalog display | Existing Dexie snapshot; ordinary background sync minimum age 60s; POS entry/Retry forces network refresh | Atomic complete snapshot; missing entries disabled; local mutation generation rejects interrupted snapshots; LiveQuery refreshes normalized view | Keep previous snapshot on fetch failure and show existing error/retry controls; checkout still requires server validation |
| Overlapping catalog refresh | One in-flight current-generation task; no completed-request cache | Mutation generation; completion/error clears only its own task | Retry invalidated snapshots at most three attempts; normal retry remains available |
| Search | Derived in-memory snapshot; no network/independent TTL | IndexedDB products/categories updates | Existing local-storage error and retry behavior |
| Sales/payments/refunds/reports/operational totals | No new cache | Always read authoritative backend | Existing no-store API and transactional write paths |
| Static assets | Existing service worker static cache; navigation network-first/offline fallback | Versioned worker cache; hashed Next assets | Browser/network and offline.html |

There is no new Redis, CDN, global auth cache, product-price authority or financial cache. Cross-device/tab edits retain the existing refresh policy; this task does not add push subscriptions or claim immediate remote invalidation. Mutation-generation safeguards apply to mutations in the same browser module; another tab/device is refreshed through existing synchronization/IndexedDB behavior.

## Coverage, remaining bottlenecks and limits

| Area | Evidence and disposition |
| --- | --- |
| API/query payload/N+1 | Main CRUD/reference/report routes inspected and 15 read variants benchmarked. Catalog redundant pages fixed. Customer lookup is a single indexed server aggregation, not a per-row HTTP query; whole-directory history calculations can grow with data. |
| Auth/SSR/proxy | Fresh user/version lookup, request-scoped render cache, role gates and origin checks retained. Proxy only handles maintenance/header hints; no global DB query. Anonymous/cashier/revoked-session checks passed. Cross-request auth was not cached. |
| Mongo connection/indexes | Global connection/promise reuse and pool 15 retained. Live selected plans measured safely. Existing model auto-index initialization and startup cost remain; no infrastructure configuration changed. |
| Transactions/concurrency | Existing sequential transaction operations, settings lock and idempotency retained. Concurrent sale/day closing, same request replay, cancellations/refunds and split cash semantics passed disposable tests. |
| Frontend/render/lists | Dedicated route bundles and local search fixed. POS still renders 40 items; admin lists are paginated. No justified need for virtualization at these limits. DOM/heap/navigation snapshots captured; no full React commit profiler or prolonged memory soak was performed. |
| Request polling/retry | NetworkStatus already pauses interval refresh when hidden and cleans listeners/timers. Existing sync queue is sequential, lock-protected, with bounded exponential backoff. Catalog sharing/concurrency is bounded. No new aggressive polling or real-time service. |
| Images/fonts | Product images already lazy/decode-async; Cloudinary upload caps dimensions at 1200x1200 with timeout. Brand uses Next Image; source logo.png is about 1MB and receipt JPEG 106KB. No remote-font dependency found in app/receipt styles. Actual hosted image bytes/timings and physical logo processing were not profiled; no unmeasured asset conversion. |
| Network/compression/CDN | Local public JS response confirmed gzip. Next's installed docs describe default compression; it was retained. Hosted Brotli/CDN/TLS/DNS/browser transfer/regions are unknown. Do not equate decoded JS bytes with compressed wire bytes. |
| Backups/export/third party | Explicit backups read snapshots transactionally and enforce size limits; serialization/scrypt/gzip remain synchronous and can block at larger sizes. Backup status counts collections sequentially. Cloudinary/Drive have bounded timeouts. CSV remains separate frontend processing. No live uploads, backups, resets or external sends were exercised or modified. |
| Deployment/cold starts/load | Isolated production build and first/warm requests measured; actual hosting/function cold starts, region, capacity, connection storms, multi-user throughput and long soak tests not established. No server/DB upgrade recommendation without that evidence. |
| Inventory/barcode/SaaS/Electron/queues | Not implemented in this repository. Barcode/SKU scanning, loose/count/weight units, custom mix, wholesale, purchasing/receiving, stock concurrency, subscription/tenant controls and Electron are not applicable and are not claimed tested. |

Remaining measured scope: POS still loads about 1.24MB decoded JavaScript; dashboard/report charts around 1.1MB. Throttled mobile initial catalog readiness is about 1.3s. Full historical reports still aggregate matched sales, customer directory aggregates complete history, and catalog refresh remains O(catalog size). Beyond the 2,000-product/12,000-sale fixture, further scaling needs actual workload/query plans. Operational day totals with an open session were regression-tested but not given representative latency benchmarks by this fixture.

## Verification

- `npm.cmd run lint` passed with zero warnings/errors.
- `npm.cmd test` passed all 51 tests, including local search boundaries, forced-sync sharing, bounded concurrency, stale snapshot rejection and network-failure preservation.
- `$env:NEXT_DIST_DIR='.next-receipt-contrast'; npm.cmd run build` passed; dedicated routes built correctly.
- `node scripts/test-system.mjs` with that build passed 195 API/database/browser assertions: ordinary/configured sales, current-price validation, sold-out rejection, tax/discount controls, payment allocation, replay/concurrency, refunds, cancellation, day closing, navigation and persisted invoice snapshots.
- `node scripts/test-production-pages.mjs` passed 38 checks, including new route cashier/admin gates, anonymous access, revocation, offline fallback, maintenance and recovery.
- `node scripts/test-product-receipt.mjs` passed: checkout, bulk changes, mobile layouts, preserved invoices, receipt/logo/line spacing and simulated printing at 80/58mm. No physical printer job was sent.
- `node scripts/test-reports-ui.mjs` passed report totals, split allocations, cancelled exclusion, hourly coverage, rankings, tables, CSV, custom dates and mobile layout.
- Final fixture report checks match summary-only/full totals and known expected orders/sales; daily/payment sums reconcile exactly.
- `git diff --check` passed (only Windows line-ending notices).

Test maintenance: existing system UI expectations were stale for Reports/Day Closing titles, profile-menu navigation and Expenses heading/duplicate hidden text; corrected those expectations to the unchanged app. Reports test now respects the safe login return to `/reports`; reports/page tests accept the chosen build directory. Settings read test waits for fixture startup indexes before observing a warm read, preventing unrelated asynchronous initialization from polluting its no-write assertion. These were test-harness issues, not production behavior changes. The first benchmark harness attempt also failed on an absent `main` selector and miscounted `/api` prefixes; only the successful stored baseline is used.

No deployment, authenticated live browser/HTTP, live financial write/load test, physical printer output, physical low-end device or long-duration memory test was performed. These boundaries remain explicit.

## Performance scorecard

Ratings apply to inspected code and measured local/fixture scope; production-wide ratings cannot be established without hosting evidence.

| Area | Rating | Basis / remaining work |
| --- | --- | --- |
| API performance | Good | Main fixture read medians 15–190ms; lightweight comparisons 30ms. Live authenticated HTTP unknown. |
| Database performance | Good at observed live size | Selected indexed live reads 55–61ms; no measured index bottleneck. Historical/large-concurrent workload remains unproven. |
| Frontend rendering | Good desktop; Needs Improvement on slower CPUs | Desktop POS about 449ms; throttled mobile about 1.3s. Remaining JS/real-device work needs profiling. |
| Search | Good | Middle/last product in 6–23ms, no search HTTP; correctness includes all 2,000 records and categories. |
| Caching | Good for existing refresh policy | Bounded references, atomic catalog and mutation safeguards; no new financial/auth cache. Cross-device push freshness is not implemented. |
| Network efficiency | Good locally | 40→4 product requests and projected payload; hosted latency/compression/CDN unknown. |
| Bundle efficiency | Needs Improvement | 34–41% fewer decoded JS bytes on measured routes, but still 1.1–1.24MB. Broader route splitting/lazy payment modules may help only after further profiling. |
| Image efficiency | Needs Improvement / delivery unmeasured | Lazy/async product images and Next brand optimization exist; source images remain large and card-specific Cloudinary delivery is not established. Measure actual image traffic before changing it. |
| Desktop/Electron | Not applicable | No Electron app here; ordinary browser printing retained. |
| Scalability | Needs Improvement beyond tested scale | Full catalog synchronization and history aggregations remain; no multi-user/load/hosting capacity proof. |
| Reliability | Good in verified workflows | 51 unit, 195 system, 38 page checks plus report/receipt suites; deployment/soak/device evidence still required. |

## File-by-file audit changes

Changed production files: `src/app/(dashboard)/[section]/page.js`, `src/components/dashboard/dashboard-workspace.js`, `src/components/pos/pos-workspace.js`, `src/hooks/useOfflineProducts.js`, `src/lib/client.js`, `src/lib/http.js`, `src/lib/offline/cache-manager.js`, `src/lib/request-timing.js`, `src/services/catalog.js`, `src/services/reports.js`.

New production files: dedicated `pos`, `sales`, `dashboard`, `reports` page modules and `src/lib/catalog-search.js`.

Test/tools: new `tests/catalog-search.test.mjs`, `tests/catalog-sync.test.mjs`, `scripts/benchmark-performance.mjs`, `scripts/audit-live-readonly.mjs`; updated `tests/request-timing.test.mjs`, `tests/settings-read.test.mjs`, `scripts/test-system.mjs`, `scripts/test-production-pages.mjs`, `scripts/test-reports-ui.mjs`.

Documentation: this report, `docs/performance/*.json`, archived receipt handoff, project-root `RESUME.md`. No files removed. Pre-existing dirty receipt/auth/sales/settings changes were preserved; `debug.log` also changed during the running local development session and was not reverted or attributed to an intentional performance edit.
