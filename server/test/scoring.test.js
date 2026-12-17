import { describe, it, expect } from 'vitest';
import {
  a11yScore,
  errorsScore,
  typographyScore,
  genericScore,
  GENERIC_WEIGHTS,
  scoreFromClicks,
  matchTarget,
  overallScore,
  sortFindings,
  OVERALL_WEIGHTS,
  performanceScore,
  mobileScore,
  colorScore,
  formsScore,
  hierarchyScore,
} from '../src/scoring.js';

describe('a11yScore', () => {
  it('returns 100 for empty or invalid violations', () => {
    expect(a11yScore()).toBe(100);
    expect(a11yScore([])).toBe(100);
    expect(a11yScore(null)).toBe(100);
  });

  it('calculates weighted penalties correctly for single violations', () => {
    expect(a11yScore([{ impact: 'critical' }])).toBe(90);
    expect(a11yScore([{ impact: 'serious' }])).toBe(95);
    expect(a11yScore([{ impact: 'moderate' }])).toBe(98);
    expect(a11yScore([{ impact: 'minor' }])).toBe(99);
  });

  it('defaults null or unknown impact to minor (penalty 1)', () => {
    expect(a11yScore([{ impact: null }])).toBe(99);
    expect(a11yScore([{ impact: undefined }])).toBe(99);
    expect(a11yScore([{ impact: 'unknown' }])).toBe(99);
  });

  it('accumulates penalties across multiple violations', () => {
    const violations = [
      { impact: 'critical' }, // -10
      { impact: 'serious' },  // -5
      { impact: 'moderate' }, // -2
      { impact: 'minor' },    // -1
      { impact: null },       // -1
    ];
    // 100 - (10 + 5 + 2 + 1 + 1) = 81
    expect(a11yScore(violations)).toBe(81);
  });

  it('floors score at 0 if penalties exceed 100', () => {
    const violations = Array.from({ length: 15 }, () => ({ impact: 'critical' }));
    expect(a11yScore(violations)).toBe(0);
  });
});

describe('errorsScore', () => {
  it('returns 100 for empty, missing or null counts', () => {
    expect(errorsScore()).toBe(100);
    expect(errorsScore({})).toBe(100);
    expect(errorsScore(null)).toBe(100);
    expect(errorsScore(undefined)).toBe(100);
  });

  it('calculates individual penalties accurately', () => {
    expect(errorsScore({ brokenLinks: 1 })).toBe(92); // -8
    expect(errorsScore({ status5xx: 1 })).toBe(92);   // -8
    expect(errorsScore({ status4xx: 1 })).toBe(97);   // -3
    expect(errorsScore({ consoleErrors: 1 })).toBe(97); // -3
    expect(errorsScore({ failedRequests: 1 })).toBe(97); // -3
  });

  it('accumulates penalties across mixed error types', () => {
    // 100 - (2*8 + 1*8 + 2*3 + 1*3 + 1*3) = 100 - (16 + 8 + 6 + 3 + 3) = 100 - 36 = 64
    expect(
      errorsScore({
        brokenLinks: 2,
        status5xx: 1,
        status4xx: 2,
        consoleErrors: 1,
        failedRequests: 1,
      }),
    ).toBe(64);
  });

  it('caps each error type so one noisy type cannot zero the score', () => {
    expect(errorsScore({ brokenLinks: 20 })).toBe(60);
    expect(errorsScore({ consoleErrors: 50 })).toBe(76);
  });

  it('floors score at 0 when every capped type is maxed out', () => {
    expect(
      errorsScore({
        brokenLinks: 99,
        status5xx: 99,
        status4xx: 99,
        consoleErrors: 99,
        failedRequests: 99,
      }),
    ).toBe(0);
  });
});

