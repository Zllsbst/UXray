/**
 * Every threshold and penalty used for scoring lives in RULES. The score functions below read their
 * numbers from here, and GET /api/criteria serves the same object to the "Puanlama ölçütleri" page,
 * so the explanation and the code cannot drift apart. Labels are Turkish because they are shown as is.
 */
const MB = 1024 * 1024;

const T = {
  bodyGood: 16,
  bodyBad: 14,
  smallText: 12,
  smallShare: 5,
  lineHeightMin: 1.4,
  lineHeightMax: 1.8,
  lineLengthMin: 45,
  lineLengthMax: 90,
  maxFonts: 3,
  lcpGood: 2500,
  lcpPoor: 4000,
  clsGood: 0.1,
  clsPoor: 0.25,
  tbtGood: 200,
  tbtPoor: 600,
  weightGood: 2 * MB,
  weightPoor: 5 * MB,
  hueFamiliesWarn: 4,
  hueFamiliesBad: 6,
  maxColors: 24,
  maxCtas: 4,
  minFoldText: 80,
  minOnGridShare: 80,
  maxSpacingValues: 16,
};

export const RULES = {
  accessibility: [
    { key: 'critical', label: 'Kritik axe ihlali (kural başına)', each: 10 },
    { key: 'serious', label: 'Ciddi axe ihlali (kural başına)', each: 5 },
    { key: 'moderate', label: 'Orta axe ihlali (kural başına)', each: 2 },
    { key: 'minor', label: 'Küçük axe ihlali (kural başına)', each: 1 },
  ],
  performance: [
    { key: 'lcpMid', label: `LCP ${T.lcpGood / 1000} sn üstü`, penalty: 15 },
    { key: 'lcpHigh', label: `LCP ${T.lcpPoor / 1000} sn üstü`, penalty: 30 },
    { key: 'clsMid', label: `CLS ${T.clsGood} üstü`, penalty: 10 },
    { key: 'clsHigh', label: `CLS ${T.clsPoor} üstü`, penalty: 20 },
    { key: 'tbtMid', label: `TBT ${T.tbtGood} ms üstü`, penalty: 10 },
    { key: 'tbtHigh', label: `TBT ${T.tbtPoor} ms üstü`, penalty: 20 },
    { key: 'weightMid', label: `Sayfa ağırlığı ${T.weightGood / MB} MB üstü`, penalty: 10 },
    { key: 'weightHigh', label: `Sayfa ağırlığı ${T.weightPoor / MB} MB üstü`, penalty: 20 },
    { key: 'imageIssues', label: 'Görsel sorunu (büyük boyut, ağır JPEG/PNG, tembel yüklenmeyen)', each: 3, cap: 15 },
  ],
  navigation: [
    { key: 'clicks2', label: '1-2 tıklama', score: 100, maxClicks: 2 },
    { key: 'clicks3', label: '3 tıklama', score: 80, maxClicks: 3 },
    { key: 'clicks4', label: '4 tıklama', score: 60, maxClicks: 4 },
    { key: 'clicks5', label: '5 ve üzeri tıklama', score: 40 },
    { key: 'notFound', label: 'Hedef 3 derinlik ve 30 sayfa içinde bulunamadı', score: 30 },
  ],
  typography: [
    { key: 'bodyFontSizeBad', label: `Gövde yazısı ${T.bodyBad} px altı`, penalty: 15 },
    { key: 'bodyFontSizeWarn', label: `Gövde yazısı ${T.bodyBad}-${T.bodyGood - 1} px`, penalty: 5 },
    { key: 'smallTextShare', label: `Metnin %${T.smallShare} fazlası ${T.smallText} px altı`, penalty: 10 },
    { key: 'lineHeightRatio', label: `Paragraf satır yüksekliği ${T.lineHeightMin}-${T.lineHeightMax} dışında`, penalty: 10 },
    { key: 'lineLength', label: `Satır uzunluğu ${T.lineLengthMin}-${T.lineLengthMax} karakter dışında`, penalty: 8 },
    { key: 'headingOrder', label: 'Tek h1 yok veya başlık seviyesi atlanmış', penalty: 15 },
    { key: 'fontFamilies', label: `${T.maxFonts} üstündeki her yazı tipi ailesi`, each: 5, cap: 15 },
  ],
  mobile: [
    { key: 'viewport', label: 'Viewport etiketi yok veya width=device-width değil', penalty: 30 },
    { key: 'zoomBlocked', label: 'Yakınlaştırma engellenmiş (user-scalable=no, maximum-scale < 2)', penalty: 25 },
    { key: 'overflow', label: '375 px genişlikte yatay taşma', penalty: 25 },
    { key: 'crowdedTargets', label: '24 px altı ve komşusuna çok yakın dokunma hedefi', each: 4, cap: 20 },
    { key: 'smallTargets', label: '24 px altı ama yeterli boşluklu dokunma hedefi', each: 1, cap: 5 },
  ],
  color: [
    { key: 'lowContrastControls', label: 'Kenarlığı ve dolgusu 3:1 kontrastın altında kalan kontrol', each: 6, cap: 30 },
    { key: 'hueFamiliesWarn', label: `${T.hueFamiliesWarn} üstü ton ailesi`, penalty: 8 },
    { key: 'hueFamiliesBad', label: `${T.hueFamiliesBad} üstü ton ailesi`, penalty: 15 },
    { key: 'distinctColors', label: `${T.maxColors} üstü farklı renk değeri`, penalty: 5 },
    { key: 'darkMode', label: 'Koyu mod desteği yok', penalty: 5 },
  ],
  forms: [
    { key: 'unlabeled', label: 'Etiketsiz alan (yalnızca placeholder dahil)', each: 10, cap: 40 },
    { key: 'noErrorFeedback', label: 'Hata mesajı bağlanmamış zorunlu alan', each: 5, cap: 20 },
    { key: 'missingAutocomplete', label: 'autocomplete eksik kişisel bilgi alanı', each: 4, cap: 20 },
    { key: 'wrongType', label: 'Yanlış giriş türü (ör. e-posta için text)', each: 3, cap: 12 },
  ],
  hierarchy: [
    { key: 'noCta', label: 'İlk ekranda vurgulu ana eylem düğmesi yok', penalty: 20 },
    { key: 'tooManyCtas', label: `İlk ekranda ${T.maxCtas} üstü vurgulu düğme`, penalty: 8 },
    { key: 'h1BelowFold', label: 'Ana başlık ilk ekranda değil', penalty: 15 },
    { key: 'littleFoldText', label: `İlk ekranda ${T.minFoldText} karakterden az metin`, penalty: 10 },
    { key: 'offGrid', label: `Boşlukların %${T.minOnGridShare} altı 4 px ızgarada`, penalty: 10 },
    { key: 'spacingValues', label: `${T.maxSpacingValues} üstü farklı boşluk değeri`, penalty: 8 },
  ],
  errors: [
    { key: 'brokenLinks', label: 'Bozuk bağlantı', each: 8, cap: 40 },
    { key: 'status5xx', label: '5xx sunucu yanıtı', each: 8, cap: 32 },
    { key: 'status4xx', label: '4xx yanıt', each: 3, cap: 24 },
    { key: 'consoleErrors', label: 'Konsol hatası', each: 3, cap: 24 },
    { key: 'failedRequests', label: 'Başarısız istek', each: 3, cap: 24 },
  ],
};

