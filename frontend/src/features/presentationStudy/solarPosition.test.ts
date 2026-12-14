import { describe, expect, it } from 'vitest';
import { calgaryStudyInstant, daylightWindow, solarPosition } from './solarPosition';

const latitude = 51 + 2 / 60 + 40 / 3600;
const longitude = -114 - 4 / 60 - 16 / 3600;

describe('Calgary solar position', () => {
  // NOAA's interactive calculator at 51°02′40″ N, 114°04′16″ W, with +6
  // on its positive-west UTC offset field, daylight saving No and 24-hour time.
  // https://gml.noaa.gov/grad/solcalc/azel.html
  // The NREL cross-check for December 21 at 16:00 is 213.44° azimuth and 9.02° elevation.
  it.each([
    ['2027-03-21', 9, 104.91, 12.21],
    ['2027-06-21', 12, 136.33, 56.53],
    ['2027-12-21', 16, 213.43, 9.01],
    ['2027-12-21', 16.25, 216.62, 7.68],
    ['2027-12-21', 17, 225.87, 3.14],
    ['2027-12-21', 18, 237.47, -4.41],
  ])('matches NOAA on %s at Calgary hour %s', (date, hour, azimuth, elevation) => {
    const instant = calgaryStudyInstant({ date, hour });
    const sun = solarPosition(instant, latitude, longitude);
    expect(Math.abs(sun.azimuth - azimuth)).toBeLessThan(0.08);
    expect(Math.abs(sun.elevation - elevation)).toBeLessThan(0.08);
  });
});

describe('Calgary study instants', () => {
  it.each([
    ['2026-11-01', 0, '2026-11-01T06:00:00.000Z'],
    ['2026-11-01', 12, '2026-11-01T18:00:00.000Z'],
    ['2027-06-21', 17, '2027-06-21T23:00:00.000Z'],
    ['2027-12-21', 17, '2027-12-21T23:00:00.000Z'],
    ['2027-12-21', 18, '2027-12-22T00:00:00.000Z'],
  ])('uses year-round UTC−6 on %s at hour %s', (date, hour, expected) => {
    expect(calgaryStudyInstant({ date, hour }).toISOString()).toBe(expected);
  });

  it.each([
    [16 + 5 / 60, '2027-12-21T22:05:00.000Z'],
    [16.25, '2027-12-21T22:15:00.000Z'],
  ])('preserves the minutes in hour %s', (hour, expected) => {
    expect(calgaryStudyInstant({ date: '2027-12-21', hour }).toISOString()).toBe(expected);
  });

  it.each([
    ['2026-01-21', 12, '2026-01-21T19:00:00.000Z'],
    ['2026-03-08', 2.5, '2026-03-08T09:30:00.000Z'],
    ['2026-03-08', 3, '2026-03-08T09:00:00.000Z'],
    ['2026-10-31', 12, '2026-10-31T18:00:00.000Z'],
    ['2025-11-02', 1.5, '2025-11-02T07:30:00.000Z'],
    ['2025-11-02', 2, '2025-11-02T09:00:00.000Z'],
    ['2006-03-19', 12, '2006-03-19T19:00:00.000Z'],
    ['2006-04-02', 12, '2006-04-02T18:00:00.000Z'],
    ['1980-04-06', 12, '1980-04-06T19:00:00.000Z'],
    ['1980-04-27', 12, '1980-04-27T18:00:00.000Z'],
  ])('uses the historical offset on %s at hour %s', (date, hour, expected) => {
    expect(calgaryStudyInstant({ date, hour }).toISOString()).toBe(expected);
  });
});

describe('Calgary daylight window', () => {
  // NOAA's sunrise/sunset calculator with the same coordinates and UTC offset.
  // https://gml.noaa.gov/grad/solcalc/sunrise.html
  it.each([
    ['2027-12-21', 577, 1052],
    ['2027-01-21', 567, 1088],
    ['2027-03-21', 457, 1191],
    ['2027-06-21', 321, 1315],
  ])('returns local minutes for sunrise and sunset on %s', (date, sunrise, sunset) => {
    expect(daylightWindow(date, latitude, longitude)).toEqual({ sunrise, sunset });
  });

  it.each(['2027-06-21', '2027-12-21'])('returns no paired window inside the Arctic Circle on %s', date => {
    expect(daylightWindow(date, 80, longitude)).toBeNull();
  });
});
