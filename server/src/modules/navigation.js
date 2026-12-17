import { scoreFromClicks, matchTarget, NAVIGATION_NOT_FOUND_SCORE } from '../scoring.js';
import { validateAndResolveUrl, fetchValidated } from '../utils/url.js';


const IGNORED_EXTENSIONS = new Set([
  '.pdf',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.webp',
  '.ico',
  '.css',
  '.js',
  '.json',
  '.xml',
  '.mp4',
  '.mp3',
  '.wav',
  '.tar',
  '.gz',
  '.rar',
  '.7z',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.exe',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.map',
]);

/**
 * Normalizes a link href against a base URL.
 * @param {string} href
 * @param {string} base
 * @returns {string|null}
 */
export function normalizeUrl(href, base) {
  if (!href || typeof href !== 'string') return null;
  const trimmed = href.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('javascript:')
  ) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, base);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Checks if a URL path has a non-HTML file extension.
 * @param {string} urlStr
 * @returns {boolean}
 */
export function hasIgnoredExtension(urlStr) {
  try {
    const pathname = new URL(urlStr).pathname.toLowerCase();
    const dotIndex = pathname.lastIndexOf('.');
    if (dotIndex !== -1) {
      const ext = pathname.slice(dotIndex);
      if (IGNORED_EXTENSIONS.has(ext)) {
        return true;
      }
    }
  } catch {
    return true;
  }
  return false;
}

/**
 * Extracts links from raw HTML using regex.
 * @param {string} html
 * @returns {Array<{ href: string, text: string }>}
 */
export function extractLinksFromHtml(html) {
  if (!html || typeof html !== 'string') return [];
  const links = [];
  const linkRegex = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = linkRegex.exec(html)) !== null) {
    const href = match[1];
    const rawText = match[2] || '';
    const text = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    links.push({ href, text });
  }
  return links;
}

/**
 * Extracts page title from raw HTML using regex.
 * @param {string} html
 * @returns {string}
 */
