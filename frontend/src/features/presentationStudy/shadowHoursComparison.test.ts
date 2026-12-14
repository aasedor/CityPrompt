import { afterEach, describe, expect, it } from 'vitest';
import { compareShadowHours, loadShadowHoursBaseline, saveShadowHoursBaseline } from './shadowHoursComparison';
import type { ShadowHoursRun } from './shadowStudySettings';

const key = 'test:shadow-baseline:student-one:project-one';
const otherStudentKey = 'test:shadow-baseline:student-two:project-one';
const otherProjectKey = 'test:shadow-baseline:student-one:project-two';
const grid = {
  minEast: -1, minNorth: -1, columns: 2, rows: 2, cellSize: 1,
  shadowMinutes: new Float32Array([0, 30, 60, NaN]), daylightMinutes: 360, windowMinutes: 360,
  sampleCount: 72, calculationMs: 10, groundSource: 'survey:example',
};
const firstStudy: ShadowHoursRun = {
  design: 'first saved proposal with a large design signature '.repeat(1000),
  settings: {
    time: { date: '2027-06-21', hour: 12 }, mode: 'hours', areaId: 'site', start: 600, end: 960, threshold: 0,
  },
  area: { id: 'site', label: 'Site boundary', coordinates: [[-114.1, 51], [-114.09, 51], [-114.09, 51.01]] },
  grid,
};
const proposal: ShadowHoursRun = {
  ...firstStudy,
  design: 'modified proposal',
  grid: { ...grid, shadowMinutes: new Float32Array([45, 60, 30, NaN]) },
};

afterEach(() => window.localStorage.removeItem(key));

describe('shadow-hours baseline comparison', () => {
  it('round-trips exact minutes in a compact snapshot scoped to the account and project', () => {
    const saved = saveShadowHoursBaseline(key, firstStudy);
    expect(saved).not.toBeNull();
    expect(loadShadowHoursBaseline(key)).toEqual(saved);
    const stored = window.localStorage.getItem(key)!;
    expect(stored.length).toBeLessThan(1000);
    expect(stored).not.toContain('first saved proposal with a large design signature');
    expect(loadShadowHoursBaseline(otherStudentKey)).toBeNull();
    expect(loadShadowHoursBaseline(otherProjectKey)).toBeNull();
  });

  it('reports the average change, area strictly above the threshold, and exact point minutes', () => {
    saveShadowHoursBaseline(key, firstStudy);
    const saved = loadShadowHoursBaseline(key)!;
    const comparison = compareShadowHours(saved, proposal, 30);
    expect(comparison).toMatchObject({
      status: 'ready', averageChangeMinutes: 15, baselineAreaM2: 1, proposalAreaM2: 2,
    });
    if (comparison.status !== 'ready') throw new Error('Expected comparable studies');
    expect(comparison.point({ row: 0, column: 1 })).toEqual({ before: 30, after: 60 });
    expect(comparison.point({ row: 1, column: 1 })).toBeNull();
    expect(comparison.point({ row: 1, column: -1 })).toBeNull();
  });

  it('requires the same study date, time window and geographic area', () => {
    const baseline = saveShadowHoursBaseline(key, firstStudy)!;
    for (const changed of [
      { ...proposal, settings: { ...proposal.settings, time: { date: '2027-12-21', hour: 12 } } },
      { ...proposal, settings: { ...proposal.settings, start: 615 } },
      { ...proposal, area: { ...proposal.area, id: 'park' } },
      { ...proposal, area: { ...proposal.area, coordinates: [[-114.1, 51], [-114.08, 51], [-114.08, 51.01]] as const } },
    ]) {
      expect(compareShadowHours(baseline, changed, 30)).toEqual({ status: 'settings' });
    }
  });

  it('requires a known and identical ground source', () => {
    const baseline = saveShadowHoursBaseline(key, firstStudy)!;
    for (const groundSource of [undefined, 'design-datum', 'survey:different-field']) {
      const changedGrid = { ...proposal.grid, groundSource };
      expect(compareShadowHours(baseline, { ...proposal, grid: changedGrid }, 30)).toEqual({ status: 'ground' });
    }
    const legacyGrid = { ...firstStudy.grid, groundSource: undefined };
    expect(saveShadowHoursBaseline(otherStudentKey, { ...firstStudy, grid: legacyGrid })).toBeNull();
  });

  it('requires aligned grids and the same mask', () => {
    const baseline = saveShadowHoursBaseline(key, firstStudy)!;
    for (const grid of [
      { ...proposal.grid, minEast: -0.5 },
      { ...proposal.grid, cellSize: 2 },
      { ...proposal.grid, shadowMinutes: new Float32Array([45, NaN, 30, 10]) },
    ]) {
      expect(compareShadowHours(baseline, { ...proposal, grid }, 30)).toEqual({ status: 'grid' });
    }
  });

  it('ignores malformed, truncated, and oversized stored snapshots', () => {
    saveShadowHoursBaseline(key, firstStudy);
    const record = JSON.parse(window.localStorage.getItem(key)!);
    for (const invalid of [
      '{broken',
      JSON.stringify({ ...record, minutes: '///=' }),
      JSON.stringify({ ...record, grid: { ...record.grid, columns: 120_001 } }),
      JSON.stringify({ ...record, minutes: 'A'.repeat(324_097) }),
    ]) {
      window.localStorage.setItem(key, invalid);
      expect(loadShadowHoursBaseline(key)).toBeNull();
    }
  });
});
