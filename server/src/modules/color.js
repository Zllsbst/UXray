import { colorScore } from '../scoring.js';

/**
 * Pure: WCAG contrast ratio of two [r, g, b] colors.
 */
export function contrastRatio(a, b) {
  const lum = (rgb) => {
    const [r, g, bl] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Pure: groups colors into hue families (30 degree buckets); greys and near-greys are neutral.
 * @param {Array<[number, number, number]>} colors
 * @returns {number} number of distinct non-neutral hue families
 */
export function countHueFamilies(colors) {
  const families = new Set();
  for (const [r, g, b] of colors) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max - min < 30) continue;
    const d = max - min;
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    families.add(Math.floor((((h * 60) + 360) % 360) / 30));
  }
  return families.size;
}

/** Runs in the browser. */
function readColorFacts() {
  /* global document, getComputedStyle */
  const parse = (value) => {
    const m = value?.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    return alpha < 0.5 ? null : [Number(m[1]), Number(m[2]), Number(m[3])];
  };
  const backgroundOf = (el) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      const bg = parse(getComputedStyle(node).backgroundColor);
      if (bg) return bg;
    }
    return [255, 255, 255];
  };

  const used = new Map();
  const add = (rgb) => {
    if (rgb) used.set(rgb.join(','), rgb);
  };
  const elements = Array.from(document.body.querySelectorAll('*')).slice(0, 4000);
  for (const el of elements) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (el.childNodes.length && el.textContent.trim()) add(parse(style.color));
    add(parse(style.backgroundColor));
    if (parseFloat(style.borderTopWidth) > 0) add(parse(style.borderTopColor));
  }

  const controls = Array.from(
    document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea, button'),
  )
    .slice(0, 300)
    .filter((el) => el.getBoundingClientRect().width > 0)
    .map((el) => {
      const style = getComputedStyle(el);
      return {
        border: parseFloat(style.borderTopWidth) > 0 ? parse(style.borderTopColor) : null,
        fill: parse(style.backgroundColor),
        surrounding: backgroundOf(el),
      };
    });

  let darkMode = /dark/.test(getComputedStyle(document.documentElement).colorScheme || '');
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule.media && /prefers-color-scheme:\s*dark/.test(rule.media.mediaText)) darkMode = true;
      }
    } catch {
      // Cross-origin stylesheet
    }
  }
  if (/dark/.test(document.querySelector('meta[name="color-scheme"]')?.content ?? '')) darkMode = true;

  return { colors: Array.from(used.values()), controls, darkMode };
}

/**
 * Pure: a control passes 1.4.11 when its border or its fill reaches 3:1 against what surrounds it.
 * Fully transparent text-style buttons are not counted.
 */
export function lowContrastControls(controls) {
  return controls.filter((c) => {
    // No border and no fill: a text-style button, identified by its text, so 1.4.11 has no boundary to check.
    if (!c.border && !c.fill) return false;
    const visible = [c.border, c.fill].filter(Boolean);
    return !visible.some((color) => contrastRatio(color, c.surrounding) >= 3);
  }).length;
}

export async function runColor({ page }) {
  const facts = await page.evaluate(readColorFacts);
  const metrics = {
    distinctColors: facts.colors.length,
    hueFamilies: countHueFamilies(facts.colors),
    lowContrastControls: lowContrastControls(facts.controls),
    darkMode: facts.darkMode,
  };

  const findings = [];
  if (metrics.lowContrastControls > 0) {
    findings.push({
      severity: 'serious',
      title: `Sınırı zor seçilen form öğesi veya düğme (${metrics.lowContrastControls})`,
      recommendation: 'Giriş alanı ve düğmelerin kenarlığı ya da dolgusu arka plana karşı en az 3:1 kontrastta olmalı (WCAG 1.4.11).',
    });
  }
  if (metrics.hueFamilies > 4) {
    findings.push({
      severity: metrics.hueFamilies > 6 ? 'moderate' : 'minor',
      title: `Renk paleti dağınık (${metrics.hueFamilies} farklı ton ailesi)`,
      recommendation: 'Bir ana renk, bir vurgu rengi ve nötr tonlardan oluşan sınırlı bir palet kullanın.',
    });
  }
  if (metrics.distinctColors > 24) {
    findings.push({
      severity: 'minor',
      title: `Çok sayıda farklı renk değeri (${metrics.distinctColors})`,
      recommendation: 'Renkleri CSS değişkenleriyle tek yerde tanımlayıp tekrar kullanın.',
    });
  }
  if (!metrics.darkMode) {
    findings.push({
      severity: 'minor',
      title: 'Koyu mod desteği yok',
      recommendation: 'prefers-color-scheme: dark için renkler tanımlayın veya color-scheme bildirin.',
    });
  }

  return {
    score: colorScore(metrics),
    measurements: [
      ['Farklı renk değeri', metrics.distinctColors],
      ['Ton ailesi (nötrler hariç)', metrics.hueFamilies],
      ['Düşük kontrastlı kontrol', metrics.lowContrastControls],
      ['Denetlenen kontrol', facts.controls.length],
      ['Koyu mod', metrics.darkMode ? 'Var' : 'Yok'],
    ],
    findings,
  };
}

export const colorModule = { id: 'color', run: runColor };
