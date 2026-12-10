// City of Calgary Design Guidelines for Bridges and Transportation Structures
// (2024), §4.3, printed p. 13. Active routes use a maximum 1:12 ramp grade and
// 9 m runs with 1.5 m intermediate landings at 1% longitudinal slope.
// https://www.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-bridges-transportation-structures-2024.pdf#page=23
const MAX_RAMP_GRADE = 1 / 12;
const MAX_RUN_M = 9;
const LANDING_M = 1.5;
const LANDING_GRADE = .01;

// City of Calgary, Design Guidelines for Subdivision Servicing, section A,
// Arterial Streets (60 km/h), printed p. 29, and Collector Streets, p. 63.
// These are longitudinal street maxima. An intersection has separate tie-in rules.
// https://www-prd.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-for-subdivision-servicing-2014.pdf#page=31
// https://www-prd.calgary.ca/content/dam/www/pda/pd/documents/urban-development/publications/design-guidelines-for-subdivision-servicing-2014.pdf#page=65
export const BRIDGE_ROAD_CLASSES = {
  collector: { label: 'Collector', maxGrade: .08 },
  arterial_60: { label: 'Arterial (60 km/h)', maxGrade: .06 },
} as const;
export function bridgeRoadClass(value: unknown): keyof typeof BRIDGE_ROAD_CLASSES {
  return value === 'arterial_60' ? value : 'collector';
}

export function bridgeRampStations(startHeightM: number, bankHeightM: number, maxGrade = MAX_RAMP_GRADE) {
  const stations = [{ distanceM: 0, heightM: startHeightM }];
  const rise = Math.abs(bankHeightM - startHeightM);
  if (!Number.isFinite(rise)) throw new RangeError('Bridge approach heights must be finite.');
  if (rise < 1e-9) return stations;
  const landingRise = LANDING_M * LANDING_GRADE;
  const runs = Math.ceil((rise + landingRise) / (MAX_RUN_M * maxGrade + landingRise) - 1e-9);
  const runLength = (rise - (runs - 1) * landingRise) / maxGrade / runs;
  const direction = Math.sign(bankHeightM - startHeightM);
  let distanceM = 0;
  let heightM = startHeightM;
  for (let run = 0; run < runs; run++) {
    distanceM += runLength;
    heightM += direction * runLength * maxGrade;
    stations.push({ distanceM, heightM });
    if (run < runs - 1) {
      distanceM += LANDING_M;
      heightM += direction * landingRise;
      stations.push({ distanceM, heightM });
    }
  }
  return stations;
}
