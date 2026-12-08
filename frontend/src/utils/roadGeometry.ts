import { readCustomSection } from '@/features/pickPlace/customStreetSection';
import type { SiteZone, SiteZoneProperties } from '@/types';

/**
 * Extract the centerline from a buffered road polygon.
 * Polygon = [left0, left1, ..., leftN, rightN, ..., right0]
 * centerline[i] = midpoint(polygon[i], polygon[n-1-i])
 */
export function extractCenterline(coords: number[][]): number[][] {
  // GeoJSON/PostGIS polygon rings repeat the first vertex at the end. The
  // buffer representation itself does not; remove only that closing sentinel
  // before pairing left and right edges or the first station collapses onto
  // a parcel corner and subsequent pairs become diagonal.
  const first = coords[0];
  const last = coords[coords.length - 1];
  const isClosed = coords.length > 2
    && first?.length >= 2
    && last?.length >= 2
    && Math.abs(first[0] - last[0]) < 1e-10
    && Math.abs(first[1] - last[1]) < 1e-10;
  const ring = isClosed ? coords.slice(0, -1) : coords;
  const n = ring.length;
  const half = Math.floor(n / 2);
  if (half < 2) return ring;
  const center: number[][] = [];
  for (let i = 0; i < half; i++) {
    const a = ring[i];
    const b = ring[n - 1 - i];
    center.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  return center;
}

export function parsePersistedCenterline(value: unknown): number[][] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const points: number[][] = [];
  for (const candidate of value) {
    if (!Array.isArray(candidate) || candidate.length < 2) return null;
    const longitude = Number(candidate[0]);
    const latitude = Number(candidate[1]);
    if (
      !Number.isFinite(longitude)
      || !Number.isFinite(latitude)
      || Math.abs(longitude) > 180
      || Math.abs(latitude) > 90
    ) return null;
    const previous = points[points.length - 1];
    if (
      previous
      && Math.abs(previous[0] - longitude) < 1e-12
      && Math.abs(previous[1] - latitude) < 1e-12
    ) continue;
    points.push([longitude, latitude]);
  }
  return points.length >= 2 ? points : null;
}

/** Prefer the source line captured before buffering/clipping. Polygon
 * subtraction can reorder and add ring vertices, which makes midpoint
 * reconstruction kink or backtrack on otherwise straight streets. */
export function extractZoneCenterline(
  zone: Pick<SiteZone, 'coordinates' | 'properties'>,
): number[][] {
  return parsePersistedCenterline(zone.properties?.plan_centerline)
    ?? extractCenterline(zone.coordinates);
}

/** Topology sees a straight route as one segment even when an editor or
 * public-road extension stores an extra station exactly on the junction.
 * Keep real bends for rendering and for junction-angle rejection. */
export function collapseStraightStreetStations(points: number[][]): number[][] {
  if (points.length < 3) return points;
  const mLon = 111320 * Math.cos(points[0][1] * Math.PI / 180);
  const result = [points[0]];
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = result[result.length - 1];
    const current = points[index];
    const next = points[index + 1];
    const ax = (current[0] - previous[0]) * mLon, ay = (current[1] - previous[1]) * 111320;
    const bx = (next[0] - current[0]) * mLon, by = (next[1] - current[1]) * 111320;
    const lengths = Math.hypot(ax, ay) * Math.hypot(bx, by);
    if (lengths > 0 && (ax * bx + ay * by) / lengths > Math.cos(Math.PI / 180)) continue;
    result.push(current);
  }
  result.push(points[points.length - 1]);
  return result;
}

/** Centerline used by the compiled 3D street renderer.
 *
 * A clipped connector polygon is no longer the reversible output of the
 * buffer helper: subtraction may reorder vertices, add parcel corners and
 * leave a tapered wedge. Pairing opposite ring vertices in that case creates
 * a diagonal or self-crossing "centerline" whose section ribbon can extend
 * far beyond the authored polygon. Compiled recipes therefore require their
 * authoritative pre-buffer line. When it is unavailable, the polygon-clipped
 * textured base remains the safe and visually honest fallback.
 *
 * Editable/legacy planning polygons continue to use extractZoneCenterline so
 * width editing remains backwards compatible.
 */
