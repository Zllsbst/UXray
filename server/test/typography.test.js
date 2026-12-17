import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  runTypography,
  buildTypographyFindings,
} from '../src/modules/typography.js';
import { createJobPage, closeBrowser } from '../src/browser.js';
import { runAnalysisPipeline } from '../src/runner.js';
import { createFixtureServer } from './fixtures/server.js';

describe('Typography Module', () => {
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

  describe('buildTypographyFindings', () => {
    it('returns empty findings for compliant metrics', () => {
      const findings = buildTypographyFindings({
        bodyFontSize: 16,
        minFontSize: 16,
        shareUnder12: 0,
        lineHeightRatio: 1.6,
        medianLineLength: 65,
        h1Count: 1,
        skippedHeadingLevels: false,
        fontFamiliesCount: 1,
      });
      expect(findings).toEqual([]);
    });

    it('creates structured Turkish findings with proper severities', () => {
      const findings = buildTypographyFindings({
        bodyFontSize: 12,
        minFontSize: 10,
        shareUnder12: 20,
        lineHeightRatio: 1.1,
        medianLineLength: 120,
        h1Count: 0,
        skippedHeadingLevels: true,
        fontFamiliesCount: 5,
      });

      expect(findings.length).toBeGreaterThanOrEqual(5);

      const headingFinding = findings.find((f) => f.title.includes('<h1>'));
      expect(headingFinding?.severity).toBe('serious');


      const bodySizeFinding = findings.find((f) =>
        f.title.includes('Gövde metin boyutu'),
      );
      expect(bodySizeFinding?.severity).toBe('moderate');

      const fontsFinding = findings.find((f) =>
        f.title.includes('farklı yazı tipi'),
      );
      expect(fontsFinding?.severity).toBe('moderate');

    });
  });

  describe('Clean page audit', () => {
    it('scores >= 90 with no findings and expected measurements', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.goto(`${fixtureInfo.baseUrl}/clean-typography.html`, {
          waitUntil: 'load',
        });
        const result = await runTypography({ page });

        expect(result.id).toBe('typography');
        expect(result.score).toBeGreaterThanOrEqual(90);
        expect(result.findings).toEqual([]);

        const measurementsMap = Object.fromEntries(result.measurements);
        expect(measurementsMap['Gövde yazı boyutu']).toBe('16px');
        expect(measurementsMap['En küçük yazı boyutu']).toBe('16px');
        expect(measurementsMap['Başlık sırası']).toBe('Uygun');
        expect(measurementsMap['Yazı tipi sayısı']).toBe(1);
      } finally {
        await context.close();
      }
    });
  });

  describe('Bad typography audit', () => {
    it('detects small font, line-height, skipped heading and 5 fonts', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.goto(`${fixtureInfo.baseUrl}/bad-typography.html`, {
          waitUntil: 'load',
        });
        const result = await runTypography({ page });

        expect(result.id).toBe('typography');
        expect(result.score).toBeLessThan(40);
        expect(result.findings.length).toBeGreaterThanOrEqual(5);

        const measurementsMap = Object.fromEntries(result.measurements);
        expect(measurementsMap['Gövde yazı boyutu']).toBe('10px');
        expect(measurementsMap['En küçük yazı boyutu']).toBe('8px');
        expect(measurementsMap['Başlık sırası']).toBe('Hatalı');
        expect(measurementsMap['Satır uzunluğu (karakter)']).toBeGreaterThan(90);
        expect(measurementsMap['Yazı tipi sayısı']).toBeGreaterThanOrEqual(4);
      } finally {
        await context.close();
      }
    });
  });

  describe('Full analysis pipeline integration', () => {
    it('populates typography section in report', async () => {
      const allowLocalValidator = async () => true;
      const report = await runAnalysisPipeline(
        {
          id: 'test-job-typography',
          url: `${fixtureInfo.baseUrl}/clean-typography.html`,
        },
        () => {},
        undefined,
        {
          urlValidator: allowLocalValidator,
                  },
      );

      expect(report.id).toBe('test-job-typography');
      const typographySection = report.sections.find(
        (s) => s.id === 'typography',
      );
      expect(typographySection).toBeDefined();
      expect(typographySection.score).toBeGreaterThanOrEqual(90);
      expect(typographySection.measurements.length).toBe(6);
    });
  });
});
