/** WGS84 transverse Mercator (Krüger series, sub-millimetre within a zone).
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

const a = 6378137, f = 1 / 298.257223563;
const n = f / (2 - f), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
const A = a / (1 + n) * (1 + n2 / 4 + n4 / 64);
const alpha = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280];
const e = Math.sqrt(f * (2 - f));

export function projectTM(lng: number, lat: number, tm: TransverseMercator): [number, number] {
  const phi = lat * Math.PI / 180, lambda = (lng - tm.centralMeridian) * Math.PI / 180;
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
