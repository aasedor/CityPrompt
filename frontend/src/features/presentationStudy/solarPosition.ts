export interface StudyTime {
  /** YYYY-MM-DD in Calgary. */
  date: string;
  /** Local hours since midnight, including fractions. */
  hour: number;
}

const RAD = Math.PI / 180;
const HOUR_MS = 3_600_000;
const ALBERTA_TIME_START = Date.UTC(2026, 10, 1);

export const SHADOW_SHEET_HOURS = [10, 12, 14, 16] as const;
export const SHADOW_SEASONS = [['21 Mar', '03-21'], ['21 Jun', '06-21'], ['21 Sep', '09-21'], ['21 Dec', '12-21']] as const;

export function calgaryStudyInstant({ date, hour }: StudyTime): Date {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const wallTime = midnight + Math.round(hour * HOUR_MS);
  return new Date(wallTime + hoursBehindUtc(wallTime) * HOUR_MS);
}

function hoursBehindUtc(wallTime: number): number {
  // Alberta Time is UTC−6 year-round from November 1, 2026.
  // https://www.alberta.ca/albertas-new-time-system-abt
  if (wallTime >= ALBERTA_TIME_START) return 6;

  // Use the historical America/Edmonton rules from 1972 through October 2026.
  // Studies earlier than 1972 use fixed Mountain Standard Time (UTC−7).
  // https://data.iana.org/time-zones/tzdb/northamerica
  const year = new Date(wallTime).getUTCFullYear();
  if (year < 1972) return 7;

  // Advance skipped spring times by one hour and use the earlier fall occurrence.
  const start = year >= 2007
    ? sundayOnOrAfter(year, 2, 8, 3)
    : sundayOnOrAfter(year, 3, year >= 1987 ? 1 : 24, 3);
  const end = year >= 2007
    ? sundayOnOrAfter(year, 10, 1, 2)
    : sundayOnOrAfter(year, 9, 25, 2);
  return wallTime >= start && wallTime < end ? 6 : 7;
}

function sundayOnOrAfter(year: number, month: number, day: number, hour: number): number {
  const date = new Date(Date.UTC(year, month, day, hour));
  const daysUntilSunday = (7 - date.getUTCDay()) % 7;
  return date.setUTCDate(day + daysUntilSunday);
}

const degreesAround = (degrees: number) => ((degrees % 360) + 360) % 360;

/** NOAA Solar Calculator equations. North is 0°, east is 90°, and elevation
 * uses NOAA's standard atmospheric refraction correction.
 * https://gml.noaa.gov/grad/solcalc/calcdetails.html */
export function solarPosition(instant: Date, latitude: number, longitude: number) {
  const { azimuth, elevation } = geometricSolarPosition(instant, latitude, longitude);
  return { azimuth, elevation: elevation + refraction(elevation) };
}

/**
 * Calgary-local minutes since midnight, rounded to the nearest minute.
 * Uses NOAA's geometric solar elevation of −0.833° for sunrise and sunset.
 * Returns null when there is no sunrise and sunset around local noon.
 * https://gml.noaa.gov/grad/solcalc/calcdetails.html
 */
export function daylightWindow(date: string, latitude: number, longitude: number): { sunrise: number; sunset: number } | null {
  const isDaylight = (minute: number) => geometricSolarPosition(
    calgaryStudyInstant({ date, hour: minute / 60 }), latitude, longitude,
  ).elevation >= -0.833;

  // Calgary's daylight spans local noon, with darkness at both midnights.
  const noon = 12 * 60;
  const nextMidnight = 24 * 60;
  if (isDaylight(0) || !isDaylight(noon) || isDaylight(nextMidnight)) return null;

  function crossingMinute(low: number, high: number, daylightBefore: boolean): number {
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (isDaylight(middle) === daylightBefore) low = middle;
      else high = middle;
    }
    return isDaylight(low + 0.5) === daylightBefore ? high : low;
  }

  return {
    sunrise: crossingMinute(0, noon, false),
    sunset: crossingMinute(noon, nextMidnight, true),
  };
}

function geometricSolarPosition(instant: Date, latitude: number, longitude: number) {
  const centuries = (instant.getTime() / 86_400_000 + 2440587.5 - 2451545) / 36525;
  const meanLongitude = degreesAround(280.46646 + centuries * (36000.76983 + 0.0003032 * centuries)) * RAD;
  const anomaly = (357.52911 + centuries * (35999.05029 - 0.0001537 * centuries)) * RAD;
  const eccentricity = 0.016708634 - centuries * (0.000042037 + 0.0000001267 * centuries);
  const centre = Math.sin(anomaly) * (1.914602 - centuries * (0.004817 + 0.000014 * centuries))
    + Math.sin(2 * anomaly) * (0.019993 - 0.000101 * centuries)
    + Math.sin(3 * anomaly) * 0.000289;
  const ascendingNode = (125.04 - 1934.136 * centuries) * RAD;
  const apparentLongitude = meanLongitude + (centre - 0.00569 - 0.00478 * Math.sin(ascendingNode)) * RAD;
  const obliquity = (23 + (26 + (21.448 - centuries * (46.815 + centuries * (0.00059 - 0.001813 * centuries))) / 60) / 60
    + 0.00256 * Math.cos(ascendingNode)) * RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(apparentLongitude));
  const y = Math.tan(obliquity / 2) ** 2;
  const equationMinutes = 4 / RAD * (y * Math.sin(2 * meanLongitude) - 2 * eccentricity * Math.sin(anomaly)
    + 4 * eccentricity * y * Math.sin(anomaly) * Math.cos(2 * meanLongitude)
    - y * y / 2 * Math.sin(4 * meanLongitude) - 1.25 * eccentricity ** 2 * Math.sin(2 * anomaly));
  const utcMinutes = instant.getUTCHours() * 60 + instant.getUTCMinutes() + instant.getUTCSeconds() / 60;
  const hourAngle = (degreesAround((utcMinutes + equationMinutes) / 4 + longitude) - 180) * RAD;
  const lat = latitude * RAD;
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.cos(lat) * Math.sin(declination) - Math.sin(lat) * Math.cos(declination) * Math.cos(hourAngle);
  const up = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
  return {
    azimuth: degreesAround(Math.atan2(east, north) / RAD),
    elevation: Math.asin(Math.max(-1, Math.min(1, up))) / RAD,
  };
}

function refraction(elevation: number): number {
  if (elevation > 85) return 0;
  const tangent = Math.tan(elevation * RAD);
  if (elevation > 5) return (58.1 / tangent - 0.07 / tangent ** 3 + 0.000086 / tangent ** 5) / 3600;
  if (elevation > -0.575) {
    return (1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)))) / 3600;
  }
  return -20.772 / tangent / 3600;
}
