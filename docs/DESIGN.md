# UXray: DESIGN.md (UI source of truth)

Read with `PRD.md` and `MVP.md`. **On conflict, this file wins for UI, tokens and the report data shape.** Mockups in `docs/mockups/` (screenshots of the built UI, `<view>-desktop.png` at 1280 px and `<view>-mobile.png` at 375 px) win over this file for pixel details. Stack: JavaScript, React + Vite, plain CSS in one `styles.css`. No router, no UI kit, no chart lib, no icon lib.

UI copy is Turkish (strings below are final). Code, class names and comments are English. No em dashes in copy.

## 1. Style

Minimal, editorial, typography-first audit dashboard. Single column, `max-width: 1120px`, 1px hairline dividers, no ornament, no shadows, no hover or transition effects, no animation. Must stay clean under print.

## 2. Tokens

```css
:root {
  --background: #ffffff;
  --text: #191a1b;
  --secondary: #394346;
  --border: #5e93a8;   /* 3.4:1 on white, WCAG 1.4.11 for input borders */
  --accent: #293135;
  --track: #a8d3e3;   /* empty score bar */
  --tint: #c8dde7;    /* secondary tinted surface */
  --space-1: 8px; --space-2: 16px; --space-3: 24px;
  --space-4: 32px; --space-6: 48px; --space-8: 64px;
  --radius: 4px;
  --container: 1120px;
}
/* dark (html[data-theme='dark'], default from prefers-color-scheme): background #121516, text #e8eaeb, secondary #b4bfc2,
   accent #e8eaeb, track #2c4650, on-accent #121516; logo gets a white backing. */
```

Fonts: IBM Plex Sans (400, 500) for text, IBM Plex Mono (400, 500) for scores, URLs, metrics, status strings, step numbers. Self-hosted through `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono`, imported in `main.jsx` (no Google Fonts request: it blocked rendering and raised LCP).

| Element | Spec |
|---|---|
| h1 hero | `clamp(2.25rem, 5vw, 4rem)`, lh 1.1, ls -0.04em, 500, max-w 720px |
| h2 | 1.75rem, lh 1.25, ls -0.025em, 500 |
| h3 | 1rem, 500 |
| eyebrow | 0.875rem, 500, ls 0.04em, uppercase, `--secondary` |
| lead | 1.125rem, lh 1.6, `--secondary`, max-w 640px |
| hero score | 5rem, mono, 500, ls -0.06em, lh 1, `--accent` |
| section score | 2.5rem, mono, 500, lh 1, `--accent` |

Body 16px, lh 1.6. Inputs and buttons: radius `--radius`, 1px `--border` (inputs), solid `--accent` fill (primary button, white text). Placeholder color `--secondary` (AA).

## 3. App structure

```
web/src/
  App.jsx            view state: "home" | "loading" | "report" | "history" | "criteria" (useState, no router)
  views/{Home,Loading,Report,History,Criteria}.jsx
  components/{Header,Footer,ScoreBar,ThemeToggle}.jsx
  constants.js       section titles/descriptions, severity labels, step labels
  api.js             fetch wrapper (start job, poll, criteria)
  history.js         localStorage helpers (max 20 entries, clear)
  theme.js           light/dark theme hook
  styles.css
```

Flow: `home` --submit--> `loading` --done--> `report`. Header "Geçmiş" opens `history`; "Raporu aç" opens `report`. Wordmark returns to `home`.

### Header / Footer
- Header: bottom 1px `--border`. Left: logo `/uxray-logo.svg` (64x40, `mix-blend-mode: multiply`, `alt=""`) + text "UXray" as home link. Right: text buttons "Puanlama" and "Geçmiş", then a 44x44 theme toggle (moon/sun inline SVG, aria-label "Koyu temaya geç"/"Açık temaya geç"). Theme defaults to the system setting, the choice is saved in localStorage (`uxray:theme`) and applied as `html[data-theme]` before first paint; dark mode uses `/uxray-logo-dark.svg`. Under 600px the "UXray" text is visually hidden and the logo is 48x30. (active view: `--text`, no underline; otherwise underlined, offset 4px).
- Footer: top 1px `--border`, two columns: "UXray" left, "Web sitesi kalite analizi" right.

