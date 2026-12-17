import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createFixtureServer } from './fixtures/server.js';
import { createJobPage, closeBrowser } from '../src/browser.js';
import {
  normalizeUrl,
  hasIgnoredExtension,
  extractLinksFromHtml,
  extractTitleFromHtml,
  formatPath,
  runNavigationBfs,
} from '../src/modules/navigation.js';
import { runAnalysisPipeline } from '../src/runner.js';

describe('Navigation Module Helper Utilities', () => {
  it('normalizes links and ignores invalid/special schemes', () => {
    const base = 'https://example.com/sub/index.html';
    expect(normalizeUrl('/page.html', base)).toBe('https://example.com/page.html');
    expect(normalizeUrl('about.html', base)).toBe('https://example.com/sub/about.html');
    expect(normalizeUrl('#anchor', base)).toBeNull();
    expect(normalizeUrl('mailto:test@example.com', base)).toBeNull();
    expect(normalizeUrl('tel:+1234567890', base)).toBeNull();
    expect(normalizeUrl('javascript:void(0)', base)).toBeNull();
  });

  it('identifies ignored file extensions', () => {
    expect(hasIgnoredExtension('https://example.com/doc.pdf')).toBe(true);
    expect(hasIgnoredExtension('https://example.com/image.png')).toBe(true);
    expect(hasIgnoredExtension('https://example.com/archive.zip')).toBe(true);
    expect(hasIgnoredExtension('https://example.com/page.html')).toBe(false);
    expect(hasIgnoredExtension('https://example.com/about')).toBe(false);
  });

  it('extracts links and text from HTML string', () => {
    const html = `
      <div>
        <a href="/link1">Birinci Bağlantı</a>
        <p>Text</p>
        <a href="https://example.com/link2"><span>İkinci <b>Bağlantı</b></span></a>
      </div>
    `;
    const links = extractLinksFromHtml(html);
    expect(links).toHaveLength(2);
    expect(links[0]).toEqual({ href: '/link1', text: 'Birinci Bağlantı' });
    expect(links[1]).toEqual({
      href: 'https://example.com/link2',
      text: 'İkinci Bağlantı',
    });
  });

  it('formats click paths as same-origin pathnames', () => {
    expect(
      formatPath(['https://a.com/', 'https://a.com/hakkimizda?x=1', 'https://a.com/iletisim']),
    ).toBe('/ → /hakkimizda?x=1 → /iletisim');
  });

  it('extracts page title from HTML string', () => {
    const html = '<html><head><title>Test Başlığı | UXray</title></head></html>';
    expect(extractTitleFromHtml(html)).toBe('Test Başlığı | UXray');
    expect(extractTitleFromHtml('<html><body>No title</body></html>')).toBe('');
  });
});

describe('Navigation BFS Crawl & Target Matching', () => {
  let fixtureServer;
  let baseUrl;

  beforeAll(async () => {
    fixtureServer = createFixtureServer();
    const info = await fixtureServer.start();
    baseUrl = info.baseUrl;
  });

  afterAll(async () => {
    await fixtureServer.stop();
    await closeBrowser();
  });

  it('finds target at depth 2 via BFS starting from nav-home.html', async () => {
    const { page, context } = await createJobPage();
    try {
      const homeUrl = `${baseUrl}/nav-home.html`;
      await page.goto(homeUrl, { waitUntil: 'load' });

      const result = await runNavigationBfs({
        page,
        url: homeUrl,
        target: 'iletişim',
        urlValidator: async () => true,
      });

      expect(result.id).toBe('navigation');
      expect(result.score).toBe(100); // depth 2 = 2 clicks -> 100
      expect(result.findings).toHaveLength(0);

      const targetRow = result.measurements.find((m) => m[0] === 'Hedef');
      expect(targetRow[1]).toBe('iletişim');

      const clicksRow = result.measurements.find((m) => m[0] === 'Tıklama sayısı');
      expect(clicksRow[1]).toBe(2);

      const pathRow = result.measurements.find((m) => m[0] === 'Yol');
      expect(pathRow[1]).toContain('/nav-home.html');
      expect(pathRow[1]).toContain('/nav-level1.html');
      expect(pathRow[1]).toContain('/nav-target-depth2.html');

      const depthRow = result.measurements.find((m) => m[0] === 'En yüksek derinlik');
      expect(depthRow[1]).toBeGreaterThanOrEqual(2);
    } finally {
      await context.close();
    }
  });

  it('handles missing target gracefully with score 30 and moderate finding', async () => {
    const { page, context } = await createJobPage();
    try {
      const homeUrl = `${baseUrl}/nav-home.html`;
      await page.goto(homeUrl, { waitUntil: 'load' });

      const result = await runNavigationBfs({
        page,
        url: homeUrl,
        target: 'olmayan-hedef',
        urlValidator: async () => true,
      });

      expect(result.id).toBe('navigation');
      expect(result.score).toBe(30);
      expect(result.findings).toHaveLength(1);
      expect(result.findings[0].severity).toBe('moderate');
      expect(result.findings[0].title).toContain('olmayan-hedef');

      const clicksRow = result.measurements.find((m) => m[0] === 'Tıklama sayısı');
      expect(clicksRow[1]).toBe('Bulunamadı');

      const pathRow = result.measurements.find((m) => m[0] === 'Yol');
      expect(pathRow[1]).toBe('-');
    } finally {
      await context.close();
    }
  });

  it('integrates cleanly into full analysis pipeline', async () => {
    const homeUrl = `${baseUrl}/nav-home.html`;
    const report = await runAnalysisPipeline(
      { id: 'job-nav-1', url: homeUrl, target: 'iletişim' },
      () => {},
      undefined,
      {
        urlValidator: async () => true,
              },
    );

    const navSection = report.sections.find((s) => s.id === 'navigation');
    expect(navSection).toBeDefined();
    expect(navSection.score).toBe(100);
    expect(navSection.measurements.length).toBeGreaterThan(0);
    expect(report.overallScore).toBeGreaterThan(0);
  });
});