const rule = (module, key) => RULES[module].find((r) => r.key === key);
const capped = (module, key, count) => {
  const { each, cap = Infinity } = rule(module, key);
  return Math.min(cap, Math.max(0, Number(count) || 0) * each);
};
const flat = (module, key, condition) => (condition ? rule(module, key).penalty : 0);
const fromPenalty = (penalty) => Math.max(0, 100 - penalty);

/**
 * Accessibility: penalty per violated axe rule by impact; unknown impact counts as minor.
 * @param {Array<{ impact?: string }>} [violations]
 */
export function a11yScore(violations = []) {
  if (!Array.isArray(violations)) return 100;
  return fromPenalty(
    violations.reduce((sum, v) => sum + (rule('accessibility', v?.impact) ?? rule('accessibility', 'minor')).each, 0),
  );
}

/**
 * Errors: per-type penalties, each capped so one noisy type cannot zero the score.
 * @param {{ brokenLinks?: number, status5xx?: number, status4xx?: number, consoleErrors?: number, failedRequests?: number }} [counts]
 */
export function errorsScore(counts = {}) {
  return fromPenalty(RULES.errors.reduce((sum, r) => sum + capped('errors', r.key, counts?.[r.key]), 0));
}

/**
 * Typography: body size, small text share, line height, line length, heading order, font families.
 * Missing metrics count as fine.
 * @param {object} [m]
 */
export function typographyScore(m = {}) {
  if (!m || typeof m !== 'object') return 100;
  const num = (v) => (typeof v === 'number' ? v : null);
  const body = num(m.bodyFontSize) ?? T.bodyGood;
  const lh = num(m.lineHeightRatio);
  const ll = num(m.medianLineLength);
  return fromPenalty(
    flat('typography', 'bodyFontSizeBad', body < T.bodyBad) +
      flat('typography', 'bodyFontSizeWarn', body >= T.bodyBad && body < T.bodyGood) +
      flat('typography', 'smallTextShare', (num(m.shareUnder12) ?? 0) > T.smallShare) +
      flat('typography', 'lineHeightRatio', lh !== null && (lh < T.lineHeightMin || lh > T.lineHeightMax)) +
      flat('typography', 'lineLength', ll !== null && (ll < T.lineLengthMin || ll > T.lineLengthMax)) +
      flat('typography', 'headingOrder', (num(m.h1Count) ?? 1) !== 1 || Boolean(m.skippedHeadingLevels)) +
      capped('typography', 'fontFamilies', (num(m.fontFamiliesCount) ?? 1) - T.maxFonts),
  );
}