### home (form-focused, fits about one screen)
- Eyebrow "Web sitesi kalite analizi"; h1 "Bir web sitesinin kullanıcı deneyimini ölçün."; lead explains what UXray does (copy in `Home.jsx`).
- Form grid `minmax(0,1.5fr) minmax(0,1fr) auto`:
    - `#url`: label "Web sitesi URL'si", mono, required, placeholder `https://ornek.com`.
    - `#target`: label "Hedef sayfa" + `<span class="optional">(isteğe bağlı)</span>`, placeholder "Örneğin, iletişim".
    - Button "Analiz et".
- `.how-it-works` (top divider, visually hidden h2 "Nasıl çalışır"): three columns 01-03 from `HOW_IT_WORKS` in `constants.js`, one column under 800px. Below it a sentence linking to "Puanlama ölçütleri". The per-section list lives on the criteria page, not on home.

### loading
- `.compact-page`. Eyebrow = hostname. h1 "Site analiz ediliyor". Lead "Bu işlem birkaç saniye sürebilir."
- `.progress-count` (mono, `--secondary`): "{n} / {total} adım tamamlandı", then a `<ScoreBar>` labeled "Analiz ilerlemesi" (finished steps / total, from real step states).
- `.status-list` (`aria-live="polite"`, `aria-labelledby` the h1), one row per step in the order the server runs them (key order of `steps`), the running row in weight 500, status right-aligned in mono: "Bekliyor" / "Çalışıyor" / "Tamamlandı" / "Başarısız" / "Uygulanamaz" (skipped).
  Step labels come from `SECTIONS[].step` in `constants.js` (Performans ölçümü, Erişilebilirlik denetimi, Navigasyon derinliği, Tipografi ve UX kuralları, Mobil kullanılabilirlik, Renk ve kontrast, Form denetimi, Görsel hiyerarşi, Hata tespiti, Generic Design Score).
- Data comes from polling `GET /api/analyze/:id` every 1s. No fake progress.

### report
- `.report-summary`: eyebrow = URL (mono, uppercase); h1 "Kalite raporu"; "{date} tarihinde analiz edildi." (format with `Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" })`).
- `.overall-score`: label "Genel puan", value (hero score), suffix "/100".
- `.report-actions`: primary button "PDF indir" calls `window.print()`, text buttons "Yeni analiz" (to `home`) and "Puanlama ölçütleri" (to `criteria`).
- `.score-overview` (`nav`, aria-label "Bölüm puanları"): one row per section: title as an in-page link to `#section-<id>`, score (mono), `<ScoreBar>`, "{n} bulgu". Under 600px the bar moves to its own line.
- `.report-sections`: one section per module that ran (up to ten), each: index 01-10, h2 title, description, section score + `<ScoreBar>`, then `.report-grid` (`1fr 1.5fr`):
    - left `.metrics-table`: mono key/value rows from `measurements`.
    - right `.findings-list`: `.severity` = 8x8 square marker + label, `<strong>` title, `<p>` recommendation.

| id | Title | Description |
|---|---|---|
| accessibility | Erişilebilirlik | WCAG 2.2 AA kriterleri ve temel yardımcı teknoloji desteği. |
| navigation | Navigasyon derinliği | Hedef sayfaya ulaşmak için gereken en az tıklama sayısı. |
| typography | Tipografi ve UX uyumu | Okunabilirlik, içerik hiyerarşisi ve arayüz kuralları. |
| errors | Hata tespiti | Konsol hataları, başarısız istekler ve bozuk bağlantılar. |
| performance | Performans | Core Web Vitals (LCP, CLS, TBT), sayfa ağırlığı ve görsel optimizasyonu. |
| mobile | Mobil kullanılabilirlik | Viewport, yakınlaştırma, yatay taşma, dokunma hedefi boyutu ve aralığı. |
| color | Renk ve kontrast | Palet tutarlılığı, kontrol kontrastı ve koyu mod. |
| forms | Formlar | Etiketler, hata mesajları, autocomplete, giriş türleri (form yoksa gösterilmez). |
| hierarchy | Görsel hiyerarşi | Boşluk ölçeği, ilk ekranda ana eylem ve içerik. |
| generic | Generic Design Score | Şablon benzeri görsel kalıpları ölçer, sitenin yapay zekâ ile yapıldığını kanıtlamaz. Genel puana dahil değildir. |

Severity labels: `critical` Kritik, `serious` Ciddi, `moderate` Orta, `minor` Küçük. Marker shape/label carries meaning; color is only secondary (use `--accent` shades or border styles, no red/green dependence).

### criteria ("Puanlama ölçütleri")
- Opened from the header ("Puanlama") and from the report actions. Eyebrow "Nasıl puanlıyoruz", h1 "Puanlama ölçütleri".
- Data from `GET /api/criteria` (same objects the score functions use): a weights table, then one table per section (Durum / Puan etkisi), then Generic signal weights.

