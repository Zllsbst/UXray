import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  runAccessibility,
  mapImpactToSeverity,
} from '../src/modules/accessibility.js';
import { createJobPage, closeBrowser } from '../src/browser.js';
import { createFixtureServer } from './fixtures/server.js';

describe('Accessibility Module', () => {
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

  describe('mapImpactToSeverity', () => {
    it('maps axe impacts to severity keys', () => {
      expect(mapImpactToSeverity('critical')).toBe('critical');
      expect(mapImpactToSeverity('serious')).toBe('serious');
      expect(mapImpactToSeverity('moderate')).toBe('moderate');
      expect(mapImpactToSeverity('minor')).toBe('minor');
      expect(mapImpactToSeverity(null)).toBe('minor');
      expect(mapImpactToSeverity(undefined)).toBe('minor');
      expect(mapImpactToSeverity('other')).toBe('minor');
    });
  });

  describe('Clean page audit', () => {
    it('returns score 100, empty findings, and positive check measurements on clean fixture', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.goto(`${fixtureInfo.baseUrl}/clean-a11y.html`);
        const result = await runAccessibility({ page });

        expect(result.id).toBe('accessibility');
        expect(result.score).toBe(100);
        expect(result.findings).toEqual([]);

        const measurementsMap = Object.fromEntries(result.measurements);
        expect(measurementsMap['Başarılı kontroller']).toBeGreaterThan(0);
        expect(measurementsMap['İhlal sayısı']).toBe(0);
        expect(measurementsMap['Etkilenen öğe']).toBe(0);
        expect(measurementsMap['Denetlenen kural']).toBeGreaterThan(0);
      } finally {
        await context.close();
      }
    });
  });

  describe('Violations page audit', () => {
    it('detects low contrast, missing alt, missing label, and missing lang with score < 100', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.goto(`${fixtureInfo.baseUrl}/a11y-violations.html`);
        const result = await runAccessibility({ page });

        expect(result.id).toBe('accessibility');
        expect(result.score).toBeLessThan(100);
        expect(result.findings.length).toBeGreaterThanOrEqual(4);

        // Verify each required violation was detected
        const findingTitles = result.findings.map((f) => f.title);
        const findingRecs = result.findings.map((f) => f.recommendation);
        const allText = [...findingTitles, ...findingRecs].join(' ').toLowerCase();

        // Color contrast
        expect(allText).toMatch(/contrast/);

        // Image alt
        expect(allText).toMatch(/alt|alternative/);

        // Form label
        expect(allText).toMatch(/label/);

        // HTML lang
        expect(allText).toMatch(/lang/);

        // Check node count in parentheses format: e.g. "Images must have alternate text (1)"
        for (const finding of result.findings) {
          expect(finding.title).toMatch(/\(\d+\)$/);
          expect(typeof finding.recommendation).toBe('string');
          expect(['critical', 'serious', 'moderate', 'minor']).toContain(
            finding.severity,
          );
        }

        const measurementsMap = Object.fromEntries(result.measurements);
        expect(measurementsMap['İhlal sayısı']).toBe(result.findings.length);
        expect(measurementsMap['Etkilenen öğe']).toBeGreaterThanOrEqual(4);
        expect(measurementsMap['Denetlenen kural']).toBeGreaterThan(0);
      } finally {
        await context.close();
      }
    });
  });
});
