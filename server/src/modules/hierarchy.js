import { hierarchyScore } from '../scoring.js';

/**
 * Pure: how consistent the spacing values are.
 * @param {number[]} values non-zero px values of margin, padding and gap
 * @returns {{ onGridShare: number, distinct: number }}
 */
export function spacingConsistency(values) {
  if (values.length === 0) return { onGridShare: 100, distinct: 0 };
  const onGrid = values.filter((v) => Math.abs(v / 4 - Math.round(v / 4)) < 0.13).length;
  return {
    onGridShare: Math.round((onGrid / values.length) * 100),
    distinct: new Set(values.map((v) => Math.round(v))).size,
  };
}

/** Runs in the browser at the current (desktop) viewport. */
function readHierarchyFacts() {
  /* global window, document, getComputedStyle */
  const fold = window.innerHeight;
  const visible = (el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
  };
  const parse = (value) => value?.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);

  const spacing = [];
  for (const el of Array.from(document.body.querySelectorAll('*')).slice(0, 3000)) {
    if (!visible(el)) continue;
    const style = getComputedStyle(el);
    for (const prop of ['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'rowGap', 'columnGap']) {
      const v = parseFloat(style[prop]);
      if (v > 0 && v < 400) spacing.push(v);
    }
  }

  // A filled button-like control: opaque background that differs from the page background.
  const pageBg = getComputedStyle(document.body).backgroundColor;
  const ctas = Array.from(document.querySelectorAll('button, a[href], input[type="submit"], [role="button"]'))
    .slice(0, 1000)
    .filter(visible)
    .filter((el) => {
      const m = parse(getComputedStyle(el).backgroundColor);
      const opaque = m && (m[4] === undefined || Number(m[4]) > 0.5);
      return opaque && getComputedStyle(el).backgroundColor !== pageBg;
    })
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.top < fold && r.height >= 24);

  const h1 = Array.from(document.querySelectorAll('h1')).find(visible);
  let foldText = 0;
  const walker = document.createTreeWalker(document.body, 4);
  for (let node = walker.nextNode(); node && foldText < 2000; node = walker.nextNode()) {
    const text = node.textContent.trim();
    if (!text || !node.parentElement || !visible(node.parentElement)) continue;
    if (node.parentElement.getBoundingClientRect().top < fold) foldText += text.length;
  }

  return {
    spacing,
    ctasAboveFold: ctas.length,
    h1AboveFold: Boolean(h1 && h1.getBoundingClientRect().top < fold),
    foldText,
  };
}

export async function runHierarchy({ page }) {
  const facts = await page.evaluate(readHierarchyFacts);
  const spacing = spacingConsistency(facts.spacing);
  const metrics = { ...spacing, ctasAboveFold: facts.ctasAboveFold, h1AboveFold: facts.h1AboveFold, foldText: facts.foldText };

  const findings = [];
  if (facts.ctasAboveFold === 0) {
    findings.push({
      severity: 'moderate',
      title: 'İlk ekranda belirgin bir ana eylem düğmesi yok',
      recommendation: 'Sayfanın asıl eylemini (kayıt, satın alma, iletişim) ilk ekranda dolgulu, öne çıkan bir düğme olarak gösterin.',
    });
  } else if (facts.ctasAboveFold > 4) {
    findings.push({
      severity: 'minor',
      title: `İlk ekranda birbiriyle yarışan çok sayıda vurgulu düğme (${facts.ctasAboveFold})`,
      recommendation: 'Tek bir ana eylemi vurgulayın, diğerlerini ikincil (kenarlıklı veya metin) düğme yapın.',
    });
  }
  if (!facts.h1AboveFold || facts.foldText < 80) {
    findings.push({
      severity: 'moderate',
      title: facts.h1AboveFold ? `İlk ekranda çok az metin var (${facts.foldText} karakter)` : 'Ana başlık ilk ekranda görünmüyor',
      recommendation: 'Kullanıcı kaydırmadan sayfanın ne olduğunu anlamalı: başlık ve kısa bir açıklama ilk ekranda olsun.',
    });
  }
  if (spacing.onGridShare < 80 || spacing.distinct > 16) {
    findings.push({
      severity: 'minor',
      title: `Boşluk değerleri tutarsız (%${spacing.onGridShare} 4 px ızgarada, ${spacing.distinct} farklı değer)`,
      recommendation: 'Boşlukları 4 veya 8 px katlarından oluşan küçük bir ölçekten seçin (ör. 8, 16, 24, 32, 48).',
    });
  }

  return {
    score: hierarchyScore(metrics),
    measurements: [
      ['4 px ızgaradaki boşluk', `%${spacing.onGridShare}`],
      ['Farklı boşluk değeri', spacing.distinct],
      ['İlk ekrandaki vurgulu düğme', facts.ctasAboveFold],
      ['Ana başlık ilk ekranda', facts.h1AboveFold ? 'Evet' : 'Hayır'],
      ['İlk ekrandaki metin', `${facts.foldText} karakter`],
    ],
    findings,
  };
}

export const hierarchyModule = { id: 'hierarchy', run: runHierarchy };