### Print / PDF
- "PDF indir" prints a one-page A4 summary (`.print-summary`, hidden on screen): URL, date, overall score, a table of every section score and finding count, the 8 most severe findings, and a note that Generic is excluded. The on-screen report is hidden in print.

### history
- Eyebrow "Kayıtlı sonuçlar"; h1 "Analiz geçmişi"; lead "Daha önce tamamlanan site analizleri."
- `.history-table`: columns "URL", "Tarih", "Genel puan", and visually hidden "İşlem"; row button "Raporu aç" (`.text-button`). Below the table a text button "Geçmişi temizle" (asks with `confirm`, removes every saved report).
- Source: `localStorage` (no database in MVP). Entry = `{ id, url, date, score }`; full report stored under its `id`.

### States not in the mockup (add minimally, same styles)
- Invalid URL: inline message under the field, `role="alert"`: "Geçerli bir http veya https adresi girin."
- Job failed or unreachable: loading view becomes h1 "Analiz tamamlanamadı", lead = message, button "Ana sayfaya dön".
- Empty history: "Henüz kayıtlı analiz yok."

## 4. Data contract (overrides PRD report shape and step keys)

Server returns UI-ready data, language-neutral. Web adds all Turkish text from `constants.js`.

// GET /api/analyze/:id
{
  status: "running" | "done" | "failed",
  steps: { accessibility: "waiting|running|done|failed|skipped", performance, navigation, typography, mobile, color, forms, hierarchy, errors, generic },
  report: {            // when done
    id, url, target, analyzedAt /* ISO */, overallScore /* 0-100, excludes generic */,
    sections: [{
      id: "accessibility" | "performance" | "navigation" | "typography" | "mobile" | "color" | "forms" | "hierarchy" | "errors" | "generic",
      score,                                  // 0-100, or null if module failed
      measurements: [["label", "value"]],     // label is Turkish, produced in constants map by key if possible
      findings: [{ severity: "critical|serious|moderate|minor", title, recommendation }]
    }]
  }
  error?: { code, message }
}
```

Rules: module ids = step keys = section ids. When no `target` is given, `navigation` is absent from both `steps` and `sections`; the UI shows only the steps and sections it receives (numbered in order). A failed module has `score: null`, empty lists; UI shows "Analiz edilemedi" in place of the score. Measurement labels may be Turkish strings defined in the server module (single place per module) since they are fixed per metric.

## 5. Responsive

- `<= 800px`: form one column, button full width, `.report-grid` one column.
- `<= 600px`: container padding 48px to 32px, h1 2.5rem, `.report-summary` stacked and left aligned, `.history-table` becomes stacked rows: hide `thead`, each `td` has `data-label`, shown via `td::before { content: attr(data-label) }`.
- Touch targets at least 44px.

## 6. Accessibility

- Focus: `button:focus-visible, input:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`
- `.visually-hidden` clip pattern for hidden labels, never `display: none`.
- ScoreBar: `role="progressbar"`, `aria-valuenow`, `aria-valuemin="0"`, `aria-valuemax="100"`, plus `aria-label` (e.g. "Erişilebilirlik puanı"). Flat CSS bar: `--track` background, `--accent` fill, width = score%.
- Landmarks: `header`, `main`, `footer`. One h1 per view, h2 per section, h3 only inside findings if needed. Each section uses `aria-labelledby`.
- Set `document.title` per view. Move focus to the h1 on view change (`tabIndex={-1}`).
- Inputs: visible labels, `required`, `type="url"` off (use `inputMode="url"`) so custom validation message shows.

## 7. Print

Print shows only `.print-summary` (see "Print / PDF" above) with `@page { size: A4; margin: 14mm }` and light tokens.

## 8. Do not

Add colors, fonts, shadows, gradients, icons, emojis, animations or hover styles beyond this file. Do not copy Figma-export code as is: rebuild it as JSX following section 3, with the fewest components and no dead styles.

### Assets
- Logo: `web/public/uxray-logo.svg`, referenced in code as `/uxray-logo.svg`.
- Use it only in the header wordmark (64x40, `alt=""`, next to the text "UXray"). Do not recreate, redraw or replace it with an icon or SVG.
- Favicon: use the same file via `<link rel="icon" href="/uxray-logo.svg">` in `index.html`.
- Mockup images stay in `docs/mockups/` and are never imported by the app.