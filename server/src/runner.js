import { createJobPage } from './browser.js';
import { overallScore, sortFindings } from './scoring.js';
import { validateAndResolveUrl, UrlValidationError } from './utils/url.js';
import { accessibilityModule } from './modules/accessibility.js';
import { navigationModule } from './modules/navigation.js';
import { typographyModule } from './modules/typography.js';
import { errorsModule } from './modules/errors.js';
import { genericModule } from './modules/generic.js';
import { performanceModule } from './modules/performance.js';
import { mobileModule } from './modules/mobile.js';
import { colorModule } from './modules/color.js';
import { formsModule } from './modules/forms.js';
import { hierarchyModule } from './modules/hierarchy.js';

export const STEP_KEYS = [
  'accessibility',
  'performance',
  'navigation',
  'typography',
  'mobile',
  'color',
  'forms',
  'hierarchy',
  'errors',
  'generic',
];

/** Navigation only runs when the user gave a target page; without one it is left out of steps and report. */
export const runsStep = (id, target) => id !== 'navigation' || Boolean(target);

// Execution order: performance first so axe and later scripts do not count as page long tasks.
export const stepModules = [
  performanceModule,
  accessibilityModule,
  navigationModule,
  typographyModule,
  mobileModule,
  colorModule,
  formsModule,
  hierarchyModule,
  errorsModule,
  genericModule,
];

/**
 * Executes analysis steps sequentially and builds the final report.
 * @param {object} job
 * @param {Function} onStepUpdate - callback: (stepId, status) => void
 * @param {Array} [modules] - optional custom modules for testing/extension
 * @param {object} [options] - { timeout, urlValidator, browserOptions }
 * @returns {Promise<object>} Report object
 */
export async function runAnalysisPipeline(
  job,
  onStepUpdate = () => {},
  modules = stepModules,
  options = {},
) {
  const urlValidator = options.urlValidator ?? validateAndResolveUrl;
  const { page, context, events, guard } = await createJobPage({
    ...options.browserOptions,
    urlValidator,
  });
  job.abort?.signal.addEventListener('abort', () => context.close().catch(() => {}));

  try {
    try {
      await page.goto(job.url, { timeout: options.timeout ?? 20000, waitUntil: 'load' });
    } catch (err) {
      if (guard.blockedUrl) {
        throw new UrlValidationError(
          'ssrf_rejected',
          'Özel veya yerel ağ adreslerine yönlendirme analiz edilemez.',
        );
      }
      throw err;
    }

    const sections = [];
    const moduleContext = {
      page,
      url: job.url,
      target: job.target ?? null,
      events,
      urlValidator,
    };

    for (const module of modules.filter((m) => runsStep(m.id, job.target))) {
      onStepUpdate(module.id, 'running');
      try {
        const result = await module.run(moduleContext);
        if (result === null) {
          onStepUpdate(module.id, 'skipped');
          continue;
        }
        sections.push({
          id: module.id,
          score: typeof result?.score === 'number' ? result.score : null,
          measurements: (result?.measurements ?? []).map(([label, value]) => [label, String(value)]),
          findings: sortFindings(result?.findings ?? []),
        });
        onStepUpdate(module.id, 'done');
      } catch {
        sections.push({ id: module.id, score: null, measurements: [], findings: [] });
        onStepUpdate(module.id, 'failed');
      }
    }

    const overall = overallScore(sections);
    if (overall === null) {
      throw Object.assign(new Error('Hiçbir modül sonuç üretemedi.'), { code: 'no_results' });
    }

    sections.sort((a, b) => STEP_KEYS.indexOf(a.id) - STEP_KEYS.indexOf(b.id));
    return {
      id: job.id,
      url: job.url,
      target: job.target ?? null,
      analyzedAt: new Date().toISOString(),
      overallScore: overall,
      sections,
    };
  } finally {
    await context.close().catch(() => {});
  }
}
