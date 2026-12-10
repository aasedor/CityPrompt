import { describe, expect, it } from 'vitest';
import { calgaryStudyInstant, solarPosition } from './solarPosition';

describe('Calgary solar position', () => {
  // NOAA's interactive Solar Position Calculator at 51°02′40″ N, 114°04′16″ W.
  // Entered the date and local time in 24-hour mode, UTC−7 standard time and
  // daylight saving on for March and June. Recorded azimuth and apparent elevation.
  // https://gml.noaa.gov/grad/solcalc/azel.html
  it.each([
    ['2027-03-21', 9, 104.91, 12.21],
    ['2027-06-21', 12, 136.33, 56.53],
    ['2027-12-21', 16, 225.87, 3.14],
  ])('matches NOAA on %s at %i:00 Calgary time', (date, hour, azimuth, elevation) => {
    const instant = calgaryStudyInstant({ date, hour });
    const sun = solarPosition(instant, 51 + 2 / 60 + 40 / 3600, -114 - 4 / 60 - 16 / 3600);
    expect(Math.abs(sun.azimuth - azimuth)).toBeLessThan(0.08);
    expect(Math.abs(sun.elevation - elevation)).toBeLessThan(0.08);
  });

  it('uses Calgary daylight saving without changing the study date on screen', () => {
    expect(calgaryStudyInstant({ date: '2027-06-21', hour: 17 }).toISOString()).toBe('2027-06-21T23:00:00.000Z');
    expect(calgaryStudyInstant({ date: '2027-12-21', hour: 17 }).toISOString()).toBe('2027-12-22T00:00:00.000Z');
    expect(solarPosition(calgaryStudyInstant({ date: '2027-12-21', hour: 17 }), 51.04, -114.07).elevation).toBeLessThan(0);
  });
});
