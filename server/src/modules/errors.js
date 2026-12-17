import { errorsScore } from '../scoring.js';
import { validateAndResolveUrl, fetchValidated } from '../utils/url.js';

/**
 * Extracts and filters same-origin links from the loaded DOM.
 * @param {import('playwright').Page} page
 * @returns {Promise<string[]>}
 */
export async function extractSameOriginLinks(page) {
  const currentUrlStr = page.url();
  let currentOrigin;
  try {
    currentOrigin = new URL(currentUrlStr).origin;
  } catch {
    return [];
  }

  const rawHrefs = await page.evaluate(() => {
    /* global document */
    const anchors = Array.from(document.querySelectorAll('a[href]'));
    return anchors.map((a) => a.getAttribute('href')).filter(Boolean);
  });

  const uniqueLinks = new Set();

  for (const href of rawHrefs) {
    const trimmed = href.trim();
    if (
      !trimmed ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('mailto:') ||
      trimmed.startsWith('tel:') ||
      trimmed.startsWith('javascript:')
    ) {
      continue;
    }

    try {
      const parsed = new URL(trimmed, currentUrlStr);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        continue;
      }
      if (parsed.origin !== currentOrigin) {
        continue;
      }
      parsed.hash = '';
      uniqueLinks.add(parsed.toString());
    } catch {
      // Ignore invalid URL
    }
  }

  return Array.from(uniqueLinks).slice(0, 30);
}

/**
 * Checks a single URL for broken status using HEAD (fallback GET on 405/501); every redirect hop is SSRF-checked.
 * @param {string} linkUrl
 * @param {Function} [validator]
 * @returns {Promise<{ url: string, ok: boolean, status?: number, error?: string }>}
 */
export async function checkLink(linkUrl, validator) {
  const request = (method) =>
    fetchValidated(linkUrl, { method, signal: AbortSignal.timeout(5000) }, validator);
  try {
    let res = await request('HEAD');
    if (res.status === 405 || res.status === 501) {
      res = await request('GET');
    }
    return { url: linkUrl, ok: res.status < 400, status: res.status };
  } catch (err) {
    return {
      url: linkUrl,
      ok: false,
      status: 0,
      error: err?.code || err?.name || 'network_error',
    };
  }
}

/**
 * Checks multiple URLs concurrently with a maximum concurrency limit.
 * @param {string[]} links
 * @param {Function} [validator]
 * @param {number} [concurrency=5]
 * @returns {Promise<Array<{ url: string, ok: boolean, status?: number, error?: string }>>}
 */
export async function checkLinksConcurrently(links, validator, concurrency = 5) {
  if (!links || links.length === 0) {
    return [];
  }

  const results = new Array(links.length);
  let currentIndex = 0;

  async function worker() {
    while (currentIndex < links.length) {
      const idx = currentIndex++;
      results[idx] = await checkLink(links[idx], validator);
    }
  }

  const workerCount = Math.min(concurrency, links.length);
  const workers = Array.from({ length: workerCount }, () => worker());
  await Promise.all(workers);

  return results;
}

/**
 * Executes errors analysis on the loaded page.
 * @param {object} context
 * @param {import('playwright').Page} context.page
 * @param {object} [context.events]
 * @param {Function} [context.urlValidator]
 * @returns {Promise<{ id: string, score: number, measurements: Array<[string, number]>, findings: Array<object> }>}
 */
export async function runErrors({ page, events, urlValidator }) {
  const errorEvents = events ?? {};

  // Chromium logs every 4xx/5xx/failed resource as a console error too; those are counted as requests.
  const consoleErrors = (errorEvents.consoleErrors ?? []).filter(
    (e) => !e.text?.startsWith('Failed to load resource'),
  );
  const pageErrors = errorEvents.pageErrors ?? [];
  const requestFailed = errorEvents.requestFailed ?? [];
  const responses4xx = errorEvents.responses4xx ?? [];
  const responses5xx = errorEvents.responses5xx ?? [];

  const validator = urlValidator || validateAndResolveUrl;
  const linksToCheck = await extractSameOriginLinks(page);
  const linkCheckResults = await checkLinksConcurrently(linksToCheck, validator, 5);

  const brokenLinks = linkCheckResults.filter((r) => !r.ok);

  const totalConsoleErrors = consoleErrors.length + pageErrors.length;
  const totalFailedRequests = requestFailed.length;
  const total4xx = responses4xx.length;
  const total5xx = responses5xx.length;
  const totalBrokenLinks = brokenLinks.length;
  const checkedLinksCount = linksToCheck.length;

  const findings = [];

  if (totalConsoleErrors > 0) {
    const examples = [
      ...consoleErrors.map((e) => e.text),
      ...pageErrors.map((e) => e.message),
    ]
      .filter(Boolean)
      .slice(0, 5)
      .map((text) => (text.length > 160 ? `${text.slice(0, 157)}...` : text));
    findings.push({
      severity: 'moderate',
      title: `Konsol hataları (${totalConsoleErrors})`,
      recommendation: `Sayfa yüklenirken ${totalConsoleErrors} adet konsol hatası oluştu. Örnekler: ${examples.join('; ')}`,
    });
  }

  if (totalFailedRequests > 0) {
    const examples = requestFailed
      .map((r) => `${r.url} (${r.failure})`)
      .slice(0, 5);
    findings.push({
      severity: 'moderate',
      title: `Başarısız ağ istekleri (${totalFailedRequests})`,
      recommendation: `${totalFailedRequests} adet ağ isteği başarısız oldu. Örnekler: ${examples.join('; ')}`,
    });
  }

  if (total4xx > 0) {
    const examples = responses4xx
      .map((r) => `${r.url} (${r.status})`)
      .slice(0, 5);
    findings.push({
      severity: 'moderate',
      title: `4xx istemci hataları (${total4xx})`,
      recommendation: `${total4xx} adet 4xx HTTP yanıtı alındı. Örnekler: ${examples.join('; ')}`,
    });
  }

  if (total5xx > 0) {
    const examples = responses5xx
      .map((r) => `${r.url} (${r.status})`)
      .slice(0, 5);
    findings.push({
      severity: 'serious',
      title: `5xx sunucu hataları (${total5xx})`,
      recommendation: `${total5xx} adet 5xx HTTP yanıtı alındı. Örnekler: ${examples.join('; ')}`,
    });
  }

  if (totalBrokenLinks > 0) {
    const examples = brokenLinks
      .map((b) => `${b.url} (${b.status || b.error})`)
      .slice(0, 5);
    findings.push({
      severity: 'serious',
      title: `Bozuk bağlantılar (${totalBrokenLinks})`,
      recommendation: `${totalBrokenLinks} adet bozuk bağlantı tespit edildi. Örnekler: ${examples.join('; ')}`,
    });
  }

  const score = errorsScore({
    brokenLinks: totalBrokenLinks,
    status5xx: total5xx,
    status4xx: total4xx,
    consoleErrors: totalConsoleErrors,
    failedRequests: totalFailedRequests,
  });

  const measurements = [
    ['Konsol hataları', totalConsoleErrors],
    ['Başarısız istekler', totalFailedRequests + total4xx + total5xx],
    ['Bozuk bağlantılar', totalBrokenLinks],
    ['Kontrol edilen bağlantı', checkedLinksCount],
  ];

  return {
    id: 'errors',
    score,
    measurements,
    findings,
  };
}

export const errorsModule = {
  id: 'errors',
  run: runErrors,
};
