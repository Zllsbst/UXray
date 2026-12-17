import { performanceScore } from '../scoring.js';

/** Runs in the browser: Web Vitals collected by the init script plus image facts. */
async function readPagePerformance() {
  /* global window, document */
  const vitals = window.__uxrayVitals ?? { lcp: null, cls: 0, longTasks: [] };
  // Tasks queued around the load event still block users: wait for a quiet 500 ms window (max 3 s)
  // in which no timer was delayed and no new long task arrived, so the observer has delivered them.
  const settleStart = performance.now();
  for (;;) {
    const seen = vitals.longTasks.length;
    const before = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 500));
    const quiet = performance.now() - before < 600 && vitals.longTasks.length === seen;
    if (quiet || performance.now() - settleStart > 3000) break;
  }
  // LCP entries are dispatched shortly after the load event; wait up to 1 s for the first one.
  const lcp =
    vitals.lcp ??
    (await new Promise((resolve) => {
      setTimeout(() => resolve(null), 1000);
      try {
        new PerformanceObserver((list) => resolve(list.getEntries().at(-1)?.startTime ?? null)).observe({
          type: 'largest-contentful-paint',
          buffered: true,
        });
      } catch {
        resolve(null);
      }
    }));
  const nav = performance.getEntriesByType('navigation')[0];
  const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
  // Long tasks after first paint until now; this module runs before any other module script.
  // A task that straddles FCP counts only with its part after FCP (as Lighthouse does).
  const tbt = vitals.longTasks.reduce((sum, t) => {
    const afterFcp = t.start + t.duration - Math.max(t.start, fcp);
    return sum + Math.max(0, afterFcp - 50);
  }, 0);

  const images = Array.from(document.images)
    .filter((img) => img.naturalWidth > 0 && img.currentSrc)
    .slice(0, 300)
    .map((img) => {
      const rect = img.getBoundingClientRect();
      return {
        url: img.currentSrc,
        naturalWidth: img.naturalWidth,
        renderedWidth: rect.width,
        belowFold: rect.top > window.innerHeight,
        lazy: img.loading === 'lazy',
      };
    });

  return {
    lcp,
    cls: vitals.cls,
    tbt,
    ttfb: nav ? nav.responseStart - nav.startTime : null,
    images,
  };
}

/**
 * Pure: counts image problems from page image facts and transfer sizes.
 * @param {Array<object>} images
 * @param {Map<string, number>} bytesByUrl
 */
export function analyzeImages(images, bytesByUrl) {
  let oversized = 0;
  let legacyHeavy = 0;
  let notLazy = 0;
  for (const img of images) {
    const bytes = bytesByUrl.get(img.url) ?? 0;
    const vector = /\.svg(\?|$)/i.test(img.url);
    if (!vector && img.renderedWidth > 0 && img.naturalWidth > img.renderedWidth * 2 && img.naturalWidth > 400) oversized++;
    if (/\.(jpe?g|png|gif)(\?|$)/i.test(img.url) && bytes > 100 * 1024) legacyHeavy++;
    if (img.belowFold && !img.lazy) notLazy++;
  }
  return { oversized, legacyHeavy, notLazy };
}

const MB = 1024 * 1024;
const fmtMs = (ms) => (ms === null ? '-' : `${(ms / 1000).toFixed(2)} sn`);
const fmtMb = (bytes) => `${(bytes / MB).toFixed(2)} MB`;

export async function runPerformance({ page, events }) {
  const facts = await page.evaluate(readPagePerformance);
  const transfers = (await Promise.all(events?.transfers ?? [])).filter(Boolean);
  const totalBytes = transfers.reduce((sum, t) => sum + t.bytes, 0);
  const bytesOf = (type) => transfers.filter((t) => t.type === type).reduce((s, t) => s + t.bytes, 0);
  const bytesByUrl = new Map(transfers.map((t) => [t.url, t.bytes]));
  const images = analyzeImages(facts.images, bytesByUrl);

  const metrics = {
    lcp: facts.lcp,
    cls: Math.round(facts.cls * 1000) / 1000,
    tbt: Math.round(facts.tbt),
    totalBytes,
    imageIssues: images.oversized + images.legacyHeavy + images.notLazy,
  };

  const findings = [];
  if (metrics.lcp !== null && metrics.lcp > 2500) {
    findings.push({
      severity: metrics.lcp > 4000 ? 'serious' : 'moderate',
      title: `En büyük içerik geç yükleniyor (LCP ${fmtMs(metrics.lcp)})`,
      recommendation: 'Ana görseli veya başlığı öncelikli yükleyin (preload, sıkıştırma, sunucu yanıt süresi). Hedef 2,5 sn altı.',
    });
  }
  if (metrics.cls > 0.1) {
    findings.push({
      severity: metrics.cls > 0.25 ? 'serious' : 'moderate',
      title: `Yükleme sırasında düzen kayıyor (CLS ${metrics.cls})`,
      recommendation: 'Görsel, reklam ve gömülü öğelere sabit genişlik ve yükseklik verin. Hedef 0,1 altı.',
    });
  }
  if (metrics.tbt > 200) {
    findings.push({
      severity: metrics.tbt > 600 ? 'serious' : 'moderate',
      title: `Ana iş parçacığı uzun süre meşgul (TBT ${metrics.tbt} ms)`,
      recommendation: 'Büyük JavaScript paketlerini bölün, kullanılmayan kodu kaldırın, üçüncü taraf betikleri erteleyin.',
    });
  }
  if (totalBytes > 2 * MB) {
    findings.push({
      severity: totalBytes > 5 * MB ? 'serious' : 'moderate',
      title: `Sayfa ağırlığı yüksek (${fmtMb(totalBytes)})`,
      recommendation: 'Görselleri sıkıştırın, kullanılmayan betik ve yazı tiplerini kaldırın. Hedef 2 MB altı.',
    });
  }
  if (images.oversized > 0) {
    findings.push({
      severity: 'minor',
      title: `Gösterildiğinden çok büyük görseller (${images.oversized})`,
      recommendation: 'Görselleri gösterildikleri boyuta yakın üretin veya srcset ile farklı boyutlar sunun.',
    });
  }
  if (images.legacyHeavy > 0) {
    findings.push({
      severity: 'minor',
      title: `100 KB üstü JPEG/PNG/GIF görseller (${images.legacyHeavy})`,
      recommendation: 'Bu görselleri WebP veya AVIF biçimine dönüştürün.',
    });
  }
  if (images.notLazy > 0) {
    findings.push({
      severity: 'minor',
      title: `İlk ekranın altında olup tembel yüklenmeyen görseller (${images.notLazy})`,
      recommendation: 'Ekranın altındaki görsellere loading="lazy" ekleyin.',
    });
  }

  return {
    score: performanceScore(metrics),
    measurements: [
      ['LCP (en büyük içerik)', fmtMs(metrics.lcp)],
      ['CLS (düzen kayması)', metrics.cls],
      ['TBT (engellenen süre)', `${metrics.tbt} ms`],
      ['Sunucu yanıtı (TTFB)', facts.ttfb === null ? '-' : `${Math.round(facts.ttfb)} ms`],
      ['Sayfa ağırlığı', fmtMb(totalBytes)],
      ['Görsel / betik ağırlığı', `${fmtMb(bytesOf('image'))} / ${fmtMb(bytesOf('script'))}`],
      ['İstek sayısı', transfers.length],
      ['Görsel sorunu', metrics.imageIssues],
    ],
    findings,
  };
}

export const performanceModule = { id: 'performance', run: runPerformance };
