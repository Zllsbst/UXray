import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { JobManager } from '../src/jobs.js';
import { runAnalysisPipeline, STEP_KEYS } from '../src/runner.js';
import { OVERALL_WEIGHTS } from '../src/scoring.js';
import { closeBrowser } from '../src/browser.js';
import { createFixtureServer } from './fixtures/server.js';

const allowFixture = async (url) => ({ url: new URL(url).toString(), parsed: new URL(url) });

describe('End-to-end analysis through the API', () => {
  let fixtureServer;
  let fixtureInfo;
  let app;

  beforeAll(async () => {
    fixtureServer = createFixtureServer();
    fixtureInfo = await fixtureServer.start();
    const jobManager = new JobManager({
      pipelineRunner: (job, onStepUpdate) =>
        runAnalysisPipeline(job, onStepUpdate, undefined, { urlValidator: allowFixture }),
    });
    app = buildApp({ jobManager, urlValidator: allowFixture });
  });

  afterAll(async () => {
    await app.close();
    await fixtureServer.stop();
    await closeBrowser();
  });

  it('POST, poll until done, and return a report matching the contract and weighted formula', async () => {
    const post = await app.inject({
      method: 'POST',
      url: '/api/analyze',
      payload: { url: `${fixtureInfo.baseUrl}/nav-home.html`, target: 'iletişim' },
    });
    expect(post.statusCode).toBe(202);
    const { id } = post.json();

    let data;
    for (let i = 0; i < 100; i++) {
      data = (await app.inject({ method: 'GET', url: `/api/analyze/${id}` })).json();
      if (data.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 200));
    }

    expect(data.status).toBe('done');
    const ran = STEP_KEYS.filter((k) => data.steps[k] === 'done');
    expect(Object.values(data.steps).every((s) => s === 'done' || s === 'skipped')).toBe(true);

    const { report } = data;
    expect(Object.keys(report)).toEqual(['id', 'url', 'target', 'analyzedAt', 'overallScore', 'sections']);
    expect(new Date(report.analyzedAt).toISOString()).toBe(report.analyzedAt);
    expect(report.sections.map((s) => s.id)).toEqual(ran);

    for (const section of report.sections) {
      expect(section.score).toBeGreaterThanOrEqual(0);
      expect(section.score).toBeLessThanOrEqual(100);
      expect(section.measurements.length).toBeGreaterThan(0);
      for (const [label, value] of section.measurements) {
        expect(typeof label).toBe('string');
        expect(typeof value).toBe('string');
      }
      for (const finding of section.findings) {
        expect(Object.keys(finding).sort()).toEqual(['recommendation', 'severity', 'title']);
      }
    }

    const weighted = report.sections.filter((s) => OVERALL_WEIGHTS[s.id]);
    const expected = Math.round(
      weighted.reduce((sum, s) => sum + s.score * OVERALL_WEIGHTS[s.id], 0) /
        weighted.reduce((sum, s) => sum + OVERALL_WEIGHTS[s.id], 0),
    );
    expect(report.overallScore).toBe(expected);
    expect(report.sections.find((s) => s.id === 'navigation').score).toBe(100);
  });

  it('leaves navigation out of steps and report when no target is given', async () => {
    const { id } = (
      await app.inject({ method: 'POST', url: '/api/analyze', payload: { url: fixtureInfo.url } })
    ).json();
    let data;
    for (let i = 0; i < 100; i++) {
      data = (await app.inject({ method: 'GET', url: `/api/analyze/${id}` })).json();
      if (data.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(data.status).toBe('done');
    expect(Object.keys(data.steps)).not.toContain('navigation');
    expect(data.report.sections.map((s) => s.id)).toEqual(
      STEP_KEYS.filter((k) => data.steps[k] === 'done'),
    );
    const weighted = data.report.sections.filter((s) => OVERALL_WEIGHTS[s.id]);
    expect(data.report.overallScore).toBe(
      Math.round(
        weighted.reduce((sum, s) => sum + s.score * OVERALL_WEIGHTS[s.id], 0) /
          weighted.reduce((sum, s) => sum + OVERALL_WEIGHTS[s.id], 0),
      ),
    );
  });

  it('fails the job with no_results when every module fails', async () => {
    const failing = STEP_KEYS.map((id) => ({ id, run: async () => { throw new Error('x'); } }));
    const jobManager = new JobManager({
      pipelineRunner: (job, onStepUpdate) =>
        runAnalysisPipeline(job, onStepUpdate, failing, { urlValidator: allowFixture }),
    });
    const id = jobManager.createJob({ url: fixtureInfo.url });
    for (let i = 0; i < 50 && jobManager.getJob(id).status === 'running'; i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    const job = jobManager.getJob(id);
    expect(job.status).toBe('failed');
    expect(job.error.code).toBe('no_results');
    expect(Object.values(job.steps).every((s) => s === 'failed')).toBe(true);
  });
});
