import { typographyScore } from '../scoring.js';

/**
 * Extracts typography and layout metrics directly from the DOM using getComputedStyle.
 * Must run inside browser page.evaluate context.
 */
function extractDOMMetrics() {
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

  const bodyStyle = window.getComputedStyle(document.body);
  const bodyFontSize = parseFloat(bodyStyle.fontSize) || 16;

  // Cap keeps very large pages inside the job budget; innerText forces layout per element.
  const allElements = Array.from(document.body.querySelectorAll('*')).slice(0, 4000);
  const fontFamiliesSet = new Set();

  if (bodyStyle.fontFamily) {
    const firstFamily = bodyStyle.fontFamily
      .split(',')[0]
      .replace(/['"]/g, '')
      .trim();
    if (firstFamily) fontFamiliesSet.add(firstFamily);
  }

  let totalTextChars = 0;
  let textCharsUnder12 = 0;
  let minFontSize = bodyFontSize;

  for (const el of allElements) {
    if (!isVisible(el)) continue;

    const text = el.innerText || el.textContent || '';
    const trimmed = text.trim();
    if (trimmed.length > 0) {
      const style = window.getComputedStyle(el);
      const fs = parseFloat(style.fontSize);
      if (!isNaN(fs) && fs > 0) {
        if (style.fontFamily) {
          const family = style.fontFamily
            .split(',')[0]
            .replace(/['"]/g, '')
            .trim();
          if (family) fontFamiliesSet.add(family);
        }

        const hasTextChild = Array.from(el.children).some(
          (c) => isVisible(c) && (c.innerText || c.textContent || '').trim().length > 0,
        );
        if (!hasTextChild) {
          const charLen = trimmed.length;
          totalTextChars += charLen;
          if (fs < 12) {
            textCharsUnder12 += charLen;
          }
          if (fs < minFontSize) {
            minFontSize = fs;
          }
        }
      }
    }
  }

  const shareUnder12 =
    totalTextChars > 0 ? (textCharsUnder12 / totalTextChars) * 100 : 0;

  // Paragraphs line-height & line-length
  const paragraphs = Array.from(document.querySelectorAll('p')).filter(
    (p) => isVisible(p) && (p.innerText || p.textContent || '').trim().length > 0,
  );
  const lineHeights = [];
  const lineLengths = [];

  for (const p of paragraphs) {
    const style = window.getComputedStyle(p);
    const fs = parseFloat(style.fontSize) || 16;
    let lh = parseFloat(style.lineHeight);
    if (isNaN(lh)) {
      lh = fs * 1.2;
    }
    const ratio = lh / fs;
    lineHeights.push(ratio);

    const rect = p.getBoundingClientRect();
    const width = rect.width;
    const estCharsPerLine = width / (fs * 0.5);
    // A paragraph shorter than one line does not wrap, so its box width says nothing about line length.
    const textLength = (p.innerText || p.textContent || '').trim().length;
    if (width > 0 && textLength > estCharsPerLine) {
      lineLengths.push(estCharsPerLine);
    }
  }

  const median = (arr) => {
    if (!arr.length) return null;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  const avgLineHeightRatio =
    lineHeights.length > 0
      ? lineHeights.reduce((a, b) => a + b, 0) / lineHeights.length
      : null;

  const medianLineLength =
    lineLengths.length > 0 ? Math.round(median(lineLengths)) : null;

  // Headings
  const headings = Array.from(
    document.querySelectorAll('h1, h2, h3, h4, h5, h6'),
  ).filter((h) => isVisible(h));
  const headingLevels = headings.map((h) =>
    parseInt(h.tagName.substring(1), 10),
  );
  const h1Count = headingLevels.filter((lvl) => lvl === 1).length;

  let skippedHeadingLevels = false;
  let previousLevel = 0;
  for (const lvl of headingLevels) {
    if (previousLevel > 0 && lvl > previousLevel + 1) {
      skippedHeadingLevels = true;
      break;
    }
    previousLevel = lvl;
  }

  return {
    bodyFontSize: Math.round(bodyFontSize * 10) / 10,
    minFontSize: Math.round(minFontSize * 10) / 10,
    shareUnder12: Math.round(shareUnder12 * 10) / 10,
    lineHeightRatio:
      avgLineHeightRatio !== null
        ? Math.round(avgLineHeightRatio * 100) / 100
        : null,
    medianLineLength,
    h1Count,
    skippedHeadingLevels,
    headingLevels,
    fontFamiliesCount: fontFamiliesSet.size,
  };
}

/**
 * Generates Turkish findings array with concrete metrics and one-line recommendations.
 * @param {object} metrics
 * @returns {Array<{ severity: string, title: string, recommendation: string }>}
 */
export function buildTypographyFindings(metrics) {
  const findings = [];

  // Heading issues (serious)
  if (metrics.h1Count === 0) {
    findings.push({
      severity: 'serious',
      title: 'Sayfada hiç <h1> başlığı bulunamadı',
      recommendation:
        'Sayfa hiyerarşisinin başında tek bir <h1> ana başlığı tanımlayın.',
    });
  } else if (metrics.h1Count > 1) {
    findings.push({
      severity: 'serious',
      title: `Sayfada ${metrics.h1Count} adet <h1> başlığı tespit edildi`,
      recommendation:
        'Sayfa başına yalnızca bir adet ana <h1> başlığı kullanarak içerik hiyerarşisini düzenleyin.',
    });
  }

  if (metrics.skippedHeadingLevels) {
    findings.push({
      severity: 'serious',
      title: 'Başlık sıralamasında seviye atlaması tespit edildi',
      recommendation:
        'Başlık seviyelerini sırayla (h1, h2, h3...) kullanarak hiyerarşiyi düzeltin.',
    });
  }

  // Body font size (moderate)
  if (metrics.bodyFontSize < 14) {
    findings.push({
      severity: 'moderate',
      title: `Gövde metin boyutu çok küçük (${metrics.bodyFontSize}px)`,
      recommendation:
        'Gövde metin boyutunu (font-size) en az 16px olacak şekilde güncelleyin.',
    });
  } else if (metrics.bodyFontSize < 16) {
    findings.push({
      severity: 'moderate',
      title: `Gövde metin boyutu idealin altında (${metrics.bodyFontSize}px)`,
      recommendation:
        'Okunabilirliği artırmak için gövde metin boyutunu 16px veya üzerine çıkarın.',
    });
  }

  // Small text share (moderate)
  if (metrics.shareUnder12 > 5) {
    findings.push({
      severity: 'moderate',
      title: `Metinlerin %${metrics.shareUnder12} kadarı 12px altında (${metrics.minFontSize}px)`,
      recommendation:
        '12px altındaki küçük metinlerin boyutunu en az 12px (tercihen 14px) yapın.',
    });
  }

  // Line height ratio (moderate)
  if (metrics.lineHeightRatio !== null) {
    if (metrics.lineHeightRatio < 1.4) {
      findings.push({
        severity: 'moderate',
        title: `Paragraf satır yüksekliği yetersiz (${metrics.lineHeightRatio.toFixed(2)})`,
        recommendation:
          'Paragraf satır yüksekliğini (line-height) 1.5 ile 1.7 arasına ayarlayın.',
      });
    } else if (metrics.lineHeightRatio > 1.8) {
      findings.push({
        severity: 'moderate',
        title: `Paragraf satır yüksekliği çok geniş (${metrics.lineHeightRatio.toFixed(2)})`,
        recommendation:
          'Satır takibini kolaylaştırmak için satır yüksekliğini 1.4 - 1.8 aralığında tutun.',
      });
    }
  }

  // Line length (moderate)
  if (metrics.medianLineLength !== null) {
    if (metrics.medianLineLength < 45) {
      findings.push({
        severity: 'moderate',
        title: `Paragraf satır uzunluğu çok kısa (~${metrics.medianLineLength} karakter)`,
        recommendation:
          'Satır uzunluğunu 45 - 90 karakter aralığında tutacak şekilde genişliği artırın.',
      });
    } else if (metrics.medianLineLength > 90) {
      findings.push({
        severity: 'moderate',
        title: `Paragraf satır uzunluğu çok uzun (~${metrics.medianLineLength} karakter)`,
        recommendation:
          'Okuma kolaylığı için paragraf genişliğini max-width ile 45 - 90 karakter aralığına sınırlayın.',
      });
    }
  }

  // Font families count (minor to moderate by count)
  if (metrics.fontFamiliesCount > 3) {
    findings.push({
      severity: metrics.fontFamiliesCount > 4 ? 'moderate' : 'minor',
      title: `Sayfada ${metrics.fontFamiliesCount} farklı yazı tipi ailesi kullanılıyor`,
      recommendation:
        'Görsel tutarlılık ve performans için yazı tipi ailesi sayısını en fazla 3 ile sınırlandırın.',
    });
  }

  return findings;
}

/**
 * Executes Typography and UX quality audit.
 * @param {object} context
 * @param {import('playwright').Page} context.page
 * @returns {Promise<{ id: string, score: number, measurements: Array<[string, any]>, findings: Array<object> }>}
 */
export async function runTypography({ page }) {
  const metrics = await page.evaluate(extractDOMMetrics);

  const score = typographyScore(metrics);
  const findings = buildTypographyFindings(metrics);

  const measurements = [
    ['Gövde yazı boyutu', `${metrics.bodyFontSize}px`],
    ['En küçük yazı boyutu', `${metrics.minFontSize}px`],
    ['Satır yüksekliği', metrics.lineHeightRatio ?? '-'],
    ['Satır uzunluğu (karakter)', metrics.medianLineLength ?? '-'],
    [
      'Başlık sırası',
      metrics.h1Count === 1 && !metrics.skippedHeadingLevels
        ? 'Uygun'
        : 'Hatalı',
    ],
    ['Yazı tipi sayısı', metrics.fontFamiliesCount],
  ];

  return {
    id: 'typography',
    score,
    measurements,
    findings,
  };
}

export const typographyModule = {
  id: 'typography',
  run: runTypography,
};
