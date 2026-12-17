# UXray: MVP (for coding agent)

Goal: URL in, scored report out, shown in the web UI. Follow `PRD.md` rules for every step.

## In scope (P0)

- URL + optional target input, validation, SSRF guard.
- Job API with polling (`POST /api/analyze`, `GET /api/analyze/:id`).
- Modules: accessibility, performance, navigation (simple BFS, only with a target), typography, mobile, color, forms, hierarchy, errors, generic (aiLook).
- Scoring (overall excludes aiLook).
- Pages: Home, Loading, Report (per mockups in `docs/mockups/`).
- Tests for pure logic + fixtures, lint, CI.
- PDF export via `window.print()` and print stylesheet (no server code).
- History via browser `localStorage` (no database).

## Out of scope (do not build unless asked)

SQLite/database, multi-page or multi-device crawling beyond the 375 px pass, site comparison, ML weights, LLM tips, auth, accounts, deployment.
## Build order (one step per task, finish and verify before the next)

1. **Scaffold:** `../web` (Vite React), `server/` (Fastify, `type: module`), ESLint, Vitest, `.gitignore`, CI workflow. Health endpoint + empty Home page calling it.
2. **Job API:** in-memory jobs, URL validation + SSRF guard, status polling, timeout, concurrency 2. Tests for validation.
3. **Browser core:** shared Playwright browser, per-job context, page load with timeout, module runner that isolates failures.
4. **a11y module** + scoring function + tests.
5. **errors module** (console, network, broken links) + tests with fixtures.
6. **typography module** + tests with fixtures.
7. **aiLook module** (signals + weights object) + tests with fixtures.
8. **navigation module** (BFS, target match) + tests.
9. **UI/UX modules:** performance, mobile, color, forms, hierarchy + fixtures (`ux-good.html`, `ux-bad.html`).
9b. **Overall score** from available modules.
10. **UI:** Home form, Loading step list (polling), Report page (score, module sections, findings table, severity labels, aiLook note). Match mockups exactly.
11. **States and a11y pass:** error/empty states, keyboard focus, responsive check. Run UXray on its own UI.
12. **README:** run instructions, API summary, known limits.

## Definition of done (per step)

- Lint and tests pass.
- No duplicate logic, no unused code, no new dependency without a one-line reason.
- Report to the user: files changed, anything missing or risky (max 3 bullets).

## MVP acceptance

1. Valid URL returns a report in under 60s.
2. Report shows scores and at least one finding or measurement for each module that ran.
3. Fixture page with known violations is detected by each relevant module.
4. Unreachable URL, timeout, private IP and broken page return a clear error and never crash the server.
5. UI matches mockups and passes its own a11y and aiLook checks with low aiLook score.

## Open decisions (ask once, then record here)

- Target page input: If empty, the navigation module does not run. `navigation` is left out of `steps` and `report.sections`, the UI hides it, and the overall score is renormalized over the other modules. (Replaces the earlier preset list.)
- Navigation limits: Depth 3, max 30 pages, concurrency 5, 4s per request, 25s whole module budget. Skip non-HTML responses, binary/media file extensions, and external hosts. SSRF check per link.
- New UI/UX checks (performance, mobile, color, forms, hierarchy): each is its own module and section. Touch targets and mobile overflow moved from typography to mobile. Weights: accessibility 20, performance 15, typography 12, mobile 12, errors 10, navigation 10, forms 8, color 7, hierarchy 6 (sum 100). A module returning null (forms with no fields) is `skipped` and has no section.
