# UXray: Engineering PRD (for coding agent)

Read this file fully before any task. Keep replies short.

## 1. Product

Web app. User enters a URL (+ optional target page keyword). Server opens the site in headless Chromium, runs analysis modules, returns a scored report. UI shows the report.

Modules: `accessibility`, `performance`, `navigation` (only with a target), `typography`, `mobile`, `color`, `forms` (only when the page has form fields), `hierarchy`, `errors`, `generic` (aiLook; informational only, not in overall score).

## 2. Stack (fixed, do not add alternatives)

- Language: JavaScript, ESM (`"type": "module"`). No TypeScript.
- `web/`: React + Vite, plain CSS with CSS variables. No router (view state via useState, see DESIGN.md). Fonts self-hosted with `@fontsource` (no third-party font request).
- `server/`: Node 20+, Fastify, `playwright`, `@axe-core/playwright`.
- Tests: Vitest. Lint: ESLint (+ `eslint-plugin-jsx-a11y` in `web/`).
- No state library, no UI kit, no chart library, no CSS framework. Native `fetch`.

## 3. Agent rules (mandatory, in this order)

### 3.1 Before writing code
1. **Inspect first.** Read only files relevant to the task. Check if the feature, helper or component already exists. Reuse, do not duplicate.
2. **Find gaps.** List what the task needs that is missing (route wiring, error state, test, validation, config). Do it in the same change if small, else report in one line.
3. **Check dependents.** If another part of the code does the same job or must change with this one, say so and unify.
4. **Native first.** Prefer platform/Node APIs (`URL`, `fetch`, `AbortController`, `node:test`-free Vitest, CSS) over packages.
5. **Library check.** If logic is more than ~30 lines or a solved problem (parsing, contrast, validation, PDF, scheduling), check whether an installed dependency or a well-maintained npm package already does it. Prefer it if it is small, maintained and ESM-compatible. State the choice in one line.
6. **Shortest correct version.** Choose the implementation with the least code that stays readable. No abstractions, wrappers, config layers or "future-proof" options that no current requirement needs.
7. **Plan in max 3 lines**, then code.

### 3.2 While writing
- Smallest diff. Edit in place; never rewrite a whole file for a small change.
- No comments unless the reason is non-obvious. No dead code, no unused exports, no console logs left behind.
- No boilerplate, placeholder files or sample data beyond what a requirement uses.
- One responsibility per function. Pure functions for scoring and parsing so they are testable.
- Validate input at the API boundary only.

### 3.3 After writing
- Run `npm run lint` and the related tests. Fix before reporting.
- Re-check: anything left unwired? any duplicate logic created? any line removable?
- Reply format: what changed (files, 1 line each), what is missing or risky (max 3 bullets). No code re-pasting, no long explanations.

### 3.4 Token discipline
- Do not restate the task or these rules. Do not print full files after editing.
- Ask at most one clarifying question, only if blocked.
- Prefer one tool call that does several things over many small ones.

## 4. UI rules

- Mockups live in `docs/mockups/` (screenshots of every view, desktop 1280 px and mobile 375 px). **The mockup is the source of truth.** Match layout, spacing, copy and states. If a mockup is missing for a screen, follow DESIGN.md and ask before inventing structure.
- Build components from the mockup structure only. No extra sections, badges, cards or decoration.
- Every screen needs: loading, error, empty and success states where applicable.

### 4.1 Design tokens (defaults when mockup is silent)
- Light theme plus a token-only dark theme. Color values are defined in DESIGN.md section 2 (they override any earlier palette).
- Font: IBM Plex Sans + IBM Plex Mono (URLs, numbers). Body 16px, line-height 1.6. Sentence case.
- 8px spacing scale. Container max-width 1120px. 1px borders, 4px radius, no shadows.
- Severity = text label + small square marker, never color alone.
- Charts = flat CSS bars with numeric labels.

### 4.2 Banned (the UI must pass UXray's own aiLook and a11y checks)
No gradients, grain, glassmorphism, blur, glow, blobs, emojis, icon libraries, hover or transition effects, scroll animations, cursor effects, colored-border cards, three-icon-box rows, headline badges, Inter / Space Grotesk, serif italics, em dashes in copy, untouched shadcn defaults, buzzword copy.

### 4.3 Accessibility (required)
Semantic landmarks, labeled inputs, logical heading order, AA contrast, 2px solid visible focus outline, 44px touch targets, responsive 360px and up, no horizontal scroll.

## 5. Repo layout

