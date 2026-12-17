import type { Building, SiteZone } from '@/types';
import { pointInPolygon } from '@/utils/coordTransform';
import { getSiteBoundaries } from '@/utils/siteBoundary';
import type { Pin } from './viewRecords';

export const MIN_EYE = 20;
export const MAX_EYE = 80;
export const DEFAULT_EYE = MIN_EYE;

// Only constrain a new capture. Saved panoramas keep their original camera.
export function captureHeight(height: number) {
  return Number.isFinite(height) ? Math.min(MAX_EYE, Math.max(MIN_EYE, Math.round(height * 10) / 10)) : DEFAULT_EYE;
}
export function initialPitch(height: number) {
  return -Math.min(58, Math.max(0, 27 * Math.log2((height + 12) / 14)));
}
export function orbitSpan(height: number) {
  // Orthographic cameras have no perspective. Change the field width rather
  // than moving the eye and getting the same image for every height.
  return Math.max(28, Math.round(2.9 * height));
}
export function recommendView(zones: SiteZone[], buildings: Building[] = []) {
  const lots = zones.filter((z) => z.zone_type === 'building' || z.zone_type === 'residential');
  const designed = zones.filter((z) => z.zone_type !== 'site_boundary' && z.zone_type !== 'development_area');
  const custom = buildings.filter((b) => b.footprint_coordinates?.length);
  const footprints = custom.flatMap((b) => b.footprint_coordinates ?? []);
  const points = designed.flatMap((z) => z.coordinates).concat(footprints);
  if (!points.length) points.push(...getSiteBoundaries(zones).flatMap((z) => z.coordinates));
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  for (const [lon, lat] of points) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  if (!Number.isFinite(w)) return { height: DEFAULT_EYE, centre: undefined };
  const centre: Pin = { longitude: (w + e) * 0.5, latitude: (s + n) * 0.5 };
  const span = Math.max((e - w) * 111320 * Math.cos((centre.latitude * Math.PI) / 180), (n - s) * 111320);
  let roof = 0;
  for (const { properties: p } of lots) {
    const h = p?.height ?? p?.height_m ?? (p?.floors ?? 0) * (p?.floor_height ?? 3);
    if (typeof h === 'number' && Number.isFinite(h)) roof = Math.max(roof, h);
  }
  for (const b of buildings) {
    const h = b.height_meters ?? (b.floor_count ?? 0) * (b.floor_height_meters ?? 3);
    if (Number.isFinite(h)) roof = Math.max(roof, h);
  }
  // Composition suggestion, in metres above the site's ground datum. Fit
  // the actual proposal where possible and give tall roofs some clearance.
  const step = span < 50 ? 1 : span < 200 ? 5 : 10;
  const fit = Math.min(300, span * 0.53 + roof * 0.35);
  const height = captureHeight(Math.ceil(Math.max(fit, roof + 4) / step) * step);
  return { height, centre };
}

// A footprint can include a courtyard. Warn instead of prohibiting an
// intentional interior or a lower viewpoint within a stepped building.
export function possibleObstruction(pin: Pin, height: number, zones: SiteZone[], buildings: Building[] = []) {
  const inside = (footprint?: number[][]) =>
    !!footprint && footprint.length >= 3 && pointInPolygon(pin.longitude, pin.latitude, footprint);
  const below = (roof: unknown) => (typeof roof === 'number' && roof > 0 ? height <= roof + 0.5 : height < 8);
  return (
    buildings.some(
      (b) =>
        inside(b.footprint_coordinates) &&
        below(b.height_meters ?? (b.floor_count ?? 0) * (b.floor_height_meters ?? 3)),
    ) ||
    zones.some((z) => {
      if ((z.zone_type !== 'building' && z.zone_type !== 'residential') || !inside(z.coordinates))
        return false;
      const p = z.properties;
      return below(p?.height ?? p?.height_m ?? (p?.floors ?? 0) * (p?.floor_height ?? 3));
    })
  );
}
