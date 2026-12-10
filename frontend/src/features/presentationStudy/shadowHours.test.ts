import { describe, expect, it } from 'vitest';
import { calculateShadowHours, type ShadowHoursInput } from './shadowHours';

const study: ShadowHoursInput = {
  triangles: new Float32Array(),
  area: [[0, 0], [2, 0], [2, 2], [0, 2]],
  date: '2027-12-21',
  latitude: 51.04,
  longitude: -114.07,
  start: 13 * 60,
  end: 13 * 60 + 37,
};

describe('shadow duration', () => {
  it('adds the blocked intervals at each center, including the partial last interval', () => {
    const roof = [
      1, -7, 2, 1.6, -7, 2, 1.6, -6.5, 2,
      1, -7, 2, 1.6, -6.5, 2, 1, -6.5, 2,
    ];
    // Other roofs are north of the grid. Only the roof outside the south edge blocks the sun.
    const distantRoofs = Array.from({ length: 12 }, (_, i) =>
      roof.map((coordinate, axis) => axis % 3 === 1 ? coordinate + 30 + 10 * i : coordinate),
    ).flat();
    const progress: number[] = [];
    const result = calculateShadowHours({
      ...study,
      start: 13 * 60 + 2,
      end: 13 * 60 + 39,
      triangles: new Float32Array([...roof, ...distantRoofs]),
      area: [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2], [0, 0]],
    }, (fraction) => progress.push(fraction));

    // At z=2 the rays move 0.98, 0.52 and 0.07 m east, and about 7.2 m south.
    // The southwest center hits at 13:02 and 13:17. The southeast hits at 13:32.
    expect(result).toMatchObject({
      minEast: 0, minNorth: 0, columns: 2, rows: 2, cellSize: 1,
      sampleCount: 3, windowMinutes: 37, daylightMinutes: 37,
    });
    expect([...result.shadowMinutes]).toEqual([30, 7, 0, NaN]);
    expect(progress[0]).toBe(0);
    expect(progress[progress.length - 1]).toBe(1);
    expect(progress.every((value, index) => index === 0 || value >= progress[index - 1])).toBe(true);
  });

  it('excludes intervals that start below the model horizon from sunlight and shade', () => {
    const result = calculateShadowHours({
      ...study, start: 17 * 60 + 15, end: 17 * 60 + 53,
    });
    // 17:15 is above the horizon, 17:30 and 17:45 are below it.
    expect(result).toMatchObject({ sampleCount: 3, windowMinutes: 38, daylightMinutes: 15 });
    expect([...result.shadowMinutes]).toEqual([0, 0, 0, 0]);
  });

  it('preserves one-metre cells for a typical project', () => {
    const result = calculateShadowHours({
      ...study,
      area: [[0, 0], [200, 0], [200, 200], [0, 200]],
    });
    expect(result).toMatchObject({ cellSize: 1, columns: 200, rows: 200 });
  });

  it('bounds the number of cells for both large and narrow study areas', () => {
    for (const [east, north] of [[5000, 2000], [300_000, 0.4]]) {
      const result = calculateShadowHours({
        ...study,
        area: [[0, 0], [east, 0], [east, north], [0, north]],
      });
      expect(result.cellSize).toBeGreaterThan(1);
      expect(result.shadowMinutes.length).toBe(result.columns * result.rows);
      expect(result.shadowMinutes.length).toBeLessThanOrEqual(120_000);
      expect(result.shadowMinutes.some((minutes) => minutes === 0)).toBe(true);
    }
  });

  it.each([
    [-1, 10],
    [600, 600],
    [600, 599],
    [600, 1441],
    [600.5, 620],
  ])('rejects an invalid interval from %s to %s minutes', (start, end) => {
    expect(() => calculateShadowHours({ ...study, start, end })).toThrow(/interval/i);
  });

  it.each<ShadowHoursInput['area']>([
    [],
    [[0, 0], [1, 1], [2, 2]],
    [[0, 0], [NaN, 1], [2, 0]],
    [[0, 0], [3, 2], [0, 2], [2, 0]],
  ])('rejects an invalid ground polygon', (...area) => {
    expect(() => calculateShadowHours({ ...study, area })).toThrow(/polygon/i);
  });

  it('rejects a date that rolls over into a different month', () => {
    expect(() => calculateShadowHours({ ...study, date: '2027-02-31' })).toThrow(/date/i);
  });
});
