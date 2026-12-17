import crypto from 'node:crypto';
import { runAnalysisPipeline, stepModules, runsStep } from './runner.js';

export class JobManager {
  /**
   * @param {object} [options]
   * @param {number} [options.maxConcurrent=2]
   * @param {number} [options.timeoutMs=60000]
   * @param {Function} [options.pipelineRunner]
   * @param {number} [options.retainMs=1800000] - finished jobs are removed after this delay
   */
  constructor(options = {}) {
    this.maxConcurrent = options.maxConcurrent ?? 2;
    this.timeoutMs = options.timeoutMs ?? 60000;
    this.pipelineRunner = options.pipelineRunner ?? runAnalysisPipeline;
    this.retainMs = options.retainMs ?? 30 * 60 * 1000;

    /** @type {Map<string, object>} */
    this.jobs = new Map();
    /** @type {string[]} */
    this.queue = [];
    this.activeCount = 0;
  }

  /**
   * Creates a new job and enqueues it.
   * @param {{ url: string, target?: string }} params
   * @returns {string} Job ID
   */
  createJob({ url, target }) {
    const id = crypto.randomUUID();
    const trimmedTarget = target?.trim() || null;
    // Keys in execution order so the loading view lists steps as they run.
    const initialSteps = Object.fromEntries(
      stepModules.filter((m) => runsStep(m.id, trimmedTarget)).map((m) => [m.id, 'waiting']),
    );

    const job = {
      id,
      url,
      target: trimmedTarget,
      status: 'running',
      steps: initialSteps,
      report: null,
      error: null,
      createdAt: new Date().toISOString(),
    };

    this.jobs.set(id, job);
    this.queue.push(id);
    this._processQueue();

    return id;
  }

  /**
   * Retrieves a job and formats it for API response.
   * @param {string} id
   * @returns {object|null}
   */
  getJob(id) {
    const job = this.jobs.get(id);
    if (!job) {
      return null;
    }

    const response = {
      status: job.status,
      steps: { ...job.steps },
    };

    if (job.status === 'done' && job.report) {
      response.report = job.report;
    }

    if (job.status === 'failed' && job.error) {
      response.error = job.error;
    }

    return response;
  }

  /**
   * Processes waiting jobs according to max concurrency limit.
   * @private
   */
  _processQueue() {
    while (this.activeCount < this.maxConcurrent && this.queue.length > 0) {
      const jobId = this.queue.shift();
      const job = this.jobs.get(jobId);

      if (!job || job.status !== 'running') {
        continue;
      }

      this.activeCount++;
      this._executeJob(job);
    }
  }

  /**
   * Executes a job with a timeout. On timeout the job fails at once and job.abort is triggered so the
   * runner closes its browser context; the slot is only released when the runner has really stopped.
   * @param {object} job
   * @private
   */
  async _executeJob(job) {
    const fail = (code, message) => {
      if (job.status !== 'running') return;
      job.status = 'failed';
      job.error = { code, message };
      for (const key of Object.keys(job.steps)) {
        if (job.steps[key] === 'waiting' || job.steps[key] === 'running') job.steps[key] = 'failed';
      }
    };

    job.abort = new AbortController();
    const timer =
      this.timeoutMs > 0
        ? setTimeout(() => {
            fail('timeout', 'Analiz zaman aşımına uğradı.');
            job.abort.abort();
          }, this.timeoutMs)
        : null;

    try {
      const report = await this.pipelineRunner(job, (stepId, stepStatus) => {
        if (job.status === 'running') job.steps[stepId] = stepStatus;
      });
      if (job.status === 'running') {
        job.status = 'done';
        job.report = report;
      }
    } catch (err) {
      fail(err.code || 'internal_error', err.message || 'Analiz sırasında bir hata oluştu.');
    } finally {
      clearTimeout(timer);
      delete job.abort;
      // The UI saves the report on its side, so finished jobs only need to live long enough to be polled.
      setTimeout(() => this.jobs.delete(job.id), this.retainMs).unref();
      this.activeCount--;
      this._processQueue();
    }
  }

  /**
   * Resets all jobs and queue state.
   */
  clear() {
    this.jobs.clear();
    this.queue = [];
    this.activeCount = 0;
  }
}

export const jobManager = new JobManager();
