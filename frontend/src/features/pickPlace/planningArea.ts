import { computeCentroid } from '@/components/viewer/mapEngine/geoUtils';
import { projectTM, UTM_11N } from '@/features/projectExport/projection';

/** Same WGS84 UTM zone convention as site_engine.local_metric_crs_for_polygon.
 * A selection measures its own outline. The site report also clips to the
 * boundary and unions overlaps, so separate selections need not sum to it. */
export function planningAreaM2(coordinates: number[][]) {
  if (coordinates.length < 3) return 0;
  const [lng, lat] = computeCentroid(coordinates);
  const zone = Math.min(60, Math.floor((lng + 180) / 6) + 1);
  const projection = { ...UTM_11N, centralMeridian: zone * 6 - 183, falseNorthing: lat < 0 ? 10000000 : 0 };
  const [x0, y0] = projectTM(coordinates[0][0], coordinates[0][1], projection);
  // Translate to the first corner before computing cross products to preserve
  // small areas at large northings. The first and last edges contribute zero.
  let previousX = 0, previousY = 0, twiceArea = 0;
  for (const [longitude, latitude] of coordinates) {
    const [x, y] = projectTM(longitude, latitude, projection);
    twiceArea += previousX * (y - y0) - previousY * (x - x0);
    previousX = x - x0;
    previousY = y - y0;
  }
  return Math.abs(twiceArea) / 2;
}
