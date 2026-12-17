import { genericScore } from '../scoring.js';

/**
 * Buzzwords list in English and Turkish (passed into page.evaluate).
 */
const BUZZWORDS = [
  'seamless',
  'supercharge',
  'unlock',
  'elevate',
  'all-in-one',
  'game-changer',
  'next-generation',
  'next-gen',
  'revolutionary',
  'effortless',
  'unleash',
  'streamline',
  'cutting-edge',
  'kesintisiz',
  'güçlü',
  'devrim',
  'zahmetsiz',
  'benzersiz',
  'dönüştürün',
  'optimize edin',
  'hepsi bir arada',
];

/**
 * Extracts generic design signals directly from the DOM and stylesheets.
 * Must run inside browser page.evaluate context.
 */
function extractGenericSignals(buzzwordList) {
  /* global window, document */
  const isVisible = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0'
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const parseRgb = (colorStr) => {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const match = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (!match) return null;
    return {
      r: parseInt(match[1], 10),
      g: parseInt(match[2], 10),
      b: parseInt(match[3], 10),
      a: match[4] !== undefined ? parseFloat(match[4]) : 1,
    };
  };

  const getHue = (r, g, b) => {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max === min) return 0;
    const d = max - min;
    let h;
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    return h * 60;
  };

  // Computed gradients always serialize colors as rgb()/rgba().
  const isPurpleToBlue = (gradient) =>
    (gradient.match(/rgba?\([^)]*\)/gi) || []).some((color) => {
      const rgb = parseRgb(color);
      if (!rgb || rgb.a <= 0.1) return false;
      const hue = getHue(rgb.r, rgb.g, rgb.b);
      return hue >= 240 && hue <= 290;
    });

  const isNonNeutral = (colorStr) => {
    const rgb = parseRgb(colorStr);
    if (!rgb || rgb.a < 0.1) return false;
    return Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b) > 25;
  };

  const allElements = Array.from(document.body.querySelectorAll('*')).filter(isVisible);

  // 1. Gradients
  let gradientCount = 0;
  let hasPurpleBlueGradient = false;
  let hasGradientText = false;

  for (const el of allElements) {
    const style = window.getComputedStyle(el);
    const bgImage = style.backgroundImage || '';
    if (bgImage.includes('gradient')) {
      gradientCount++;
      if (isPurpleToBlue(bgImage)) {
        hasPurpleBlueGradient = true;
      }
      const bgClip = style.backgroundClip || style.webkitBackgroundClip || '';
      if (bgClip.includes('text')) {
        hasGradientText = true;
      }
    }
  }

  // 2. Hover transform rules in stylesheets
  let hoverTransformRulesCount = 0;
  try {
    for (const sheet of document.styleSheets) {
      try {
        const rules = sheet.cssRules || sheet.rules;
        if (!rules) continue;
        for (const rule of rules) {
          if (rule.selectorText && rule.selectorText.includes(':hover')) {
            const cssText = rule.cssText || rule.style?.cssText || '';
            if (
              cssText.includes('transform') ||
              cssText.includes('translate') ||
              cssText.includes('scale')
            ) {
              hoverTransformRulesCount++;
            }
          }
        }
      } catch {
        // Cross-origin stylesheet access blocked
      }
    }
  } catch {
    // StyleSheets access blocked
  }

  // 3. backdrop-filter blur (glassmorphism)
  let glassmorphismCount = 0;
  for (const el of allElements) {
    const style = window.getComputedStyle(el);
    const bf = style.backdropFilter || style.webkitBackdropFilter || '';
    if (bf.includes('blur')) {
      glassmorphismCount++;
    }
  }

  // 4. Large absolutely positioned blurred decorative elements (filter: blur)
  let blurredBlobsCount = 0;
  for (const el of allElements) {
    const style = window.getComputedStyle(el);
    const filter = style.filter || style.webkitFilter || '';
    if (filter.includes('blur')) {
      const pos = style.position;
      if (pos === 'absolute' || pos === 'fixed') {
        const rect = el.getBoundingClientRect();
        if (rect.width >= 80 || rect.height >= 80) {
          blurredBlobsCount++;
        }
      }
    }
  }

  // 5. Share of elements with border-radius >= 16px
  let highRadiusCount = 0;
  for (const el of allElements) {
    const style = window.getComputedStyle(el);
    const br = parseFloat(style.borderRadius);
    if (!isNaN(br) && br >= 16) {
      highRadiusCount++;
    }
  }
  const totalElements = allElements.length || 1;
  const highRadiusShare = (highRadiusCount / totalElements) * 100;

  // 6. Emojis in headings and buttons
  const headingsAndButtons = Array.from(
    document.querySelectorAll('h1, h2, h3, h4, h5, h6, button, a[role="button"], .btn'),
  ).filter(isVisible);

  let emojiCount = 0;
  for (const el of headingsAndButtons) {
    const text = el.innerText || el.textContent || '';
    const matches = text.match(/\p{Extended_Pictographic}/gu);
    if (matches) {
      emojiCount += matches.length;
    }
  }

  // 7. Buzzword density
  const fullText = (document.body.innerText || document.body.textContent || '').toLowerCase();
  let buzzwordCount = 0;
  for (const word of buzzwordList) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
    const matches = fullText.match(regex);
    if (matches) {
      buzzwordCount += matches.length;
    }
  }

  // 8. Fonts Inter or Space Grotesk
  const bannedFontFamilies = ['inter', 'space grotesk'];
  let hasBannedFont = false;
  const checkedFonts = new Set();
  const bodyFamily = (window.getComputedStyle(document.body).fontFamily || '').toLowerCase();
  checkedFonts.add(bodyFamily);

  for (const el of allElements) {
    const ff = (window.getComputedStyle(el).fontFamily || '').toLowerCase();
    if (ff) checkedFonts.add(ff);
  }

  for (const fontName of bannedFontFamilies) {
    for (const ff of checkedFonts) {
      if (ff.includes(fontName)) {
        hasBannedFont = true;
        break;
      }
    }
    if (hasBannedFont) break;
  }

  // 9. Em dash count in visible text
  const emDashMatches = fullText.match(/—/g) || [];
  const emDashCount = emDashMatches.length;

  // 10. Colored left or top border cards (border-left/top width >= 3px with non-neutral color)
  let coloredBorderCardsCount = 0;
  for (const el of allElements) {
    const style = window.getComputedStyle(el);
    const topWidth = parseFloat(style.borderTopWidth) || 0;
    const leftWidth = parseFloat(style.borderLeftWidth) || 0;
    if (topWidth >= 3 && isNonNeutral(style.borderTopColor)) {
      coloredBorderCardsCount++;
    } else if (leftWidth >= 3 && isNonNeutral(style.borderLeftColor)) {
      coloredBorderCardsCount++;
    }
  }

  return {
    gradientCount,
    hasPurpleBlueGradient,
    hasGradientText,
    hoverTransformRulesCount,
    glassmorphismCount,
    blurredBlobsCount,
    highRadiusCount,
    highRadiusShare: Math.round(highRadiusShare * 10) / 10,
    emojiCount,
    buzzwordCount,
    hasBannedFont,
    emDashCount,
    coloredBorderCardsCount,
  };
}

