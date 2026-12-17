import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app.js';

describe('GET /api/health', () => {
  it('returns 200 with { status: "ok" }', async () => {
    const app = buildApp();
    const response = await app.inject({
      method: 'GET',
      url: '/api/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });
});

describe('GET /api/criteria', () => {
  it('serves the same weights and rules the score functions use', async () => {
    const { buildApp } = await import('../src/app.js');
    const { OVERALL_WEIGHTS, RULES, mobileScore, a11yScore } = await import('../src/scoring.js');
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/api/criteria' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.weights).toEqual(OVERALL_WEIGHTS);
    expect(body.rules).toEqual(RULES);
    expect(body.generic.every((g) => g.label && g.weight > 0)).toBe(true);
    // Each module listed in the weights has rules, and the rule numbers drive the score.
    for (const id of Object.keys(OVERALL_WEIGHTS)) expect(body.rules[id].length).toBeGreaterThan(0);
    const zoom = body.rules.mobile.find((r) => r.key === 'zoomBlocked').penalty;
    expect(
      mobileScore({ hasViewport: true, deviceWidth: true, zoomBlocked: true, hasOverflow: false, crowdedTargets: 0, smallTargets: 0 }),
    ).toBe(100 - zoom);
    expect(a11yScore([{ impact: 'critical' }])).toBe(100 - body.rules.accessibility[0].each);
    await app.close();
  });
});
