/** Transverse Mercator (Krüger series, sub-millimetre within a zone).
 * Used only to export the student's own drawing to CAD coordinates. */
export interface TransverseMercator {
  id: string; label: string; centralMeridian: number; scale: number; falseEasting: number; falseNorthing: number;
}

/** The City of Calgary's CAD/GIS grid: 3° TM, central meridian 114°W (WGS84). */
export const CALGARY_3TM: TransverseMercator = {
  id: 'calgary-3tm', label: 'Calgary 3TM (WGS84, central meridian 114°W)', centralMeridian: -114, scale: 0.9999, falseEasting: 0, falseNorthing: 0,
};
/** UTM zone 11N (WGS84, EPSG:32611). */
export const UTM_11N: TransverseMercator = {
  id: 'utm-11n', label: 'UTM zone 11N (WGS84, EPSG:32611)', centralMeridian: -117, scale: 0.9996, falseEasting: 500000, falseNorthing: 0,
};
export const NAD83_CSRS_UTM_11N: TransverseMercator = {
  ...UTM_11N, id: 'nad83-csrs-utm-11n', label: 'UTM zone 11N (NAD83(CSRS), EPSG:2955)',
};

const a = 6378137;
const rad = Math.PI / 180;
const wgs84 = 1 / 298.257223563;
const grs80 = 1 / 298.257222101;

function meridianCoefficients(f: number) {
  const n = f / (2 - f), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
  return {
    A: a / (1 + n) * (1 + n2 / 4 + n4 / 64),
    alpha: [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440,
      61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280],
    e: Math.sqrt(f * (2 - f)),
  };
}
const wgs84Series = meridianCoefficients(wgs84);
const grs80Series = meridianCoefficients(grs80);

/** Inverse of EPSG:1946 (coordinate-frame rotations). A 2D source uses zero
 * ellipsoidal height for the transformation, with no sampled ground data. */
function wgs84ToCsrs(lambda: number, phi: number): [number, number] {
  const sinLat = Math.sin(phi), cosLat = Math.cos(phi);
  const wgs84E2 = wgs84Series.e ** 2;
  const radius = a / Math.sqrt(1 - wgs84E2 * sinLat ** 2);
  const x = radius * cosLat * Math.cos(lambda) + 0.991;
  const y = radius * cosLat * Math.sin(lambda) - 1.9072;
  const z = radius * (1 - wgs84E2) * sinLat - 0.5129;
  const rx = -0.0257899075194932 * rad / 3600;
  const ry = -0.0096500989602704 * rad / 3600;
  const rz = -0.0116599432323421 * rad / 3600;
  const X = x - rz * y + ry * z;
  const Y = rz * x + y - rx * z;
  const Z = -ry * x + rx * y + z;
  const b = a * (1 - grs80), e2 = grs80Series.e ** 2;
  const p = Math.hypot(X, Y);
  const theta = Math.atan2(Z * a, p * b);
  return [Math.atan2(Y, X), Math.atan2(Z + e2 / (1 - e2) * b * Math.sin(theta) ** 3, p - e2 * a * Math.cos(theta) ** 3)];
}

export function projectTM(lng: number, lat: number, tm: TransverseMercator): [number, number] {
  const csrs = tm.id === NAD83_CSRS_UTM_11N.id;
  const [longitude, phi] = csrs ? wgs84ToCsrs(lng * rad, lat * rad) : [lng * rad, lat * rad];
  const lambda = longitude - tm.centralMeridian * rad;
  const { A, alpha, e } = csrs ? grs80Series : wgs84Series;
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xiP = Math.atan2(t, Math.cos(lambda)), etaP = Math.atanh(Math.sin(lambda) / Math.sqrt(1 + t * t));
  let xi = xiP, eta = etaP;
  for (let j = 1; j <= 4; j++) {
    xi += alpha[j - 1] * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
    eta += alpha[j - 1] * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
  }
  return [tm.falseEasting + tm.scale * A * eta, tm.falseNorthing + tm.scale * A * xi];
}

/** Local metres east/north of an origin, for drawings that start near 0,0. */
export function localProjector(origin: [number, number], tm: TransverseMercator = CALGARY_3TM) {
  const [ox, oy] = projectTM(origin[0], origin[1], tm);
  return ([lng, lat]: number[]): [number, number] => { const [x, y] = projectTM(lng, lat, tm); return [x - ox, y - oy]; };
}