/**
 * Normalizes raw signals to [0, 1] range.
 * @param {object} raw
 * @returns {object} Normalized signals
 */
export function normalizeGenericSignals(raw = {}) {
  // 1. Gradients: base count + extra for purple/blue hues or gradient text
  let gradNorm = 0;
  if (raw.gradientCount > 0) {
    gradNorm = raw.gradientCount >= 2 ? 0.7 : 0.4;
    if (raw.hasPurpleBlueGradient) gradNorm += 0.2;
    if (raw.hasGradientText) gradNorm += 0.2;
  }
  const gradientBackgrounds = Math.min(1, gradNorm);

  // 2. Hover transform rules: 1 -> 0.5, >=2 -> 1.0
  const hoverTransformRules =
    raw.hoverTransformRulesCount >= 2
      ? 1
      : raw.hoverTransformRulesCount === 1
        ? 0.5
        : 0;

  // 3. Glassmorphism: 1 -> 0.5, >=2 -> 1.0
  const glassmorphism =
    raw.glassmorphismCount >= 2
      ? 1
      : raw.glassmorphismCount === 1
        ? 0.5
        : 0;

  // 4. Blurred blobs: 1 -> 0.5, >=2 -> 1.0
  const blurredBlobs =
    raw.blurredBlobsCount >= 2
      ? 1
      : raw.blurredBlobsCount === 1
        ? 0.5
        : 0;

  // 5. Border radius share: >= 15% -> 1.0, >= 5% -> 0.5, < 5% -> 0
  const highBorderRadiusShare =
    raw.highRadiusShare >= 15
      ? 1
      : raw.highRadiusShare >= 5
        ? 0.5
        : 0;

  // 6. Emojis in headings/buttons: 1 -> 0.5, >=2 -> 1.0
  const emojisInHeadingsButtons =
    raw.emojiCount >= 2
      ? 1
      : raw.emojiCount === 1
        ? 0.5
        : 0;

  // 7. Buzzwords: >=3 -> 1.0, 1-2 -> 0.5, 0 -> 0
  const buzzwords =
    raw.buzzwordCount >= 3
      ? 1
      : raw.buzzwordCount >= 1
        ? 0.5
        : 0;

  // 8. Banned fonts (Inter / Space Grotesk)
  const bannedFonts = raw.hasBannedFont ? 1 : 0;

  // 9. Em dashes: >=2 -> 1.0, 1 -> 0.5, 0 -> 0
  const emDashes =
    raw.emDashCount >= 2
      ? 1
      : raw.emDashCount === 1
        ? 0.5
        : 0;

  // 10. Colored border cards: 1 -> 0.5, >=2 -> 1.0
  const coloredBorderCards =
    raw.coloredBorderCardsCount >= 2
      ? 1
      : raw.coloredBorderCardsCount === 1
        ? 0.5
        : 0;

  return {
    gradientBackgrounds,
    hoverTransformRules,
    glassmorphism,
    blurredBlobs,
    highBorderRadiusShare,
    emojisInHeadingsButtons,
    buzzwords,
    bannedFonts,
    emDashes,
    coloredBorderCards,
  };
}

