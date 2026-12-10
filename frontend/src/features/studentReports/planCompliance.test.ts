import { describe, expect, it } from 'vitest';
import { checkPlanCompliance, type ComplianceResult } from './planCompliance';
import type { ReportMetric } from './studentReportsApi';

const m = (key: string, value: number | null, extra: Partial<ReportMetric> = {}): ReportMetric =>
  ({ key, label: key, value, unit: '', derivation: '', confidence: 0.7, ...extra });

const rows = (designation: string, metrics: ReportMetric[]) => {
  const result = checkPlanCompliance(designation, metrics);
  if ('error' in result) throw new Error(result.error);
  return Object.fromEntries((result as ComplianceResult).rows.map(row => [row.topic, row]));
};

describe('checkPlanCompliance', () => {
  it('compares height and density with a fixed-height district', () => {
    const r = rows('M-C1', [m('tallest_building_m', 16.2), m('units_per_hectare', 120)]);
    expect(r['Building height']).toMatchObject({ plan: '16.2 m', limit: '14 m maximum', status: 'over', section: '594' });
    expect(r['Density']).toMatchObject({ limit: '148 units/ha maximum', status: 'within', section: '590' });
    expect(r['Building height'].sourceUrl).toMatch(/online-land-use-bylaw/);
  });

  it('uses the map modifiers for a mapped-height district and asks for h when it is missing', () => {
    expect(rows('MU-1 f3.0 h20', [m('tallest_building_m', 18), m('floor_area_ratio', 3.4)])).toMatchObject({
      'Building height': { limit: '20 m maximum', status: 'within' },
      'Floor area ratio': { limit: '3 maximum', status: 'over' },
    });
    expect(rows('MU-1', [m('tallest_building_m', 18)])['Building height']).toMatchObject({ status: 'not-set', limit: 'Set on the map' });
  });

  it('treats a range that crosses the limit as depending on the estimate', () => {
    const r = rows('R-CG', [m('planning_units_per_hectare', 60, { upper_value: 90 })]);
    expect(r['Density']).toMatchObject({ plan: '60–90 units/ha', status: 'may-exceed' });
  });

  it('checks a minimum density and a base FAR', () => {
    const r = rows('M-H1', [m('units_per_hectare', 120), m('floor_area_ratio', 3.2)]);
    expect(r['Minimum density']).toMatchObject({ limit: '150 units/ha minimum', status: 'below' });
    expect(r['Floor area ratio']).toMatchObject({ status: 'within' });
    expect(rows('CC-X', [m('floor_area_ratio', 4)])['Floor area ratio'].limit).toBe('5 base maximum');
  });

  it('never reads a missing or incomplete measurement as within the limit', () => {
    expect(rows('M-C1', [])['Building height'].status).toBe('unknown');
    const incomplete = m('tallest_building_m', 12, { label: 'Tallest measured building (incomplete)' });
    expect(rows('M-C1', [incomplete])['Building height'].status).toBe('unknown');
    expect(rows('M-C1', [m('tallest_building_m', null)])['Building height'].plan).toBe('Not measured');
  });

  it('reports no maximum for an unlimited district', () => {
    expect(rows('CC-X', [m('tallest_building_m', 120)])['Building height'].status).toBe('no-limit');
  });

  it('rejects Direct Control and unknown designations', () => {
    expect(checkPlanCompliance('DC 50Z2001', [])).toHaveProperty('error');
    expect(checkPlanCompliance('XYZ', [])).toHaveProperty('error');
  });
});
