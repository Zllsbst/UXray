# UXray

UXray analyzes a public website in headless Chromium and returns a scored quality report: accessibility, performance (Core Web Vitals, page weight, images), navigation depth, typography, mobile usability, color and contrast, forms, visual hierarchy, errors, and an informational Generic Design Score. The UI is in Turkish.

## Screens

Screenshots of every view (desktop 1280 px and mobile 375 px) are in [`docs/mockups/`](docs/mockups/): home, loading, report, history and criteria.

![Report](docs/mockups/report-desktop.png)

## Project structure

```
server/   Fastify API, Playwright analysis modules, Vitest tests and fixture pages
web/      React + Vite UI (Turkish copy, plain CSS)
docs/     PRD.md (engineering rules), MVP.md (scope), DESIGN.md (UI and data contract), mockups/
```

## Requirements

- Node.js 20 or newer (Vite 8 needs 20.19+)
- npm

## Install

```bash
cd server && npm install && npx playwright install chromium
cd ../web && npm install
```

## Run (two terminals)

```bash
cd server && npm run dev   # API on http://localhost:3000
cd web && npm run dev      # UI on http://localhost:5173 (proxies /api to :3000)
```

To analyze UXray's own UI during development, start the server with `ALLOW_PRIVATE_HOSTS=1` (PowerShell: `$env:ALLOW_PRIVATE_HOSTS=1; npm run dev`). The flag is off by default and ignored when `NODE_ENV=production`. Analyze a build (`npm run build && npm run preview`, port 4173) rather than the dev server, whose HMR websocket shows up as console errors.

## Scripts

| Folder | Script | Does |
|---|---|---|
| server | `npm run dev` | Start the API with file watching |
| server | `npm test` | Vitest (unit, fixture and end-to-end tests) |
| server | `npm run lint` | ESLint |
| web | `npm run dev` / `build` / `preview` | Vite |
| web | `npm run lint` | ESLint with jsx-a11y |

CI (`.github/workflows/ci.yml`) runs server lint and tests, web lint and build on every push.

## API

- `GET /api/health` returns `{ "status": "ok" }`.
- `GET /api/criteria` returns the weights, thresholds and penalties used by the score functions (`RULES` in `server/src/scoring.js`); the UI's "Puanlama ölçütleri" page renders it.
- `POST /api/analyze` with `{ "url": "https://...", "target": "iletişim" }` (target optional; without it the navigation check is skipped and left out of the report) returns `202 { "id" }`. Errors: `400 invalid_url`, `400 ssrf_rejected`.
- `GET /api/analyze/:id` returns `{ status, steps, report?, error? }`; `404 not_found` for unknown ids. Poll every second.

Jobs live in memory (lost on restart), at most 2 run at once, each has a 60 s timeout, and finished jobs are dropped after 30 minutes (the UI keeps reports in `localStorage`). The report shape is defined in `docs/DESIGN.md` section 4.

## Scoring

Overall score = weighted average of available sections: accessibility 20, performance 15, typography 12, mobile 12, errors 10, navigation 10, forms 8, color 7, hierarchy 6 (sum 100). Sections that could not be analyzed (`null`) are left out and the weights renormalized. If none produce a score the job fails with `no_results`.

The **Generic Design Score** counts template-like visual patterns (gradients, glass effects, emoji headings, buzzwords, Inter font and similar). Higher means more template-like. It does not prove a site was made with AI and is never part of the overall score.

## Self-audit

UXray was run on its own production build (`ALLOW_PRIVATE_HOSTS=1`, `npm run build && npm run preview`). Result on 17 December 2026: overall score 100/100, accessibility 100 (0 axe violations), performance 100, typography, mobile, color, forms, hierarchy and errors 100 each, Generic Design Score 0 (no template-like patterns). Two earlier findings were fixed: Google Fonts blocked rendering (LCP 3.1 s, fonts are now self-hosted) and an SVG logo was flagged as an oversized image (vector images are now skipped by that check).

## Security

Only `http` and `https` URLs are accepted. Hostnames are resolved and private, loopback and link-local addresses are rejected. Every browser request, every redirect hop and every link check is validated the same way.

## Known limits

- Single-page apps that render links with JavaScript or use buttons for navigation give poor navigation results (deeper levels are read as static HTML).
- Bot protection, CAPTCHAs and login walls block analysis or produce the protection page's results.
- Line length is an estimate (element width / half the font size); touch targets and font checks look at the first 4000 elements.
- Results depend on one page load at 1280 px width plus one 375 px mobile pass.
- Performance numbers are lab values from a single headless load through the SSRF guard; they are not field (CrUX) data, and INP is approximated by TBT.
- Form error handling is checked statically (no form is submitted).