/**
 * Generates informational findings for generic design signals.
 * @param {object} raw
 * @param {object} norm
 * @returns {Array<{ severity: string, title: string, recommendation: string }>}
 */
export function buildGenericFindings(raw, norm) {
  const findings = [];

  if (norm.gradientBackgrounds > 0) {
    findings.push({
      severity: 'minor',
      title: `Gradyan arka plan veya gradyan metin kullanımı (${raw.gradientCount} öğe)`,
      recommendation:
        'Tasarımda düz ve sade renk geçişlerini tercih edebilirsiniz.',
    });
  }

  if (norm.hoverTransformRules > 0) {
    findings.push({
      severity: 'minor',
      title: `Hover durumunda transform/scale animasyonu (${raw.hoverTransformRulesCount} kural)`,
      recommendation:
        'Mikro etkileşimlerde animasyonları sade ve amaca yönelik tutabilirsiniz.',
    });
  }

  if (norm.glassmorphism > 0) {
    findings.push({
      severity: 'minor',
      title: `Bulanık cam efekti (backdrop-filter) (${raw.glassmorphismCount} öğe)`,
      recommendation:
        'Okunabilirliği ve netliği artırmak için düz arka planlar kullanabilirsiniz.',
    });
  }

  if (norm.blurredBlobs > 0) {
    findings.push({
      severity: 'minor',
      title: `Bulanık dekoratif arka plan öğeleri (${raw.blurredBlobsCount} öğe)`,
      recommendation:
        'Görsel karmaşayı azaltmak için dekoratif arka plan nesnelerini sadeleştirebilirsiniz.',
    });
  }

  if (norm.highBorderRadiusShare > 0) {
    findings.push({
      severity: 'minor',
      title: `Yüksek köşe yuvarlaklığı (>=16px) (%${raw.highRadiusShare} öğe)`,
      recommendation:
        'Daha dengeli bir görsel ritim için köşe yuvarlaklıklarını tutarlı standart değerlerle sınırlayabilirsiniz.',
    });
  }

  if (norm.emojisInHeadingsButtons > 0) {
    findings.push({
      severity: 'minor',
      title: `Başlık veya butonlarda emoji kullanımı (${raw.emojiCount} adet)`,
      recommendation:
        'Arayüz metinlerinde profesyonel ve sade bir dil için emojileri sınırlandırabilirsiniz.',
    });
  }

  if (norm.buzzwords > 0) {
    findings.push({
      severity: 'minor',
      title: `Sık kullanılan pazarlama kalıpları ve ifadeler (${raw.buzzwordCount} kelime)`,
      recommendation:
        'Metinlerde doğrudan ürün faydasına ve somut bilgilere odaklanan net ifadeler kullanabilirsiniz.',
    });
  }

  if (norm.bannedFonts > 0) {
    findings.push({
      severity: 'minor',
      title: 'Yaygın şablon yazı tipi (Inter veya Space Grotesk) kullanımı',
      recommendation:
        'Marka kimliğini özgünleştirmek için kurumsal tipografi tercih edebilirsiniz.',
    });
  }

  if (norm.emDashes > 0) {
    findings.push({
      severity: 'minor',
      title: `Metinlerde uzun tire kullanımı (${raw.emDashCount} adet)`,
      recommendation:
        'Cümle yapısını daha doğal ve akıcı hale getirmek için noktalama işaretlerini gözden geçirebilirsiniz.',
    });
  }

  if (norm.coloredBorderCards > 0) {
    findings.push({
      severity: 'minor',
      title: `Renkli kenarlık vurgulu kartlar (${raw.coloredBorderCardsCount} öğe)`,
      recommendation:
        'Kart vurgularını renkli kalın kenarlıklar yerine hafif tonlarla belirtebilirsiniz.',
    });
  }

  return findings;
}