describe('typographyScore', () => {
  it('returns 100 for default/clean metrics', () => {
    expect(typographyScore()).toBe(100);
    expect(typographyScore({})).toBe(100);
    expect(typographyScore(null)).toBe(100);
    expect(
      typographyScore({
        bodyFontSize: 16,
        minFontSize: 16,
        shareUnder12: 0,
        lineHeightRatio: 1.6,
        medianLineLength: 65,
        h1Count: 1,
        skippedHeadingLevels: false,
        fontFamiliesCount: 1,
      }),
    ).toBe(100);
  });

  it('penalizes body font size properly (< 14 bad: -15, 14-15 warn: -5)', () => {
    expect(typographyScore({ bodyFontSize: 12 })).toBe(85);
    expect(typographyScore({ bodyFontSize: 14.5 })).toBe(95);
    expect(typographyScore({ bodyFontSize: 16 })).toBe(100);
  });

  it('penalizes small text share > 5% (-10)', () => {
    expect(typographyScore({ shareUnder12: 10 })).toBe(90);
    expect(typographyScore({ shareUnder12: 3 })).toBe(100);
  });

  it('penalizes line-height ratio outside 1.4-1.8 (-10)', () => {
    expect(typographyScore({ lineHeightRatio: 1.1 })).toBe(90);
    expect(typographyScore({ lineHeightRatio: 2.1 })).toBe(90);
    expect(typographyScore({ lineHeightRatio: 1.6 })).toBe(100);
  });

  it('penalizes line length outside 45-90 (-8)', () => {
    expect(typographyScore({ medianLineLength: 30 })).toBe(92);
    expect(typographyScore({ medianLineLength: 110 })).toBe(92);
    expect(typographyScore({ medianLineLength: 65 })).toBe(100);
  });

  it('penalizes heading order violations (no h1, multiple h1, or skipped levels: -15)', () => {
    expect(typographyScore({ h1Count: 0 })).toBe(85);
    expect(typographyScore({ h1Count: 2 })).toBe(85);
    expect(typographyScore({ h1Count: 1, skippedHeadingLevels: true })).toBe(85);
    expect(typographyScore({ h1Count: 1, skippedHeadingLevels: false })).toBe(100);
  });

  it('penalizes font families count > 3 (-5 each, capped at 15)', () => {
    expect(typographyScore({ fontFamiliesCount: 3 })).toBe(100);
    expect(typographyScore({ fontFamiliesCount: 4 })).toBe(95);
    expect(typographyScore({ fontFamiliesCount: 5 })).toBe(90);
    expect(typographyScore({ fontFamiliesCount: 8 })).toBe(85); // capped at 15
  });

  it('accumulates multiple penalties and floors at 0', () => {
    const badMetrics = {
      bodyFontSize: 10, // -15
      shareUnder12: 25, // -10
      lineHeightRatio: 1.0, // -10
      medianLineLength: 120, // -8
      h1Count: 0, // -15
      skippedHeadingLevels: true, // (same heading penalty)
      fontFamiliesCount: 5, // -10
    };
    // 100 - (15 + 10 + 10 + 8 + 15 + 10) = 32
    expect(typographyScore(badMetrics)).toBe(32);
  });
});

describe('genericScore', () => {
  it('returns 0 for empty or missing signals', () => {
    expect(genericScore()).toBe(0);
    expect(genericScore({})).toBe(0);
    expect(genericScore(null)).toBe(0);
  });

  it('calculates weighted sum correctly for single active signals', () => {
    expect(genericScore({ gradientBackgrounds: 1.0 })).toBe(15);
    expect(genericScore({ hoverTransformRules: 1.0 })).toBe(10);
    expect(genericScore({ glassmorphism: 1.0 })).toBe(10);
    expect(genericScore({ blurredBlobs: 1.0 })).toBe(10);
    expect(genericScore({ highBorderRadiusShare: 1.0 })).toBe(10);
    expect(genericScore({ emojisInHeadingsButtons: 1.0 })).toBe(10);
    expect(genericScore({ buzzwords: 1.0 })).toBe(10);
    expect(genericScore({ bannedFonts: 1.0 })).toBe(10);
    expect(genericScore({ emDashes: 1.0 })).toBe(5);
    expect(genericScore({ coloredBorderCards: 1.0 })).toBe(10);
  });

  it('returns 100 when all normalized signals are 1.0', () => {
    const allSignals = Object.keys(GENERIC_WEIGHTS).reduce((acc, key) => {
      acc[key] = 1.0;
      return acc;
    }, {});
    expect(genericScore(allSignals)).toBe(100);
  });

  it('handles partial normalized signals correctly', () => {
    const mixed = {
      gradientBackgrounds: 0.5, // 0.5 * 0.15 = 0.075
      glassmorphism: 0.5,        // 0.5 * 0.10 = 0.05
      buzzwords: 1.0,           // 1.0 * 0.10 = 0.10
      bannedFonts: 1.0,         // 1.0 * 0.10 = 0.10
    };
    // sum = 0.325 -> 33
    expect(genericScore(mixed)).toBe(33);
  });

  it('clamps signal values between 0 and 1', () => {
    expect(genericScore({ gradientBackgrounds: 2.5 })).toBe(15);
    expect(genericScore({ hoverTransformRules: -0.5 })).toBe(0);
  });
});

describe('scoreFromClicks', () => {
  it('returns 100 for 0, 1, 2 clicks', () => {
    expect(scoreFromClicks(0)).toBe(100);
    expect(scoreFromClicks(1)).toBe(100);
    expect(scoreFromClicks(2)).toBe(100);
  });

  it('returns 80 for 3 clicks', () => {
    expect(scoreFromClicks(3)).toBe(80);
  });

  it('returns 60 for 4 clicks', () => {
    expect(scoreFromClicks(4)).toBe(60);
  });

  it('returns 40 for 5 or more clicks', () => {
    expect(scoreFromClicks(5)).toBe(40);
    expect(scoreFromClicks(10)).toBe(40);
  });

});