export function extractRenderableStreetCenterline(
  zone: Pick<SiteZone, 'coordinates' | 'properties'>,
): number[][] {
  const persisted = parsePersistedCenterline(zone.properties?.plan_centerline);
  if (persisted) return persisted;

  const community = zone.properties?.community_3d;
  const compiledStreet = community
    && typeof community === 'object'
    && String((community as Record<string, unknown>).state ?? '').toLowerCase() === 'compiled'
    && String((community as Record<string, unknown>).kind ?? '').toLowerCase() === 'street';
  return compiledStreet ? [] : extractCenterline(zone.coordinates);
}

/**
 * Buffer a polyline into a polygon strip of given width in meters.
 * Coordinates are [lng, lat].
 */
export function bufferLineToPolygon(points: number[][], widthMeters: number): number[][] {
  if (points.length < 2) return points;
  const halfWidth = widthMeters / 2;
  const lat = points[0][1];
  const metersPerDegLat = 111320;
  const metersPerDegLon = metersPerDegLat * Math.cos((lat * Math.PI) / 180);
  const left: number[][] = [];
  const right: number[][] = [];
  for (let i = 0; i < points.length; i++) {
    const direction = (a: number[], b: number[]) => {
      const dx = (b[0]-a[0])*metersPerDegLon, dy = (b[1]-a[1])*metersPerDegLat;
      const length = Math.hypot(dx, dy) || 1;
      return [dx/length, dy/length];
    };
    const incoming = i === 0 ? direction(points[0], points[1]) : direction(points[i-1], points[i]);
    const outgoing = i === points.length-1 ? incoming : direction(points[i], points[i+1]);
    // Metric normals and a bounded miter preserve perpendicular width through
    // ordinary bends. Degree-space normals narrowed diagonal Calgary streets.
    const nx = -incoming[1]-outgoing[1], ny = incoming[0]+outgoing[0];
    const length = Math.hypot(nx, ny) || 1;
    const bx = nx/length, by = ny/length;
    const offset = halfWidth/Math.max(.25, bx*(-outgoing[1])+by*outgoing[0]);
    const perpLng = bx * offset / metersPerDegLon;
    const perpLat = by * offset / metersPerDegLat;
    left.push([points[i][0] + perpLng, points[i][1] + perpLat]);
    right.push([points[i][0] - perpLng, points[i][1] - perpLat]);
  }
  return [...left, ...right.reverse()];
}

/**
 * Compute the effective road width from properties (width + lane minimum).
 */
export function effectiveRoadWidth(props: SiteZoneProperties | undefined): number {
  const custom = readCustomSection(props);
  if (custom) return custom.rightOfWay;
  const width = Number(props?.width) > 0 ? Number(props?.width) : 10;
  const lanes = Number.isFinite(Number(props?.lane_count))
    ? Math.max(0, Number(props?.lane_count))
    : 2;
  const lego = props?.public_realm_lego && typeof props.public_realm_lego === 'object'
    ? props.public_realm_lego as Record<string, unknown>
    : undefined;
  const semantic = [
    props?.street_role,
    props?.road_archetype_id,
    lego?.archetype_id,
  ].map((value) => String(value ?? '').toLowerCase().replace(/-/g, '_')).join(' ');
  // Trails, paths and laneways are authored by their total clear width. They
  // must never inherit the generic two motor-lane minimum: that turned an AI
  // planner's explicit 4 m multi-use trail into a 7 m road ribbon.
  const hasMetricNonMotorWidth = lanes === 0 || [
    'trail',
    'path',
    'cycleway',
    'multi_use',
    'laneway',
    'alley',
  ].some((token) => semantic.includes(token));
  if (hasMetricNonMotorWidth) return width;
  return Math.max(width, lanes * 3.5);
}

/**
 * When road properties change (width / lane_count), regenerate the polygon
 * coordinates by extracting the centerline and re-buffering.
 * Call `handleZoneUpdated` with the new coordinates if they changed.
 */
export function rebufferRoadOnUpdate(
  zoneId: string,
  data: { name?: string; properties?: SiteZoneProperties },
  siteZones: SiteZone[],
  handleZoneUpdated: (zoneId: string, coordinates: number[][]) => void,
): void {
  const zone = siteZones.find((z) => z.id === zoneId);
  if (!zone || zone.zone_type !== 'road' || !data.properties) return;

  const oldEffective = effectiveRoadWidth(zone.properties);
  const newEffective = effectiveRoadWidth(data.properties);

  if (Math.abs(newEffective - oldEffective) > 0.1) {
    const centerline = extractZoneCenterline(zone);
    if (centerline.length >= 2) {
      const newCoords = bufferLineToPolygon(centerline, newEffective);
      handleZoneUpdated(zoneId, newCoords);
    }
  }
}
