import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createJobPage, closeBrowser } from '../src/browser.js';
import { createFixtureServer } from './fixtures/server.js';
import { runPerformance, analyzeImages } from '../src/modules/performance.js';
import { runMobile, parseViewportMeta } from '../src/modules/mobile.js';
import { runColor, contrastRatio, countHueFamilies, lowContrastControls } from '../src/modules/color.js';
import { runForms, fieldProblems } from '../src/modules/forms.js';
import { runHierarchy, spacingConsistency } from '../src/modules/hierarchy.js';

describe('UI/UX module pure helpers', () => {
  it('parseViewportMeta detects missing tag, device width and blocked zoom', () => {
    expect(parseViewportMeta(null).hasViewport).toBe(false);
    expect(parseViewportMeta('width=device-width, initial-scale=1')).toEqual({
      hasViewport: true,
      deviceWidth: true,
      zoomBlocked: false,
    });
    expect(parseViewportMeta('width=device-width, user-scalable=no').zoomBlocked).toBe(true);
    expect(parseViewportMeta('width=device-width, maximum-scale=1').zoomBlocked).toBe(true);
    expect(parseViewportMeta('width=1024').deviceWidth).toBe(false);
  });

  it('contrastRatio matches WCAG reference values', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 0);
    expect(contrastRatio([238, 238, 238], [255, 255, 255])).toBeLessThan(1.2);
  });

  it('countHueFamilies ignores neutrals and buckets hues', () => {
    expect(countHueFamilies([[0, 0, 0], [128, 128, 128], [255, 255, 255]])).toBe(0);
    expect(countHueFamilies([[220, 20, 20], [200, 30, 30], [20, 20, 220]])).toBe(2);
  });

  it('lowContrastControls passes a control when border or fill reaches 3:1', () => {
    const white = [255, 255, 255];
    expect(
      lowContrastControls([
        { border: [238, 238, 238], fill: white, surrounding: white },
        { border: [85, 85, 85], fill: white, surrounding: white },
        { border: null, fill: [31, 79, 216], surrounding: white },
        { border: null, fill: null, surrounding: white },
      ]),
    ).toBe(1);
  });

  it('fieldProblems flags missing labels, autocomplete and wrong types by purpose', () => {
    expect(
      fieldProblems({ type: 'text', hint: 'email  E-posta', hasName: false, placeholderOnly: true, autocomplete: '' }),
    ).toEqual({ unlabeled: true, placeholderOnly: true, missingAutocomplete: true, wrongType: true });
    expect(
      fieldProblems({ type: 'text', hint: 'q Ara', hasName: true, placeholderOnly: false, autocomplete: '' }),
    ).toEqual({ unlabeled: false, placeholderOnly: false, missingAutocomplete: false, wrongType: false });
  });

  it('spacingConsistency measures the share on a 4 px grid', () => {
    expect(spacingConsistency([8, 16, 24, 8])).toEqual({ onGridShare: 100, distinct: 3 });
    expect(spacingConsistency([7, 13, 16, 8]).onGridShare).toBe(50);
  });

  it('analyzeImages counts oversized, heavy legacy and non-lazy below-fold images', () => {
    const images = [
      { url: 'https://a.com/big.jpg', naturalWidth: 2400, renderedWidth: 300, belowFold: true, lazy: false },
      { url: 'https://a.com/ok.webp', naturalWidth: 600, renderedWidth: 600, belowFold: false, lazy: false },
      { url: 'https://a.com/logo.svg', naturalWidth: 800, renderedWidth: 64, belowFold: false, lazy: false },
    ];
    const bytes = new Map([['https://a.com/big.jpg', 500 * 1024]]);
    expect(analyzeImages(images, bytes)).toEqual({ oversized: 1, legacyHeavy: 1, notLazy: 1 });
  });
});

describe('UI/UX modules on fixtures', () => {
  let fixtureServer;
  let baseUrl;
  const results = {};

  const analyze = async (file) => {
    const { page, context, events } = await createJobPage();
    try {
      await page.goto(`${baseUrl}/${file}`, { waitUntil: 'load' });
      const out = {};
      for (const [id, run] of Object.entries({
        performance: runPerformance,
        mobile: runMobile,
        color: runColor,
        forms: runForms,
        hierarchy: runHierarchy,
      })) {
        out[id] = await run({ page, events });
      }
      return out;
    } finally {
      await context.close();
    }
  };

  beforeAll(async () => {
    fixtureServer = createFixtureServer();
    ({ baseUrl } = await fixtureServer.start());
    results.bad = await analyze('ux-bad.html');
    results.good = await analyze('ux-good.html');
    results.noForm = await analyze('simple.html');
  });

  afterAll(async () => {
    await fixtureServer.stop();
    await closeBrowser();
  });

  const m = (result) => Object.fromEntries(result.measurements);

  it('performance: catches the 400 ms main-thread block', () => {
    expect(parseInt(m(results.bad.performance)['TBT (engellenen süre)'], 10)).toBeGreaterThan(200);
    expect(results.good.performance.score).toBeGreaterThan(results.bad.performance.score);
    expect(m(results.good.performance)['LCP (en büyük içerik)']).toMatch(/sn$/);
  });

  it('mobile: blocked zoom, overflow and crowded tiny links on the bad page; clean good page', () => {
    const bad = m(results.bad.mobile);
    expect(bad['Yakınlaştırma']).toBe('Engelli');
    expect(bad['Mobilde yatay taşma']).toBe('Var');
    expect(Number(bad['Sıkışık küçük hedef'])).toBeGreaterThanOrEqual(4);
    expect(results.good.mobile.score).toBe(100);
  });

  it('color: low-contrast input border and scattered palette vs a calm palette with dark mode', () => {
    const bad = m(results.bad.color);
    expect(Number(bad['Düşük kontrastlı kontrol'])).toBeGreaterThanOrEqual(2);
    expect(Number(bad['Ton ailesi (nötrler hariç)'])).toBeGreaterThan(4);
    expect(m(results.good.color)['Koyu mod']).toBe('Var');
    expect(results.good.color.score).toBe(100);
  });

  it('forms: placeholder-only label, missing autocomplete, wrong type, no error feedback; skipped without forms', () => {
    const bad = m(results.bad.forms);
    expect(bad['Etiketsiz alan']).toBe(1);
    expect(bad['autocomplete eksik']).toBe(2);
    expect(bad['Yanlış giriş türü']).toBe(2);
    expect(bad['Hata mesajı bağlanmamış']).toBe(1);
    expect(results.good.forms.score).toBe(100);
    expect(results.noForm.forms).toBeNull();
  });

  it('hierarchy: no CTA and h1 below the fold vs a clear first screen', () => {
    const bad = m(results.bad.hierarchy);
    expect(bad['İlk ekrandaki vurgulu düğme']).toBe(0);
    expect(bad['Ana başlık ilk ekranda']).toBe('Hayır');
    expect(results.good.hierarchy.score).toBe(100);
  });
});