/**
 * Executes Generic / AI-template quality audit.
 * @param {object} context
 * @param {import('playwright').Page} context.page
 * @returns {Promise<{ id: string, score: number, measurements: Array<[string, any]>, findings: Array<object> }>}
 */
export async function runGeneric({ page }) {
  const rawSignals = await page.evaluate(extractGenericSignals, BUZZWORDS);
  const normalizedSignals = normalizeGenericSignals(rawSignals);
  const score = genericScore(normalizedSignals);
  const findings = buildGenericFindings(rawSignals, normalizedSignals);

  const measurements = [
    ['Gradyan arka planlar', rawSignals.gradientCount],
    [':hover dönüşüm kuralları', rawSignals.hoverTransformRulesCount],
    ['Bulanık cam efekti', rawSignals.glassmorphismCount],
    ['Bulanık dekoratif öğeler', rawSignals.blurredBlobsCount],
    ['Yüksek köşe yuvarlaklığı (>=16px)', `%${rawSignals.highRadiusShare}`],
    ['Başlık/butonda emoji', rawSignals.emojiCount],
    ['Pazarlama anahtar kelimeleri', rawSignals.buzzwordCount],
    ['Şablon yazı tipleri (Inter / Space Grotesk)', rawSignals.hasBannedFont ? 'Var' : 'Yok'],
    ['Uzun tire (em dash)', rawSignals.emDashCount],
    ['Renkli kenarlık kartları', rawSignals.coloredBorderCardsCount],
  ];

  return {
    id: 'generic',
    score,
    measurements,
    findings,
  };
}

export const genericModule = {
  id: 'generic',
  run: runGeneric,
};