```
UXray/
  web/src/{views/,components/,App.jsx,api.js,constants.js,history.js,theme.js,styles.css}
  server/src/{index.js,app.js,jobs.js,runner.js,browser.js,scoring.js,modules/,utils/url.js}
  server/test/{*.test.js,fixtures/}
  docs/{PRD.md,MVP.md,DESIGN.md,mockups/}
  .github/workflows/ci.yml
```

`app.js` holds the Fastify routes, `jobs.js` the in-memory job queue, `runner.js` the module pipeline, `browser.js` the shared Chromium and SSRF request guard.

## 6. API contract

- `POST /api/analyze` body `{ url, target? }` returns `{ id }` (202).
- `GET /api/analyze/:id` returns `{ status, steps: { <module id>: "waiting|running|done|failed|skipped" }, report? }`. UI polls every 1s.
- `GET /api/health`.
- `GET /api/criteria` returns the weights and thresholds the score functions use (shown on the criteria page).
- Jobs in an in-memory `Map`. Max 2 concurrent. Per-job timeout 60s. Finished jobs are removed after 30 min (the UI keeps the report in `localStorage`).
- `steps` keys are sent in execution order (performance first).
- Errors: `{ error: "code", message }` with proper HTTP status.

Report shape and step keys: see DESIGN.md section 4 (it overrides this file).

## 7. Module rules (use these methods, no alternatives)

- **a11y:** `@axe-core/playwright`. Map impact to severity. Score = 100 minus weighted penalties (critical 10, serious 5, moderate 2, minor 1), floor 0.
- **typography:** one `page.evaluate` with `getComputedStyle`: body font size, line-height, line length (chars per line), h1-h3 order, distinct font families, contrast comes from axe.
- **errors:** Playwright `page.on('console'|'response'|'requestfailed')`. Broken links: `fetch` HEAD on same-domain links, capped at 30.
- **navigation:** BFS over same-domain `<a href>`, depth 3, max 30 pages. Match target by keyword in URL, link text or title. Return shortest path.
- **aiLook:** one `page.evaluate` scanning computed styles and stylesheets: gradients, `:hover` transform rules, `backdrop-filter`, blur blobs, border-radius, emoji in headings, buzzword list, `Inter` font, em dash count. Each signal normalized 0-1, weighted sum to 0-100. Keep weights in one object.
- **performance:** Web Vitals observers registered by an init script before navigation (LCP, CLS, long tasks -> TBT after FCP), transfer sizes from Playwright `requestfinished`, image checks (oversized, heavy JPEG/PNG/GIF, below-fold without lazy). Runs first so later module scripts are not counted. INP needs real interaction, so TBT is the lab proxy.
- **mobile:** viewport meta (device-width, zoom not blocked), overflow at 375 px, touch targets under 24 px and whether they are crowded (WCAG 2.5.8 spacing). Touch targets and overflow moved here from typography.
- **color:** distinct colors and non-neutral hue families, WCAG 1.4.11 contrast of input/button border or fill against the surrounding background, dark mode support (prefers-color-scheme or color-scheme).
- **forms:** labels (placeholder-only counts as missing), autocomplete on personal-data fields, input types (email/tel), required fields in `novalidate` forms without `aria-describedby`. No fields: module returns null, step `skipped`, no section.
- **hierarchy:** spacing values on a 4 px grid and number of distinct values, filled call-to-action buttons above the fold (0 or more than 4 is a finding), h1 and enough text above the fold.
- **overall:** accessibility 20, performance 15, typography 12, mobile 12, errors 10, navigation 10, forms 8, color 7, hierarchy 6 (sum 100). Sections with score null or not run are excluded and the remaining weights renormalized; all null fails the job with `no_results`. generic excluded.
- A module failure must not fail the job: mark `failed`, continue.

## 8. Security and limits

- URL: only `http(s)`. Resolve host and reject private/loopback/link-local IPs (SSRF). Re-check after redirects.
- Page load timeout 20s, block downloads, one browser instance reused, new context per job.
- Escape all report strings in the UI (React default; never `dangerouslySetInnerHTML`).

## 9. Testing and CI

- Unit tests for scoring, URL validation, BFS, normalizers (pure functions).
- Fixture HTML pages in `server/test/fixtures/` with known violations (low contrast, small font, broken link, heavy gradient). Modules must detect them.
- CI (GitHub Actions): install, lint, test on push.

### 3.5 Report format (strict)
- The final reply is max 10 lines. No requirements, design, architecture, test plan, scenarios, user stories or delivery-steps sections. Do not write spec documents unless asked.
- Format: "Done: <1 line>. Files: <name: 4 words max>, ... . Checks: lint/test/build results in 1 line. Risks: max 3 short bullets or 'none'."
- Never restate the task, these rules, or file contents. No code in the reply.
- Planning notes stay in 3 lines before coding; do not repeat them in the final reply.