export function extractTitleFromHtml(html) {
  if (!html || typeof html !== 'string') return '';
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return '';
  return match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Formats a click path as readable same-origin paths, e.g. "/ → /hakkimizda → /iletisim".
 * @param {string[]} path
 * @returns {string}
 */
export function formatPath(path) {
  return path
    .map((u) => {
      const { pathname, search } = new URL(u);
      return pathname + search;
    })
    .join(' → ');
}

/**
 * Executes BFS crawl over same-origin links and finds the shortest click path to the target.
 * @param {object} context
 * @param {import('playwright').Page} context.page
 * @param {string} [context.url]
 * @param {string|null} [context.target]
 * @param {Function} [context.urlValidator]
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function runNavigationBfs(context, options = {}) {
  const { page, target, urlValidator } = context;
  const startUrl = page.url();
  let startOrigin;
  try {
    startOrigin = new URL(startUrl).origin;
  } catch {
    startOrigin = '';
  }

  const maxDepth = options.maxDepth ?? 3;
  const maxPages = options.maxPages ?? 30;
  const concurrency = options.concurrency ?? 5;
  const requestTimeout = options.requestTimeout ?? 4000;
  const budgetTimeout = options.budgetTimeout ?? 25000;
  const startTime = Date.now();

  const startTitle = (await page.title().catch(() => '')) || '';
  const startDomLinks = await page
    .evaluate(() => {
      /* global document */
      const anchors = Array.from(document.querySelectorAll('a[href]'));
      return anchors.map((a) => ({
        href: a.getAttribute('href'),
        text: (a.innerText || a.textContent || '').trim(),
      }));
    })
    .catch(() => []);

  let maxDepthReached = 0;
  let targetMatch = null;

  const checkCandidate = (node) => {
    if (typeof node.depth === 'number') {
      maxDepthReached = Math.max(maxDepthReached, node.depth);
    }
    if (!targetMatch && matchTarget(target, node)) {
      targetMatch = { clicks: node.path.length - 1, path: node.path };
    }
  };

  // Check initial loaded page (depth 0)
  checkCandidate({
    url: startUrl,
    title: startTitle,
    text: '',
    path: [startUrl],
    depth: 0,
  });

  const visitedUrls = new Set([startUrl]);
  const queuedUrls = new Set([startUrl]);
  const queue = [];

  for (const link of startDomLinks) {
    const normalized = normalizeUrl(link.href, startUrl);
    if (!normalized) continue;
    if (hasIgnoredExtension(normalized)) continue;
    try {
      if (new URL(normalized).origin !== startOrigin) continue;
    } catch {
      continue;
    }

    const childNode = {
      url: normalized,
      text: link.text,
      title: '',
      path: [startUrl, normalized],
      depth: 1,
    };
    checkCandidate(childNode);

    if (!queuedUrls.has(normalized)) {
      queuedUrls.add(normalized);
      queue.push(childNode);
    }
  }

  while (
    queue.length > 0 &&
    visitedUrls.size < maxPages &&
    Date.now() - startTime < budgetTimeout
  ) {
    if (targetMatch) {
      break;
    }

    const batch = [];
    while (queue.length > 0 && batch.length < concurrency) {
      const nextItem = queue.shift();
      if (!visitedUrls.has(nextItem.url)) {
        batch.push(nextItem);
      }
    }

    if (batch.length === 0) {
      break;
    }

    await Promise.all(
      batch.map(async (item) => {
        if (visitedUrls.size >= maxPages) return;
        visitedUrls.add(item.url);
        maxDepthReached = Math.max(maxDepthReached, item.depth);

        const remainingBudget = Math.max(
          500,
          budgetTimeout - (Date.now() - startTime),
        );
        const fetchTimeout = Math.min(requestTimeout, remainingBudget);

        try {
          const res = await fetchValidated(
            item.url,
            { signal: AbortSignal.timeout(fetchTimeout) },
            urlValidator,
          );
          if (!res.ok) return;

          const contentType = res.headers.get('content-type') || '';
          if (!contentType.includes('text/html')) return;

          const html = await res.text();
          const title = extractTitleFromHtml(html);

          checkCandidate({
            url: item.url,
            title,
            text: item.text,
            path: item.path,
            depth: item.depth,
          });

          if (item.depth < maxDepth && visitedUrls.size < maxPages) {
            const rawLinks = extractLinksFromHtml(html);
            for (const rawLink of rawLinks) {
              const normalized = normalizeUrl(rawLink.href, item.url);
              if (!normalized) continue;
              if (hasIgnoredExtension(normalized)) continue;
              try {
                if (new URL(normalized).origin !== startOrigin) continue;
              } catch {
                continue;
              }

              const nextDepth = item.depth + 1;
              const nextPath = [...item.path, normalized];
              const childNode = {
                url: normalized,
                text: rawLink.text,
                title: '',
                path: nextPath,
                depth: nextDepth,
              };

              checkCandidate(childNode);

              if (!queuedUrls.has(normalized)) {
                queuedUrls.add(normalized);
                queue.push(childNode);
              }
            }
          }
        } catch {
          // Skip unreachable or timed out page
        }
      }),
    );
  }

  const score = targetMatch ? scoreFromClicks(targetMatch.clicks) : NAVIGATION_NOT_FOUND_SCORE;
  const measurements = [
    ['Hedef', target],
    ['Tıklama sayısı', targetMatch ? targetMatch.clicks : 'Bulunamadı'],
    ['Yol', targetMatch ? formatPath(targetMatch.path) : '-'],
    ['Taranan sayfa', visitedUrls.size],
    ['En yüksek derinlik', maxDepthReached],
  ];
  const findings = targetMatch
    ? []
    : [
        {
          severity: 'moderate',
          title: `Hedef sayfaya ulaşılamadı ("${target}")`,
          recommendation: `"${target}" hedef sayfasına derinlik ${maxDepth} ve ${maxPages} sayfa sınırı içinde ulaşılamadı. Bağlantının ana sayfada veya menüde yer aldığından emin olun.`,
        },
      ];

  return {
    id: 'navigation',
    score,
    measurements,
    findings,
  };
}

export const navigationModule = {
  id: 'navigation',
  run: async (context) => {
    const validator = context.urlValidator || validateAndResolveUrl;
    return runNavigationBfs({ ...context, urlValidator: validator });
  },
};
