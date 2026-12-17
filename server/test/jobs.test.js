import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { JobManager } from '../src/jobs.js';
import { runAnalysisPipeline, STEP_KEYS } from '../src/runner.js';
import { closeBrowser } from '../src/browser.js';
import { createFixtureServer } from './fixtures/server.js';

describe('JobManager & Runner', () => {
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

  describe('runAnalysisPipeline', () => {
    it('executes steps sequentially and returns report with default scores', async () => {
      const stepEvents = [];
      const job = {
        id: 'test-job-1',
        url: fixtureInfo.url,
        target: 'contact',
      };

      const report = await runAnalysisPipeline(
        job,
        (stepId, status) => {
          stepEvents.push({ stepId, status });
        },
        undefined,
        { urlValidator: async () => true },
      );

      expect(report.id).toBe('test-job-1');
      expect(report.url).toBe(fixtureInfo.url);
      expect(report.target).toBe('contact');
      expect(report.overallScore).toBeGreaterThanOrEqual(60);
      // simple.html has no form, so the forms step is skipped and has no section.
      expect(stepEvents).toContainEqual({ stepId: 'forms', status: 'skipped' });
      expect(report.sections.map((s) => s.id)).toEqual(STEP_KEYS.filter((k) => k !== 'forms'));
      expect(stepEvents.filter((e) => e.status === 'running')).toHaveLength(STEP_KEYS.length);
      expect(stepEvents.filter((e) => e.status === 'done')).toHaveLength(STEP_KEYS.length - 1);
    });

    it('handles module failure cleanly with score: null without crashing pipeline', async () => {
      const customModules = [
        {
          id: 'accessibility',
          async run() {
            return { id: 'accessibility', score: 80, measurements: [], findings: [] };
          },
        },
        {
          id: 'navigation',
          async run() {
            throw new Error('Module failed');
          },
        },
        {
          id: 'generic',
          async run() {
            return { id: 'generic', score: 90, measurements: [], findings: [] };
          },
        },
      ];

      const stepEvents = [];
      const job = { id: 'test-job-2', url: fixtureInfo.url, target: 'contact' };

      const report = await runAnalysisPipeline(
        job,
        (stepId, status) => {
          stepEvents.push({ stepId, status });
        },
        customModules,
        { urlValidator: async () => true },
      );

      expect(report.overallScore).toBe(80); // Excludes failed nav & generic
      expect(report.sections[1]).toEqual({
        id: 'navigation',
        score: null,
        measurements: [],
        findings: [],
      });
      expect(stepEvents).toContainEqual({ stepId: 'navigation', status: 'failed' });
    });
  });

  describe('JobManager', () => {
    it('creates and tracks job lifecycle', async () => {
      const manager = new JobManager({
        pipelineRunner: (job, onStepUpdate) =>
          runAnalysisPipeline(job, onStepUpdate, undefined, {
            urlValidator: async () => true,
          }),
      });

      const id = manager.createJob({
        url: fixtureInfo.url,
        target: 'about',
      });

      expect(typeof id).toBe('string');

      // Wait for pipeline to finish
      for (let i = 0; i < 50; i++) {
        const job = manager.getJob(id);
        if (job && job.status === 'done') break;
        await new Promise((r) => setTimeout(r, 50));
      }

      const status = manager.getJob(id);
      expect(status.status).toBe('done');
      expect(status.steps.accessibility).toBe('done');
      expect(status.report.overallScore).toBeGreaterThanOrEqual(60);
    });

    it('returns null for non-existent job', () => {
      const manager = new JobManager();
      expect(manager.getJob('non-existent')).toBeNull();
    });

    it('respects concurrency limit of 2 and queues subsequent jobs', async () => {
      let resolveStep1;
      let resolveStep2;
      let resolveStep3;

      const customRunner = async (job) => {
        if (job.url === 'https://example.com/1') {
          await new Promise((r) => {
            resolveStep1 = r;
          });
        } else if (job.url === 'https://example.com/2') {
          await new Promise((r) => {
            resolveStep2 = r;
          });
        } else if (job.url === 'https://example.com/3') {
          await new Promise((r) => {
            resolveStep3 = r;
          });
        }
        return {
          id: job.id,
          url: job.url,
          analyzedAt: new Date().toISOString(),
          overallScore: 100,
          sections: [],
        };
      };

      const manager = new JobManager({
        maxConcurrent: 2,
        pipelineRunner: customRunner,
      });

      const id1 = manager.createJob({ url: 'https://example.com/1' });
      const id2 = manager.createJob({ url: 'https://example.com/2' });
      const id3 = manager.createJob({ url: 'https://example.com/3' });

      expect(manager.activeCount).toBe(2);
      expect(manager.queue).toEqual([id3]);

      // Complete job-1
      resolveStep1();
      await new Promise((r) => setTimeout(r, 10));

      expect(manager.getJob(id1).status).toBe('done');
      expect(manager.activeCount).toBe(2); // job-3 picked up
      expect(manager.queue).toHaveLength(0);

      // Complete job-2 and job-3
      resolveStep2();
      resolveStep3();
      await new Promise((r) => setTimeout(r, 10));

      expect(manager.getJob(id2).status).toBe('done');
      expect(manager.getJob(id3).status).toBe('done');
      expect(manager.activeCount).toBe(0);
    });

    it('handles job timeout', async () => {
      const slowRunner = async () => {
        await new Promise((r) => setTimeout(r, 100));
        return {};
      };

      const manager = new JobManager({
        timeoutMs: 30, // 30ms timeout for test
        pipelineRunner: slowRunner,
      });

      const id = manager.createJob({ url: 'https://example.com' });
      await new Promise((r) => setTimeout(r, 60));

      const job = manager.getJob(id);
      expect(job.status).toBe('failed');
      expect(job.error).toEqual({
        code: 'timeout',
        message: 'Analiz zaman aşımına uğradı.',
      });
    });

    it('on timeout aborts the runner, fails unfinished steps and keeps the slot until the runner stops', async () => {
      let stopped = false;
      const hangingRunner = (job, onStepUpdate) =>
        new Promise((_, reject) => {
          onStepUpdate('accessibility', 'done');
          onStepUpdate('navigation', 'running');
          job.abort.signal.addEventListener('abort', () =>
            setTimeout(() => {
              stopped = true;
              reject(new Error('aborted'));
            }, 20),
          );
        });

      const manager = new JobManager({ timeoutMs: 20, maxConcurrent: 1, pipelineRunner: hangingRunner });
      const id1 = manager.createJob({ url: 'https://example.com/1' });
      const id2 = manager.createJob({ url: 'https://example.com/2' });
      await new Promise((r) => setTimeout(r, 30));

      const job1 = manager.getJob(id1);
      expect(job1.status).toBe('failed');
      expect(job1.error.code).toBe('timeout');
      expect(job1.steps).toMatchObject({ accessibility: 'done', navigation: 'failed', generic: 'failed' });
      expect(stopped).toBe(false);
      expect(manager.activeCount).toBe(1);
      expect(manager.queue).toEqual([id2]);

      await new Promise((r) => setTimeout(r, 30));
      expect(stopped).toBe(true);
      expect(manager.queue).toEqual([]);
    });

    it('removes finished jobs after retainMs', async () => {
      const manager = new JobManager({ retainMs: 10, pipelineRunner: async () => ({ sections: [] }) });
      const id = manager.createJob({ url: 'https://example.com' });
      await new Promise((r) => setTimeout(r, 5));
      expect(manager.getJob(id).status).toBe('done');
      await new Promise((r) => setTimeout(r, 30));
      expect(manager.getJob(id)).toBeNull();
    });
  });
});
