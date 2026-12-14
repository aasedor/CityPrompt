import type { SiteZone } from '@/types';
import { detectConnectedStreetIntersections } from '@/components/viewer/globe/streetGraphIntersections';
import { resolveStreetJunctionLayout } from '@/components/viewer/globe/streetJunctionGeometry';
import { bufferLineToPolygon, extractCenterline, extractZoneCenterline, parsePersistedCenterline } from '@/utils/roadGeometry';
import { streetCoordinateUpdate, streetSectionWidth } from './streetPlacement';
import { isSurfacePath } from './streetConnectionProblem';

/** Preserve working junctions, including their full sidewalk/road patch. A
 * touching street polygon alone is not evidence of a usable intersection. */
export function streetEditConnectionCheck(zone: SiteZone, zones: SiteZone[]) {
  // Footpath links are optional. Keep the road arms of a mixed junction
  // connected even if the student moves the path away from it.
  if (isSurfacePath(zone)) return () => true;
  const pathIds = new Set(zones.filter(isSurfacePath).map(item => item.id));
  const roadIds = (node: { zoneIds: readonly string[] }) => node.zoneIds.filter(id => !pathIds.has(id));
  const required = detectConnectedStreetIntersections(zones).filter(node =>
    node.zoneIds.includes(zone.id) && roadIds(node).length >= 2
      && resolveStreetJunctionLayout(node, zones)).map(roadIds);
  return (candidate: SiteZone) => {
    if (!required.length) return true;
    const preview = { ...candidate, properties: { ...candidate.properties, junction_preview_candidate: true } };
    const next = zones.map(item => item.id === zone.id ? preview : item);
    const available = detectConnectedStreetIntersections(next, true).filter(node =>
      node.zoneIds.includes(zone.id) && resolveStreetJunctionLayout(node, next)).map(roadIds);
    // Consume matches: two crossings of the same streets need two patches.
    return required.every(before => {
      // A complete T and a complete X both preserve the connection. Requiring
      // the old arm count clamps a deliberately shortened branch into a spur.
      const index = available.findIndex(after => after.length === before.length
        && before.every(id => after.includes(id)));
      if (index < 0) return false;
      available.splice(index, 1);
      return true;
    });
  };
}

/** Clamp a move/bend to a nearby connected position. Only the edited street
 * moves; neighbouring authored routes and geometry tolerances stay unchanged. */
export function snapConnectedStreetEdit(zone: SiteZone, coordinates: number[][], zones: SiteZone[]) {
  const fits = streetEditConnectionCheck(zone, zones);
  const candidate = (coords: number[][]) => ({ ...zone, ...streetCoordinateUpdate(zone, coords) });
  if (fits(candidate(coordinates))) return coordinates;
  const target = extractCenterline(coordinates);
  const controls = parsePersistedCenterline(zone.properties?.plan_route_controls);
  const before = controls?.length === target.length ? controls : extractZoneCenterline(zone);
  if (before.length !== target.length) return zone.coordinates;
  let low = 0, high = 1, result = zone.coordinates;
  // A finite bisection keeps the preview near the student's gesture while
  // holding its last connected state when no movement is possible.
  for (let step = 0; step < 8; step++) {
    const t = (low + high) / 2;
    const line = before.map((point, i) => point.map((value, axis) =>
      value + (target[i][axis] - value) * t));
    const proposed = bufferLineToPolygon(line, streetSectionWidth(zone));
    if (fits(candidate(proposed))) { low = t; result = proposed; }
    else high = t;
  }
  return result;
}
