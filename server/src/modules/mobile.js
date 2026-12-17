import { mobileScore } from '../scoring.js';

const MOBILE_VIEWPORT = { width: 375, height: 812 };

/**
 * Pure: reads the viewport meta content.
 * @param {string|null} content
 * @returns {{ hasViewport: boolean, deviceWidth: boolean, zoomBlocked: boolean }}
 */
export function parseViewportMeta(content) {
  if (content === null || content === undefined) {
    return { hasViewport: false, deviceWidth: false, zoomBlocked: false };
  }
  const props = Object.fromEntries(
    content
      .toLowerCase()
      .split(/[,;]/)
      .map((part) => part.split('=').map((s) => s.trim()))
      .filter(([key]) => key),
  );
  const maxScale = parseFloat(props['maximum-scale']);
  return {
    hasViewport: true,
    deviceWidth: props.width === 'device-width',
    zoomBlocked: ['no', '0'].includes(props['user-scalable']) || (!isNaN(maxScale) && maxScale < 2),
  };
}

/** Runs in the browser at the mobile viewport. */
function readMobileFacts() {
  /* global window, document */
  const doc = document.documentElement;
  const hasOverflow = doc.scrollWidth > doc.clientWidth;
  const selector =
    'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"]';
  const rects = Array.from(document.querySelectorAll(selector))
    .slice(0, 2000)
    .filter((el) => {
      const style = window.getComputedStyle(el);
      return style.visibility !== 'hidden' && style.display !== 'none';
    })
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);

  // WCAG 2.5.8: an undersized target passes if a 24px circle on its center does not touch another target.
  const center = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  let small = 0;
  let crowded = 0;
  let under44 = 0;
  rects.forEach((r, i) => {
    if (r.width < 44 || r.height < 44) under44++;
    if (r.width >= 24 && r.height >= 24) return;
    small++;
    const [cx, cy] = center(r);
    const touches = rects.some((o, j) => {
      if (i === j) return false;
      const nx = Math.max(o.left, Math.min(cx, o.right));
      const ny = Math.max(o.top, Math.min(cy, o.bottom));
      return Math.hypot(cx - nx, cy - ny) < 12;
    });
    if (touches) crowded++;
  });

  return {
    viewportContent: document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? null,
    hasOverflow,
    targets: rects.length,
    small,
    crowded,
    under44,
  };
}

export async function runMobile({ page }) {
  const original = page.viewportSize();
  let facts;
  try {
    await page.setViewportSize(MOBILE_VIEWPORT);
    facts = await page.evaluate(readMobileFacts);
  } finally {
    await page.setViewportSize(original ?? { width: 1280, height: 720 });
  }

  const viewport = parseViewportMeta(facts.viewportContent);
  const metrics = { ...viewport, hasOverflow: facts.hasOverflow, crowdedTargets: facts.crowded, smallTargets: facts.small };

  const findings = [];
  if (!viewport.hasViewport || !viewport.deviceWidth) {
    findings.push({
      severity: 'serious',
      title: viewport.hasViewport ? 'Viewport etiketi cihaz genişliğini kullanmıyor' : 'Viewport etiketi yok',
      recommendation: '<meta name="viewport" content="width=device-width, initial-scale=1"> ekleyin; yoksa mobilde sayfa küçültülmüş masaüstü olarak açılır.',
    });
  }
  if (viewport.zoomBlocked) {
    findings.push({
      severity: 'serious',
      title: 'Yakınlaştırma engellenmiş',
      recommendation: 'Viewport etiketinden user-scalable=no ve maximum-scale değerini kaldırın (WCAG 1.4.4).',
    });
  }
  if (facts.hasOverflow) {
    findings.push({
      severity: 'serious',
      title: '375 px genişlikte yatay taşma var',
      recommendation: 'Taşan öğeleri max-width: 100% ve esnek düzenlerle sınırlayın.',
    });
  }
  if (facts.crowded > 0) {
    findings.push({
      severity: facts.crowded > 3 ? 'moderate' : 'minor',
      title: `24 px altında ve birbirine çok yakın dokunma hedefi (${facts.crowded})`,
      recommendation: 'Hedefleri en az 24x24 px yapın veya aralarında yeterli boşluk bırakın (WCAG 2.5.8).',
    });
  } else if (facts.small > 0) {
    findings.push({
      severity: 'minor',
      title: `24 px altındaki dokunma hedefleri (${facts.small})`,
      recommendation: 'Boşlukları yeterli olsa da hedefleri 44x44 px civarına büyütmek dokunmayı kolaylaştırır.',
    });
  }

  return {
    score: mobileScore(metrics),
    measurements: [
      ['Viewport etiketi', viewport.hasViewport ? (viewport.deviceWidth ? 'Uygun' : 'Hatalı') : 'Yok'],
      ['Yakınlaştırma', viewport.zoomBlocked ? 'Engelli' : 'Açık'],
      ['Mobilde yatay taşma', facts.hasOverflow ? 'Var' : 'Yok'],
      ['Dokunma hedefi', facts.targets],
      ['24 px altı hedef', facts.small],
      ['Sıkışık küçük hedef', facts.crowded],
      ['44 px altı hedef', facts.under44],
    ],
    findings,
  };
}

export const mobileModule = { id: 'mobile', run: runMobile };