describe('matchTarget', () => {
  it('matches keyword in URL path case-insensitively with Turkish characters', () => {
    expect(
      matchTarget('iletişim', { url: 'https://example.com/ILETISIM' }),
    ).toBe(true);
    expect(
      matchTarget('İletişim', { url: 'https://example.com/iletişim' }),
    ).toBe(true);
    expect(
      matchTarget('contact', { url: 'https://example.com/pages/contact-us' }),
    ).toBe(true);
  });

  it('matches keyword in link text', () => {
    expect(
      matchTarget('Hakkımızda', {
        url: 'https://example.com/about',
        text: 'Bizim Hakkımızda Daha Fazla Bilgi',
      }),
    ).toBe(true);
    expect(
      matchTarget('giriş', {
        url: 'https://example.com/user',
        text: 'Üye GİRİŞİ Yap',
      }),
    ).toBe(true);
  });

  it('matches keyword in page title', () => {
    expect(
      matchTarget('Sepet', {
        url: 'https://example.com/checkout',
        title: 'Alışveriş Sepetim | UXray',
      }),
    ).toBe(true);
  });

  it('returns false when keyword is not found or invalid', () => {
    expect(
      matchTarget('iletişim', {
        url: 'https://example.com/products',
        text: 'Ürünlerimiz',
        title: 'Ürün Kataloğu',
      }),
    ).toBe(false);
    expect(matchTarget('', { url: 'https://example.com/test' })).toBe(false);
    expect(matchTarget(null, { url: 'https://example.com/test' })).toBe(false);
  });
});

describe('overallScore', () => {
  it('uses OVERALL_WEIGHTS (sum 100) over all nine scored sections', () => {
    expect(Object.values(OVERALL_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    const sections = Object.keys(OVERALL_WEIGHTS).map((id) => ({ id, score: 100 }));
    sections[0].score = 50; // accessibility, weight 20
    expect(overallScore([...sections, { id: 'generic', score: 0 }])).toBe(90);
  });

  it('excludes generic and null sections and renormalizes', () => {
    expect(
      overallScore([
        { id: 'accessibility', score: 80 },
        { id: 'navigation', score: null },
        { id: 'errors', score: 40 },
        { id: 'generic', score: 100 },
      ]),
    ).toBe(Math.round((80 * 30 + 40 * 15) / 45));
  });

  it('returns null when nothing weighted has a score', () => {
    expect(overallScore([])).toBeNull();
    expect(overallScore([{ id: 'generic', score: 90 }, { id: 'errors', score: null }])).toBeNull();
  });
});

describe('sortFindings', () => {
  it('sorts by severity, then by count in the title', () => {
    const sorted = sortFindings([
      { severity: 'minor', title: 'a (9)' },
      { severity: 'serious', title: 'b (2)' },
      { severity: 'serious', title: 'c (7)' },
      { severity: 'critical', title: 'd' },
    ]);
    expect(sorted.map((f) => f.title)).toEqual(['d', 'c (7)', 'b (2)', 'a (9)']);
  });
});

describe('new UI/UX module scores', () => {
  const MB = 1024 * 1024;

  it('performanceScore bands LCP, CLS, TBT, weight and caps image issues', () => {
    const good = { lcp: 1200, cls: 0.02, tbt: 50, totalBytes: MB, imageIssues: 0 };
    expect(performanceScore(good)).toBe(100);
    expect(performanceScore({ ...good, lcp: 3000 })).toBe(85);
    expect(performanceScore({ ...good, lcp: null })).toBe(100);
    expect(performanceScore({ lcp: 5000, cls: 0.3, tbt: 900, totalBytes: 6 * MB, imageIssues: 20 })).toBe(0);
  });

  it('mobileScore penalizes missing viewport, blocked zoom, overflow and crowded targets', () => {
    const good = { hasViewport: true, deviceWidth: true, zoomBlocked: false, hasOverflow: false, crowdedTargets: 0, smallTargets: 0 };
    expect(mobileScore(good)).toBe(100);
    expect(mobileScore({ ...good, zoomBlocked: true })).toBe(75);
    expect(mobileScore({ ...good, smallTargets: 3, crowdedTargets: 2 })).toBe(91);
    expect(mobileScore({ ...good, hasViewport: false, hasOverflow: true })).toBe(45);
  });

  it('colorScore', () => {
    expect(colorScore({ lowContrastControls: 0, hueFamilies: 2, distinctColors: 10, darkMode: true })).toBe(100);
    expect(colorScore({ lowContrastControls: 10, hueFamilies: 7, distinctColors: 30, darkMode: false })).toBe(45);
  });

  it('formsScore caps each problem type', () => {
    expect(formsScore({ unlabeled: 0, noErrorFeedback: 0, missingAutocomplete: 0, wrongType: 0 })).toBe(100);
    expect(formsScore({ unlabeled: 9, noErrorFeedback: 1, missingAutocomplete: 2, wrongType: 1 })).toBe(44);
  });

  it('hierarchyScore', () => {
    const good = { ctasAboveFold: 1, h1AboveFold: true, foldText: 300, onGridShare: 95, distinct: 8 };
    expect(hierarchyScore(good)).toBe(100);
    expect(hierarchyScore({ ...good, ctasAboveFold: 0, h1AboveFold: false, foldText: 10 })).toBe(55);
  });
});
