import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  runGeneric,
  normalizeGenericSignals,
  buildGenericFindings,
} from '../src/modules/generic.js';
import { createJobPage, closeBrowser } from '../src/browser.js';
import { runAnalysisPipeline } from '../src/runner.js';
import { overallScore } from '../src/scoring.js';
import { createFixtureServer } from './fixtures/server.js';

describe('Generic Module', () => {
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

  describe('Signal normalization and findings', () => {
    it('normalizes signals accurately and creates minor informational findings', () => {
      const raw = {
        gradientCount: 2,
        hasPurpleBlueGradient: true,
        hasGradientText: true,
        hoverTransformRulesCount: 2,
        glassmorphismCount: 1,
        blurredBlobsCount: 1,
        highRadiusCount: 5,
        highRadiusShare: 25,
        emojiCount: 3,
        buzzwordCount: 4,
        hasBannedFont: true,
        emDashCount: 2,
        coloredBorderCardsCount: 2,
      };

      const norm = normalizeGenericSignals(raw);
      expect(norm.gradientBackgrounds).toBe(1);
      expect(norm.hoverTransformRules).toBe(1);
      expect(norm.glassmorphism).toBe(0.5);
      expect(norm.blurredBlobs).toBe(0.5);
      expect(norm.highBorderRadiusShare).toBe(1);
      expect(norm.emojisInHeadingsButtons).toBe(1);
      expect(norm.buzzwords).toBe(1);
      expect(norm.bannedFonts).toBe(1);
      expect(norm.emDashes).toBe(1);
      expect(norm.coloredBorderCards).toBe(1);

      const findings = buildGenericFindings(raw, norm);
      expect(findings.length).toBe(10);
      for (const finding of findings) {
        expect(finding.severity).toBe('minor');
        expect(typeof finding.title).toBe('string');
        expect(typeof finding.recommendation).toBe('string');
        // Neutral recommendation without accusing AI
        expect(finding.recommendation.toLowerCase()).not.toContain('ai');
        expect(finding.recommendation.toLowerCase()).not.toContain('yapay zeka');
      }
    });

    it('returns empty findings for zero signals', () => {
      const raw = {
        gradientCount: 0,
        hasPurpleBlueGradient: false,
        hasGradientText: false,
        hoverTransformRulesCount: 0,
        glassmorphismCount: 0,
        blurredBlobsCount: 0,
        highRadiusCount: 0,
        highRadiusShare: 0,
        emojiCount: 0,
        buzzwordCount: 0,
        hasBannedFont: false,
        emDashCount: 0,
        coloredBorderCardsCount: 0,
      };
      const norm = normalizeGenericSignals(raw);
      const findings = buildGenericFindings(raw, norm);
      expect(findings).toEqual([]);
    });
  });

  describe('Signal extraction details', () => {
    it('counts Turkish buzzwords on word boundaries and flags purple-blue gradients only in hue 240-290', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.setContent(`
          <h1 style="background-image: linear-gradient(90deg, rgb(120, 60, 220), rgb(40, 40, 230))">Güçlü ve kesintisiz</h1>
          <p>Güçlüdür kelimesi sayılmaz.</p>
          <div style="background-image: linear-gradient(red, orange); height: 10px"></div>`);
        const result = await runGeneric({ page });
        const m = Object.fromEntries(result.measurements);
        expect(m['Pazarlama anahtar kelimeleri']).toBe(2);
        expect(m['Gradyan arka planlar']).toBe(2);
        expect(result.measurements.flat().join(' ')).not.toContain('\u2014');
      } finally {
        await context.close();
      }
    });
  });

  describe('Template-like page audit', () => {
    it('scores clearly high on template fixture with multiple signals detected', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.goto(`${fixtureInfo.baseUrl}/template.html`, {
          waitUntil: 'load',
        });
        const result = await runGeneric({ page });

        expect(result.id).toBe('generic');
        // Higher = more template-like (should be high, >= 70)
        expect(result.score).toBeGreaterThanOrEqual(70);
        expect(result.findings.length).toBeGreaterThanOrEqual(6);

        const measurementsMap = Object.fromEntries(result.measurements);
        expect(measurementsMap['Gradyan arka planlar']).toBeGreaterThanOrEqual(1);
        expect(measurementsMap['Bulanık cam efekti']).toBeGreaterThanOrEqual(1);
        expect(measurementsMap['Bulanık dekoratif öğeler']).toBeGreaterThanOrEqual(1);
        expect(measurementsMap['Başlık/butonda emoji']).toBeGreaterThanOrEqual(1);
        expect(measurementsMap['Pazarlama anahtar kelimeleri']).toBeGreaterThanOrEqual(3);
        expect(measurementsMap['Şablon yazı tipleri (Inter / Space Grotesk)']).toBe('Var');
        expect(measurementsMap['Uzun tire (em dash)']).toBeGreaterThanOrEqual(1);
        expect(measurementsMap['Renkli kenarlık kartları']).toBeGreaterThanOrEqual(1);
      } finally {
        await context.close();
      }
    });
  });

  describe('Plain page audit', () => {
    it('scores near 0 on plain fixture without template signals', async () => {
      const { page, context } = await createJobPage();
      try {
        await page.goto(`${fixtureInfo.baseUrl}/plain.html`, {
          waitUntil: 'load',
        });
        const result = await runGeneric({ page });

        expect(result.id).toBe('generic');
        // Plain page should score <= 10
        expect(result.score).toBeLessThanOrEqual(10);
        expect(result.findings.length).toBe(0);

        const measurementsMap = Object.fromEntries(result.measurements);
        expect(measurementsMap['Gradyan arka planlar']).toBe(0);
        expect(measurementsMap[':hover dönüşüm kuralları']).toBe(0);
        expect(measurementsMap['Bulanık cam efekti']).toBe(0);
        expect(measurementsMap['Bulanık dekoratif öğeler']).toBe(0);
        expect(measurementsMap['Başlık/butonda emoji']).toBe(0);
        expect(measurementsMap['Pazarlama anahtar kelimeleri']).toBe(0);
        expect(measurementsMap['Şablon yazı tipleri (Inter / Space Grotesk)']).toBe('Yok');
        expect(measurementsMap['Uzun tire (em dash)']).toBe(0);
        expect(measurementsMap['Renkli kenarlık kartları']).toBe(0);
      } finally {
        await context.close();
      }
    });
  });

  describe('Full analysis pipeline integration', () => {
    it('populates generic section in report and excludes it from overallScore', async () => {
      const allowLocalValidator = async () => true;
      const report = await runAnalysisPipeline(
        {
          id: 'test-job-generic',
          url: `${fixtureInfo.baseUrl}/template.html`,
        },
        () => {},
        undefined,
        {
          urlValidator: allowLocalValidator,
        },
      );

      expect(report.id).toBe('test-job-generic');
      const genericSection = report.sections.find((s) => s.id === 'generic');
      expect(genericSection).toBeDefined();
      expect(genericSection.score).toBeGreaterThanOrEqual(70);
      expect(genericSection.measurements.length).toBe(10);

      // Verify that generic section does not distort overallScore calculation
      const withoutGeneric = report.sections.filter((s) => s.id !== 'generic');
      expect(report.overallScore).toBe(overallScore(withoutGeneric));
    });
  });
});
