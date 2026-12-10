export interface StudyTime {
  date: string;
  hour: number;
}

const RAD = Math.PI / 180;
const calgaryOffset = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Edmonton',
  timeZoneName: 'longOffset',
});

export const SHADOW_SHEET_HOURS = [10, 12, 14, 16] as const;

export function calgaryStudyInstant({ date, hour }: StudyTime): Date {
  const local = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);
  const offset = calgaryOffset.formatToParts(local).find(part => part.type === 'timeZoneName')?.value;
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(offset ?? '');
  if (!match) throw new Error('Calgary time is unavailable.');
  const hoursFromUtc = (Number(match[2]) + Number(match[3]) / 60) * (match[1] === '+' ? 1 : -1);
  return new Date(local.getTime() - hoursFromUtc * 3_600_000);
}

const degreesAround = (degrees: number) => ((degrees % 360) + 360) % 360;

/** NOAA Solar Calculator equations. North is 0°, east is 90°, and elevation
 * uses NOAA's standard atmospheric refraction correction.
 * https://gml.noaa.gov/grad/solcalc/calcdetails.html */
export function solarPosition(instant: Date, latitude: number, longitude: number) {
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
  const geometricElevation = Math.asin(Math.max(-1, Math.min(1, up))) / RAD;
  return {
    azimuth: degreesAround(Math.atan2(east, north) / RAD),
    elevation: geometricElevation + refraction(geometricElevation),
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
