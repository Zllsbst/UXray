import { chromium } from 'playwright';

let browserInstance = null;
let launchPromise = null;

/**
 * Returns a shared Playwright Chromium browser instance, launching lazily if needed.
 * @returns {Promise<import('playwright').Browser>}
 */
export async function getBrowser() {
  if (browserInstance && browserInstance.isConnected()) {
    return browserInstance;
  }

  if (!launchPromise) {
    launchPromise = chromium
      .launch({ headless: true })
      .then((browser) => {
        browserInstance = browser;
        browser.on('disconnected', () => {
          browserInstance = null;
          launchPromise = null;
        });
        return browser;
      })
      .finally(() => {
        launchPromise = null;
      });
  }

  return launchPromise;
}

/**
 * Closes the shared Playwright Chromium browser instance on server shutdown.
 */
export async function closeBrowser() {
  if (launchPromise) {
    try {
      const browser = await launchPromise;
      await browser.close();
    } catch {
      // Ignore error during shutdown
    }
    launchPromise = null;
  }

  if (browserInstance) {
    try {
      await browserInstance.close();
    } catch {
      // Ignore error during shutdown
    }
    browserInstance = null;
  }
}

/**
 * Attaches event collectors to a page for console errors, page errors, request failures, and 4xx/5xx responses.
 * @param {import('playwright').Page} page
 * @returns {object} Event container with arrays capped at 100 items each
 */
function attachErrorCollectors(page) {
  const events = {
    consoleErrors: [],
    pageErrors: [],
    requestFailed: [],
    responses4xx: [],
    responses5xx: [],
    responseErrors: [],
    // Bytes per finished request (Playwright sizes), read by the performance module.
    transfers: [],
  };

  const pushCap = (arr, item) => {
    if (arr.length < 100) {
      arr.push(item);
    }
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      pushCap(events.consoleErrors, {
        text: msg.text(),
        location: typeof msg.location === 'function' ? msg.location() : {},
      });
    }
  });

  page.on('pageerror', (err) => {
    pushCap(events.pageErrors, {
      message: err.message || String(err),
      name: err.name,
      stack: err.stack,
    });
  });

  page.on('requestfailed', (req) => {
    pushCap(events.requestFailed, {
      url: req.url(),
      method: req.method(),
      failure: req.failure()?.errorText || 'Failed',
    });
  });

  page.on('requestfinished', (req) => {
    if (events.transfers.length >= 2000) return;
    events.transfers.push(
      req
        .sizes()
        .then((sizes) => ({
          url: req.url(),
          type: req.resourceType(),
          bytes: sizes.responseBodySize + sizes.responseHeadersSize,
        }))
        .catch(() => null),
    );
  });

  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      const info = {
        url: res.url(),
        status,
        statusText: res.statusText(),
      };
      pushCap(events.responseErrors, info);
      if (status >= 500) {
        pushCap(events.responses5xx, info);
      } else {
        pushCap(events.responses4xx, info);
      }
    }
  });

  return events;
}

const MAX_REDIRECTS = 5;

/**
 * Routes every request through the SSRF validator (cached per origin). Navigation requests follow
 * redirects here, hop by hop, because Chromium does not route redirect hops itself.
 * @param {import('playwright').Page} page
 * @param {Function} validator
 * @returns {Promise<{ blockedUrl: string|null }>}
 */
async function guardRequests(page, validator) {
  const state = { blockedUrl: null };
  const checked = new Map();
  const isAllowed = (url) => {
    const { protocol, origin } = new URL(url);
    if (protocol !== 'http:' && protocol !== 'https:') return true;
    if (!checked.has(origin)) {
      checked.set(origin, Promise.resolve(validator(url)).then(() => true, () => false));
    }
    return checked.get(origin);
  };
  const block = (route, url, isNavigation) => {
    if (isNavigation) state.blockedUrl = url;
    return route.abort('blockedbyclient');
  };

  await page.route('**/*', async (route) => {
    const request = route.request();
    const isNavigation = request.isNavigationRequest();
    if (!(await isAllowed(request.url()))) return block(route, request.url(), isNavigation);
    if (!isNavigation) return route.continue();

    try {
      let hop = request.url();
      for (let i = 0; i <= MAX_REDIRECTS; i++) {
        const response = await route.fetch({ url: hop, maxRedirects: 0 });
        const status = response.status();
        const location = status >= 300 && status < 400 && response.headers().location;
        if (!location) {
          return hop === request.url()
            ? route.fulfill({ response })
            : route.fulfill({ status: 302, headers: { location: hop } });
        }
        hop = new URL(location, hop).toString();
        if (!(await isAllowed(hop))) return block(route, hop, true);
      }
      return route.abort('failed');
    } catch {
      return route.abort('failed').catch(() => {});
    }
  });
  return state;
}

/**
 * Registered before any page script runs so buffered Web Vitals entries and long tasks are captured.
 * Runs in the browser.
 */
function collectWebVitals() {
  /* global window */
  const vitals = { lcp: null, cls: 0, longTasks: [] };
  window.__uxrayVitals = vitals;
  const observe = (type, onEntry) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: true });
    } catch {
      // Entry type not supported
    }
  };
  observe('largest-contentful-paint', (e) => {
    vitals.lcp = e.startTime;
  });
  observe('layout-shift', (e) => {
    if (!e.hadRecentInput) vitals.cls += e.value;
  });
  observe('longtask', (e) => {
    vitals.longTasks.push({ start: e.startTime, duration: e.duration });
  });
}

/**
 * Creates a new browser context with downloads blocked and a new page with a 20s timeout.
 * @param {object} [options]
 * @param {number} [options.timeout=20000]
 * @param {object} [options.contextOptions]
 * @param {Function} [options.urlValidator] - when given, every request is SSRF-checked
 * @returns {Promise<{ page: import('playwright').Page, context: import('playwright').BrowserContext, events: object, guard: object|null }>}
 */
export async function createJobPage(options = {}) {
  const browser = await getBrowser();
  const context = await browser.newContext({
    acceptDownloads: false,
    ...options.contextOptions,
  });

  await context.addInitScript(collectWebVitals);
  const page = await context.newPage();
  const timeout = options.timeout ?? 20000;
  page.setDefaultNavigationTimeout(timeout);
  page.setDefaultTimeout(timeout);

  const events = attachErrorCollectors(page);
  const guard = options.urlValidator
    ? await guardRequests(page, options.urlValidator)
    : null;

  return { page, context, events, guard };
}
