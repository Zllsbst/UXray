import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  runErrors,
  extractSameOriginLinks,
  checkLink,
  checkLinksConcurrently,
} from '../src/modules/errors.js';
import { createJobPage, closeBrowser } from '../src/browser.js';
import { runAnalysisPipeline } from '../src/runner.js';
import { createFixtureServer } from './fixtures/server.js';

describe('Errors Module', () => {
  let fixtureServer;
  let fixtureInfo;

  beforeAll(async () => {
    fixtureServer = createFixtureServer();
    fixtureInfo = await fixtureServer.start();
  });

  afterAll(async () => {
    await fixtureServer.stop();
    await closeBrowser();
  });

  describe('extractSameOriginLinks', () => {
    it('extracts, deduplicates, and filters same-origin links while ignoring anchors/mailto/tel/javascript', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.goto(`${fixtureInfo.baseUrl}/errors-page.html`);
        const links = await extractSameOriginLinks(page);

        expect(links).toContain(`${fixtureInfo.baseUrl}/simple.html`);
        expect(links).toContain(`${fixtureInfo.baseUrl}/broken-target-link`);
        expect(links.some((l) => l.includes('mailto:'))).toBe(false);
        expect(links.some((l) => l.includes('tel:'))).toBe(false);
        expect(links.some((l) => l.includes('javascript:'))).toBe(false);
        expect(links.some((l) => l.includes('#'))).toBe(false);
      } finally {
        await context.close();
      }
    });
  });

  describe('checkLink', () => {
    it('validates working and broken links accurately', async () => {
      const allowLocalValidator = async () => true;

      const working = await checkLink(
        `${fixtureInfo.baseUrl}/simple.html`,
        allowLocalValidator,
      );
      expect(working.ok).toBe(true);
      expect(working.status).toBe(200);

      const broken = await checkLink(
        `${fixtureInfo.baseUrl}/does-not-exist`,
        allowLocalValidator,
      );
      expect(broken.ok).toBe(false);
      expect(broken.status).toBe(404);
    });

    it('checks every redirect hop with the validator before requesting it', async () => {
      const onlyFixtureHost = async (url) => {
        if (new URL(url).hostname !== '127.0.0.1') {
          throw Object.assign(new Error('blocked'), { code: 'ssrf_rejected' });
        }
      };
      const result = await checkLink(`${fixtureInfo.baseUrl}/redirect-chain`, onlyFixtureHost);
      expect(result).toMatchObject({ ok: false, error: 'ssrf_rejected' });
      expect(fixtureServer.hits('/secret')).toBe(0);
    });

    it('rejects links failing SSRF validation', async () => {
      const rejectValidator = async () => {
        const err = new Error('Private IP blocked');
        err.code = 'ssrf_rejected';
        throw err;
      };

      const result = await checkLink(
        'http://192.168.1.1/secret',
        rejectValidator,
      );
      expect(result.ok).toBe(false);
      expect(result.error).toBe('ssrf_rejected');
    });
  });

  describe('checkLinksConcurrently', () => {
    it('checks links with concurrency limit', async () => {
      const allowLocalValidator = async () => true;
      const links = [
        `${fixtureInfo.baseUrl}/simple.html`,
        `${fixtureInfo.baseUrl}/clean-errors.html`,
        `${fixtureInfo.baseUrl}/missing-1`,
        `${fixtureInfo.baseUrl}/missing-2`,
      ];

      const results = await checkLinksConcurrently(links, allowLocalValidator, 2);
      expect(results).toHaveLength(4);
      expect(results[0].ok).toBe(true);
      expect(results[1].ok).toBe(true);
      expect(results[2].ok).toBe(false);
      expect(results[3].ok).toBe(false);
    });
  });

  describe('Clean page audit', () => {
    it('returns score 100, empty findings, and clean measurements', async () => {
      const { page, context, events } = await createJobPage();
      const allowLocalValidator = async () => true;

      try {
        await page.goto(`${fixtureInfo.baseUrl}/clean-errors.html`, {
          waitUntil: 'load',
        });
        const result = await runErrors({
          page,
          events,
          urlValidator: allowLocalValidator,
        });

        expect(result.id).toBe('errors');
        expect(result.score).toBe(100);
        expect(result.findings).toEqual([]);

        const measurementsMap = Object.fromEntries(result.measurements);
        expect(measurementsMap['Konsol hataları']).toBe(0);
        expect(measurementsMap['Başarısız istekler']).toBe(0);
        expect(measurementsMap['Bozuk bağlantılar']).toBe(0);
        expect(measurementsMap['Kontrol edilen bağlantı']).toBe(1);
      } finally {
        await context.close();
      }
    });
  });

  describe('Errors page audit', () => {
    it('detects console errors, 404 images, and broken links with score < 100', async () => {
      const { page, context, events } = await createJobPage();
      const allowLocalValidator = async () => true;

      try {
        await page.goto(`${fixtureInfo.baseUrl}/errors-page.html`, {
          waitUntil: 'load',
        });
        const result = await runErrors({
          page,
          events,
          urlValidator: allowLocalValidator,
        });

        expect(result.id).toBe('errors');
        expect(result.score).toBeLessThan(100);
        expect(result.findings.length).toBeGreaterThanOrEqual(3);

        const findingTitles = result.findings.map((f) => f.title);
        const findingSeverities = result.findings.map((f) => f.severity);

        // Check console error finding
        expect(findingTitles.some((t) => t.includes('Konsol hataları'))).toBe(true);
        expect(findingSeverities).toContain('moderate');

        // Check 4xx client error finding
        expect(
          findingTitles.some(
            (t) => t.includes('4xx istemci hataları') || t.includes('Başarısız ağ istekleri'),
          ),
        ).toBe(true);

        // Check broken link finding (serious)
        expect(findingTitles.some((t) => t.includes('Bozuk bağlantılar'))).toBe(true);
        expect(findingSeverities).toContain('serious');

        const measurementsMap = Object.fromEntries(result.measurements);
        // The 404 image also logs "Failed to load resource"; it must count once, as a 4xx.
        expect(measurementsMap['Konsol hataları']).toBe(1);
        expect(findingTitles).toContain('4xx istemci hataları (1)');
        expect(measurementsMap['Başarısız istekler']).toBeGreaterThanOrEqual(1);
        expect(measurementsMap['Bozuk bağlantılar']).toBe(1);
        expect(measurementsMap['Kontrol edilen bağlantı']).toBe(2);
      } finally {
        await context.close();
      }
    });
  });

  describe('Full analysis pipeline integration', () => {
    it('populates errors section in analysis pipeline report', async () => {
      const allowLocalValidator = async () => true;
      const report = await runAnalysisPipeline(
        { id: 'test-job-errors', url: `${fixtureInfo.baseUrl}/clean-errors.html` },
        () => {},
        undefined,
        {
          urlValidator: allowLocalValidator,
                  },
      );

      expect(report.id).toBe('test-job-errors');
      const errorsSection = report.sections.find((s) => s.id === 'errors');
      expect(errorsSection).toBeDefined();
      expect(errorsSection.score).toBe(100);
      expect(errorsSection.measurements.length).toBe(4);
    });
  });
});
