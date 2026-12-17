import { describe, it, expect, beforeEach } from 'vitest';
import { buildApp } from '../src/app.js';
import { JobManager } from '../src/jobs.js';
import { STEP_KEYS } from '../src/runner.js';

describe('Analyze API Endpoints', () => {
  let manager;
  let app;

  beforeEach(() => {
    manager = new JobManager({
      pipelineRunner: async (job, onStepUpdate) => {
        for (const step of STEP_KEYS) {
          onStepUpdate(step, 'running');
          onStepUpdate(step, 'done');
        }
        return {
          id: job.id,
          url: job.url,
          target: job.target ?? null,
          analyzedAt: new Date().toISOString(),
          overallScore: 100,
          sections: [
            { id: 'accessibility', score: 100, measurements: [], findings: [] },
            { id: 'navigation', score: 100, measurements: [], findings: [] },
            { id: 'typography', score: 100, measurements: [], findings: [] },
            { id: 'errors', score: 100, measurements: [], findings: [] },
            { id: 'generic', score: 100, measurements: [], findings: [] },
          ],
        };
      },
    });
    app = buildApp({ jobManager: manager });
  });

  describe('POST /api/analyze', () => {
    it('returns 202 with job id for valid URL and target', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/analyze',
        payload: {
          url: 'http://93.184.216.34/',
          target: 'contact',
        },
      });

      expect(response.statusCode).toBe(202);
      const json = response.json();
      expect(json).toHaveProperty('id');
      expect(typeof json.id).toBe('string');
    });

    it('returns 400 for missing or invalid URL', async () => {
      const response1 = await app.inject({
        method: 'POST',
        url: '/api/analyze',
        payload: {
          url: '',
        },
      });

      expect(response1.statusCode).toBe(400);
      expect(response1.json()).toEqual({
        error: 'invalid_url',
        message: 'Geçerli bir http veya https adresi girin.',
      });

      const response2 = await app.inject({
        method: 'POST',
        url: '/api/analyze',
        payload: {
          url: 'invalid-protocol://example.com',
        },
      });

      expect(response2.statusCode).toBe(400);
      expect(response2.json()).toEqual({
        error: 'invalid_url',
        message: 'Geçerli bir http veya https adresi girin.',
      });
    });

    it('returns 400 with ssrf_rejected for private/local IP and hostname', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/analyze',
        payload: {
          url: 'http://127.0.0.1:8080',
        },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: 'ssrf_rejected',
        message: 'Özel veya yerel ağ adresleri analiz edilemez.',
      });
    });
  });

  describe('GET /api/analyze/:id', () => {
    it('returns 404 for unknown job ID', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/analyze/unknown-id-1234',
      });

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({
        error: 'not_found',
        message: 'Analiz kaydı bulunamadı.',
      });
    });

    it('returns 200 with job steps and completes report matching DESIGN.md contract', async () => {
      const postResponse = await app.inject({
        method: 'POST',
        url: '/api/analyze',
        payload: {
          url: 'http://93.184.216.34/',
          target: 'about',
        },
      });

      const { id } = postResponse.json();

      // Wait for mock pipeline runner to finish
      await new Promise((r) => setTimeout(r, 20));

      const getResponse = await app.inject({
        method: 'GET',
        url: `/api/analyze/${id}`,
      });

      expect(getResponse.statusCode).toBe(200);
      const data = getResponse.json();

      expect(data.status).toBe('done');
      expect(data.steps).toEqual(Object.fromEntries(STEP_KEYS.map((k) => [k, 'done'])));

      expect(data.report).toBeDefined();
      expect(data.report.id).toBe(id);
      expect(data.report.url).toBe('http://93.184.216.34/');
      expect(data.report.target).toBe('about');
      expect(typeof data.report.analyzedAt).toBe('string');
      expect(data.report.overallScore).toBe(100);
      expect(data.report.sections).toHaveLength(5);

      const sectionIds = data.report.sections.map((s) => s.id);
      expect(sectionIds).toEqual([
        'accessibility',
        'navigation',
        'typography',
        'errors',
        'generic',
      ]);
    });
  });
});
