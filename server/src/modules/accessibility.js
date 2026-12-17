import AxeBuilder from '@axe-core/playwright';
import { a11yScore } from '../scoring.js';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Maps axe impact to standardized severity level.
 * @param {string|null} impact
 * @returns {'critical'|'serious'|'moderate'|'minor'}
 */
export function mapImpactToSeverity(impact) {
  switch (impact) {
    case 'critical':
      return 'critical';
    case 'serious':
      return 'serious';
    case 'moderate':
      return 'moderate';
    case 'minor':
    default:
      return 'minor';
  }
}

/**
 * Executes WCAG accessibility audit on the loaded Playwright page.
 * @param {object} context
 * @param {import('playwright').Page} context.page
 * @returns {Promise<{ id: string, score: number, measurements: Array<[string, number]>, findings: Array<object> }>}
 */
export async function runAccessibility({ page }) {
  const builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  const results = await builder.analyze();

  const passesCount = results.passes?.length ?? 0;
  const violations = results.violations ?? [];
  const incompleteCount = results.incomplete?.length ?? 0;
  const inapplicableCount = results.inapplicable?.length ?? 0;

  const totalRules =
    passesCount + violations.length + incompleteCount + inapplicableCount;
  const affectedElements = violations.reduce(
    (sum, v) => sum + (v.nodes?.length ?? 0),
    0,
  );

  const findings = violations.map((v) => ({
    severity: mapImpactToSeverity(v.impact),
    title: `${v.help} (${v.nodes?.length ?? 0})`,
    recommendation: v.description,
  }));

  const score = a11yScore(violations);

  const measurements = [
    ['Başarılı kontroller', passesCount],
    ['İhlal sayısı', violations.length],
    ['Etkilenen öğe', affectedElements],
    ['Denetlenen kural', totalRules],
  ];

  return {
    id: 'accessibility',
    score,
    measurements,
    findings,
  };
}

export const accessibilityModule = {
  id: 'accessibility',
  run: runAccessibility,
};