/**
 * Navigation score from the click count of the shortest path.
 * @param {number} clicks
 */
export function scoreFromClicks(clicks) {
  return RULES.navigation.find((r) => r.maxClicks === undefined || clicks <= r.maxClicks).score;
}

export const NAVIGATION_NOT_FOUND_SCORE = rule('navigation', 'notFound').score;

/**
 * Performance: LCP, CLS, TBT and page weight in good/poor bands, plus capped image issues.
 * @param {{ lcp: number|null, cls: number, tbt: number, totalBytes: number, imageIssues: number }} m
 */
export function performanceScore(m) {
  const band = (value, good, poor, mid, high) =>
    value > poor ? rule('performance', high).penalty : value > good ? rule('performance', mid).penalty : 0;
  return fromPenalty(
    (m.lcp === null ? 0 : band(m.lcp, T.lcpGood, T.lcpPoor, 'lcpMid', 'lcpHigh')) +
      band(m.cls, T.clsGood, T.clsPoor, 'clsMid', 'clsHigh') +
      band(m.tbt, T.tbtGood, T.tbtPoor, 'tbtMid', 'tbtHigh') +
      band(m.totalBytes, T.weightGood, T.weightPoor, 'weightMid', 'weightHigh') +
      capped('performance', 'imageIssues', m.imageIssues),
  );
}

/**
 * Mobile: viewport meta, zoom, overflow at 375 px, undersized targets (crowded ones cost more).
 * @param {{ hasViewport: boolean, deviceWidth: boolean, zoomBlocked: boolean, hasOverflow: boolean, crowdedTargets: number, smallTargets: number }} m
 */
export function mobileScore(m) {
  return fromPenalty(
    flat('mobile', 'viewport', !(m.hasViewport && m.deviceWidth)) +
      flat('mobile', 'zoomBlocked', m.zoomBlocked) +
      flat('mobile', 'overflow', m.hasOverflow) +
      capped('mobile', 'crowdedTargets', m.crowdedTargets) +
      capped('mobile', 'smallTargets', m.smallTargets - m.crowdedTargets),
  );
}

/**
 * Color: non-text contrast of controls, hue families, distinct colors, dark mode.
 * @param {{ lowContrastControls: number, hueFamilies: number, distinctColors: number, darkMode: boolean }} m
 */
export function colorScore(m) {
  return fromPenalty(
    capped('color', 'lowContrastControls', m.lowContrastControls) +
      flat('color', 'hueFamiliesBad', m.hueFamilies > T.hueFamiliesBad) +
      flat('color', 'hueFamiliesWarn', m.hueFamilies > T.hueFamiliesWarn && m.hueFamilies <= T.hueFamiliesBad) +
      flat('color', 'distinctColors', m.distinctColors > T.maxColors) +
      flat('color', 'darkMode', !m.darkMode),
  );
}

/**
 * Forms: labels, error feedback, autocomplete, input types.
 * @param {{ unlabeled: number, noErrorFeedback: number, missingAutocomplete: number, wrongType: number }} m
 */
export function formsScore(m) {
  return fromPenalty(RULES.forms.reduce((sum, r) => sum + capped('forms', r.key, m[r.key]), 0));
}

/**
 * Visual hierarchy: primary action above the fold, heading and text above the fold, spacing scale.
 * @param {{ ctasAboveFold: number, h1AboveFold: boolean, foldText: number, onGridShare: number, distinct: number }} m
 */
export function hierarchyScore(m) {
  return fromPenalty(
    flat('hierarchy', 'noCta', m.ctasAboveFold === 0) +
      flat('hierarchy', 'tooManyCtas', m.ctasAboveFold > T.maxCtas) +
      flat('hierarchy', 'h1BelowFold', !m.h1AboveFold) +
      flat('hierarchy', 'littleFoldText', m.foldText < T.minFoldText) +
      flat('hierarchy', 'offGrid', m.onGridShare < T.minOnGridShare) +
      flat('hierarchy', 'spacingValues', m.distinct > T.maxSpacingValues),
  );
}

export const GENERIC_WEIGHTS = {
  gradientBackgrounds: 0.15,
  hoverTransformRules: 0.1,
  glassmorphism: 0.1,
  blurredBlobs: 0.1,
  highBorderRadiusShare: 0.1,
  emojisInHeadingsButtons: 0.1,
  buzzwords: 0.1,
  bannedFonts: 0.1,
  emDashes: 0.05,
  coloredBorderCards: 0.1,
};

