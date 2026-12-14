import type { SiteZone } from '@/types';
import { envelopeFits } from '@/components/viewer/globe/neighborhoodParkLayout';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '@/components/viewer/mapEngine/geoUtils';

export function isAdditionalSiteBoundary(zone: SiteZone): boolean {
  return zone.zone_type === 'site_boundary' && zone.properties?.site_boundary_role === 'additional';
}

/** Resolve the project's one authoritative, drawable site boundary.
 *
 * New API responses carry an explicit active flag. Legacy fixtures and saved
 * browser state may not, so the first valid boundary remains a safe fallback
 * only when no boundary has an explicit state at all.
 */
export function getActiveSiteBoundary(zones: readonly SiteZone[]): SiteZone | null {
  const boundaries = zones.filter((zone) => (
    zone.zone_type === 'site_boundary' && zone.coordinates.length >= 3
  ));
  const explicit = boundaries.find((zone) => zone.is_active_boundary === true);
  if (explicit) return explicit;
  const additional = boundaries.find(isAdditionalSiteBoundary);
  if (additional) return additional;
  if (boundaries.some((zone) => zone.is_active_boundary !== undefined)) return null;
  return boundaries[0] ?? null;
}

export function getSiteBoundaries(zones: readonly SiteZone[]): SiteZone[] {
  const first = getActiveSiteBoundary(zones);
  if (!first) return [];
  const additional = zones.filter(zone => zone.id !== first.id
    && isAdditionalSiteBoundary(zone) && zone.coordinates.length >= 3);
  return [first, ...additional];
}

/** Choose the parcel under a footprint instead of snapping it to the first site. */
export function siteBoundaryForFootprint(
  zones: readonly SiteZone[],
  coordinates: number[][],
  fallback = getActiveSiteBoundary(zones),
): SiteZone | null {
  if (!fallback || coordinates.length < 3) return fallback;
  const additional = getSiteBoundaries(zones).filter(zone => zone.id !== fallback.id);
  if (!additional.length) return fallback;
  const [lng, lat] = coordinates[0];
  const longitudeScale = metersPerDegLon(lat);
  const local = (ring: number[][]) => ring.map(([x, y]) => ({
    x: (x - lng) * longitudeScale, y: (y - lat) * METERS_PER_DEG_LAT,
  }));
  const footprint = local(coordinates);
  return additional.find(zone => envelopeFits(footprint, local(zone.coordinates))) ?? fallback;
}
