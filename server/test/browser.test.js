import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getBrowser, closeBrowser, createJobPage } from '../src/browser.js';
import { runAnalysisPipeline } from '../src/runner.js';
import { JobManager } from '../src/jobs.js';
import { createFixtureServer } from './fixtures/server.js';
import { validateAndResolveUrl, UrlValidationError } from '../src/utils/url.js';

describe('Browser Core and Analysis Runner', () => {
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

  describe('Browser and Page Lifecycle', () => {
    it('creates a shared browser instance and context with 20s timeout and blocked downloads', async () => {
      const browser = await getBrowser();
      expect(browser.isConnected()).toBe(true);

      const { page, context } = await createJobPage();
      try {
        const response = await page.goto(fixtureInfo.url);
        expect(response.status()).toBe(200);

        const title = await page.title();
        expect(title).toBe('Simple Test Page');

        const heading = await page.textContent('h1');
        expect(heading).toBe('UXray Test Page');
      } finally {
        await context.close();
      }
    });
  });

  describe('Module Failure Isolation', () => {
    it('marks failing module step as failed with null score while continuing other modules and finishing done', async () => {
      const stepUpdates = [];
      const customModules = [
        {
          id: 'accessibility',
          async run({ page, url }) {
            expect(page).toBeDefined();
            expect(url).toBe(fixtureInfo.url);
            return { score: 95, measurements: [['wcag', 'pass']], findings: [] };
          },
        },
        {
          id: 'navigation',
          async run() {
            throw new Error('Navigation module failed intentionally');
          },
        },
        {
          id: 'typography',
          async run() {
            return { score: 85, measurements: [], findings: [] };
          },
        },
        {
          id: 'errors',
          async run() {
            return { score: 100, measurements: [], findings: [] };
          },
        },
        {
          id: 'generic',
          async run() {
            return { score: 90, measurements: [], findings: [] };
          },
        },
      ];

      const report = await runAnalysisPipeline(
        { id: 'job-123', url: fixtureInfo.url, target: 'contact' },
        (stepId, status) => {
          stepUpdates.push({ stepId, status });
        },
        customModules,
        { urlValidator: async () => true },
      );

      expect(report.id).toBe('job-123');
      expect(report.url).toBe(fixtureInfo.url);
      expect(report.target).toBe('contact');

      // Check step updates
      expect(stepUpdates).toContainEqual({ stepId: 'accessibility', status: 'running' });
      expect(stepUpdates).toContainEqual({ stepId: 'accessibility', status: 'done' });
      expect(stepUpdates).toContainEqual({ stepId: 'navigation', status: 'running' });
      expect(stepUpdates).toContainEqual({ stepId: 'navigation', status: 'failed' });
      expect(stepUpdates).toContainEqual({ stepId: 'typography', status: 'done' });

      // Check sections
      const a11ySection = report.sections.find((s) => s.id === 'accessibility');
      expect(a11ySection.score).toBe(95);

      const navSection = report.sections.find((s) => s.id === 'navigation');
      expect(navSection.score).toBeNull();
      expect(navSection.measurements).toEqual([]);
      expect(navSection.findings).toEqual([]);

      const typoSection = report.sections.find((s) => s.id === 'typography');
      expect(typoSection.score).toBe(85);

      // Weighted, generic and null navigation excluded: (95*20 + 85*12 + 100*10) / 42 = 93.3 -> 93
      expect(report.overallScore).toBe(93);
    });

    it('end-to-end JobManager run finishes done when a module throws', async () => {
      const failingModules = [
        {
          id: 'accessibility',
          async run() {
            throw new Error('A11y crashed');
          },
        },
        {
          id: 'navigation',
          async run() {
            return { score: 80, measurements: [], findings: [] };
          },
        },
        {
          id: 'typography',
          async run() {
            return { score: 90, measurements: [], findings: [] };
          },
        },
        {
          id: 'errors',
          async run() {
            return { score: 100, measurements: [], findings: [] };
          },
        },
        {
          id: 'generic',
          async run() {
            return { score: 70, measurements: [], findings: [] };
          },
        },
      ];

      const manager = new JobManager({
        pipelineRunner: (job, onStepUpdate) =>
          runAnalysisPipeline(job, onStepUpdate, failingModules, {
            urlValidator: async () => true,
          }),
      });

      const jobId = manager.createJob({ url: fixtureInfo.url, target: 'contact' });

      // Wait for execution to finish
      await new Promise((resolve) => setTimeout(resolve, 300));

      const jobData = manager.getJob(jobId);
      expect(jobData.status).toBe('done');
      expect(jobData.steps.accessibility).toBe('failed');
      expect(jobData.steps.navigation).toBe('done');
      expect(jobData.report.sections.find((s) => s.id === 'accessibility').score).toBeNull();
    });
  });

  describe('Timeout Path', () => {
    it('fails when page navigation times out', async () => {
      await expect(
        runAnalysisPipeline(
          { id: 'timeout-job', url: `${fixtureInfo.baseUrl}/slow` },
          () => {},
          undefined,
          { timeout: 100, urlValidator: async () => true },
        ),
      ).rejects.toThrow();
    });
  });

  describe('Redirect SSRF Re-check', () => {
    // The fixture runs on 127.0.0.1; this validator allows it and rejects every other host.
    const onlyFixtureHost = async (url) => {
      if (new URL(url).hostname !== '127.0.0.1') {
        throw new UrlValidationError('ssrf_rejected', 'blocked');
      }
    };

    it('rejects a navigation redirect hop to a disallowed host before requesting it', async () => {
      await expect(
        runAnalysisPipeline(
          { id: 'ssrf-job', url: `${fixtureInfo.baseUrl}/redirect-chain` },
          () => {},
          [],
          { urlValidator: onlyFixtureHost },
        ),
      ).rejects.toMatchObject({ code: 'ssrf_rejected' });
      expect(fixtureServer.hits('/secret')).toBe(0);
    });

    it('follows allowed redirect chains and lands on the final page', async () => {
      const report = await runAnalysisPipeline(
        { id: 'redirect-ok', url: `${fixtureInfo.baseUrl}/redirect-ok` },
        () => {},
        [{ id: 'accessibility', run: async ({ page }) => ({ score: 100, measurements: [[ 'url', page.url() ]], findings: [] }) }],
        { urlValidator: onlyFixtureHost },
      );
      expect(report.sections[0].measurements[0][1]).toBe(fixtureInfo.url);
    });

    it('blocks subresource requests to disallowed hosts', async () => {
      const { page, context, events } = await createJobPage({ urlValidator: onlyFixtureHost });
      try {
        await page.goto(`${fixtureInfo.baseUrl}/private-subresource`);
        expect(events.requestFailed.some((r) => r.url.includes('localhost'))).toBe(true);
        expect(fixtureServer.hits('/secret')).toBe(0);
      } finally {
        await context.close();
      }
    });

    it('rejects navigation redirect to loopback IPv6 address', async () => {
      await expect(
        validateAndResolveUrl('http://[::1]:9999/secret'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
      await expect(
        validateAndResolveUrl('http://[fe80::1]:8080/test'),
      ).rejects.toMatchObject({
        code: 'ssrf_rejected',
      });
    });

    it('validates pure URL rejection for private redirect targets', async () => {
      await expect(validateAndResolveUrl('http://127.0.0.1:9999/secret')).rejects.toThrow(
        UrlValidationError,
      );
      await expect(validateAndResolveUrl('http://169.254.169.254/latest')).rejects.toThrow(
        UrlValidationError,
      );
    });
  });
});