const GENERIC_LABELS = {
  gradientBackgrounds: 'Gradyan arka plan ve gradyan metin',
  hoverTransformRules: ':hover ile büyütme veya kaydırma',
  glassmorphism: 'Bulanık cam efekti (backdrop-filter)',
  blurredBlobs: 'Bulanık dekoratif arka plan öğeleri',
  highBorderRadiusShare: '16 px ve üzeri köşe yuvarlaklığı oranı',
  emojisInHeadingsButtons: 'Başlık ve düğmelerde emoji',
  buzzwords: 'Pazarlama kalıp kelimeleri',
  bannedFonts: 'Inter veya Space Grotesk yazı tipi',
  emDashes: 'Uzun tire kullanımı',
  coloredBorderCards: 'Renkli kalın kenarlıklı kartlar',
};

/**
 * Calculates generic design score (0-100) based on weighted sum of normalized signals (0-1).
 * Higher score = more template-like.
 * @param {object} [signals={}]
 * @returns {number} Score from 0 to 100
 */
export function genericScore(signals = {}) {
  if (!signals || typeof signals !== 'object') {
    return 0;
  }

  let weightedSum = 0;
  for (const [key, weight] of Object.entries(GENERIC_WEIGHTS)) {
    const rawVal = Number(signals[key]);
    const val = Number.isFinite(rawVal) ? Math.max(0, Math.min(1, rawVal)) : 0;
    weightedSum += val * weight;
  }

  return Math.min(100, Math.max(0, Math.round(100 * weightedSum)));
}

function foldTurkishChars(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .toLocaleLowerCase('tr')
    .replace(/i̇/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

/**
 * Matches a keyword against URL path, link text, or page title with Turkish locale support.
 * @param {string} keyword
 * @param {object} candidate
 * @param {string} [candidate.url]
 * @param {string} [candidate.text]
 * @param {string} [candidate.title]
 * @returns {boolean}
 */
export function matchTarget(keyword, candidate = {}) {
  if (!keyword || typeof keyword !== 'string') return false;
  const kw = keyword.trim();
  if (!kw) return false;

  const kwTr = kw.toLocaleLowerCase('tr');
  const kwFolded = foldTurkishChars(kw);

  const checkField = (fieldValue) => {
    if (!fieldValue || typeof fieldValue !== 'string') return false;
    const fieldTr = fieldValue.toLocaleLowerCase('tr');
    if (fieldTr.includes(kwTr)) return true;
    const fieldFolded = foldTurkishChars(fieldValue);
    if (fieldFolded.includes(kwFolded)) return true;
    return false;
  };

  const urlStr = candidate.url || '';
  let urlPath = '';
  try {
    const rawPath = new URL(urlStr).pathname;
    try {
      urlPath = decodeURIComponent(rawPath);
    } catch {
      urlPath = rawPath;
    }
  } catch {
    urlPath = urlStr;
  }

  return (
    checkField(urlPath) ||
    checkField(candidate.text) ||
    checkField(candidate.title)
  );
}

export const OVERALL_WEIGHTS = {
  accessibility: 20,
  performance: 15,
  typography: 12,
  mobile: 12,
  errors: 10,
  navigation: 10,
  forms: 8,
  color: 7,
  hierarchy: 6,
};

/**
 * Weighted overall score over sections with a numeric score; generic and null sections are excluded
 * and the remaining weights renormalized.
 * @param {Array<{ id: string, score: number|null }>} sections
 * @returns {number|null} null when no weighted section has a score
 */
export function overallScore(sections = []) {
  let total = 0;
  let weightSum = 0;
  for (const { id, score } of sections) {
    const weight = OVERALL_WEIGHTS[id];
    if (!weight || typeof score !== 'number') continue;
    total += weight * score;
    weightSum += weight;
  }
  return weightSum > 0 ? Math.round(total / weightSum) : null;
}

const SEVERITY_ORDER = ['critical', 'serious', 'moderate', 'minor'];

/**
 * Sorts findings by severity, then by the count shown in the title (first number), highest first.
 * @param {Array<{ severity: string, title: string }>} findings
 * @returns {Array<object>} new sorted array
 */
export function sortFindings(findings) {
  const count = (f) => Number(f.title?.match(/\d+/)?.[0] ?? 0);
  return [...findings].sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      count(b) - count(a),
  );
}

/**
 * Everything the "Puanlama ölçütleri" page shows, built from the same objects the score functions use.
 */
export function scoringCriteria() {
  return {
    weights: OVERALL_WEIGHTS,
    rules: RULES,
    generic: Object.entries(GENERIC_WEIGHTS).map(([key, weight]) => ({
      key,
      label: GENERIC_LABELS[key],
      weight,
    })),
  };
}
