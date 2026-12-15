import type { SiteZone } from '@/types';
import { metersPerDegLon, METERS_PER_DEG_LAT } from '@/components/viewer/mapEngine/geoUtils';
import {
  corridorInside,
  corridorOverlaps,
  hitsObstacle,
} from '@/components/viewer/globe/parkAccessConnections';
import {
  pedestrianAccessBands,
  resolvePilotStreetSectionProfile,
} from '@/components/viewer/globe/streetSectionProfiles';
import { siteBoundaryForFootprint } from '@/utils/siteBoundary';
import { effectiveRoadWidth, extractRenderableStreetCenterline } from '@/utils/roadGeometry';
import { isSurfacePath } from '../pickPlace/surfacePath';
import { clearance, placedParkFrame, type ParkApproach, type ParkFrame, type ParkSite } from './parkFrame';
import type { Point } from './landscape';

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (a: Point, v: Point, d: number): Point => [a[0] + v[0] * d, a[1] + v[1] * d];
function project(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  return along(
    a,
    [dx, dz],
    Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))),
  );
}

// This data is derived from student geometry every time the surrounding project
// changes. No map imagery, zone names, identifiers or absolute positions leave it.
export function withParkSite(
  frame: ParkFrame,
  coordinates: number[][],
  zones: readonly SiteZone[],
  ownId?: string,
): ParkFrame {
  const rad = (frame.degrees * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad),
    [lon, lat] = frame.center;
  const east = metersPerDegLon(lat);
  const local = ([lng, y]: number[]): Point => {
    const x = (lng - lon) * east,
      z = (lat - y) * METERS_PER_DEG_LAT;
    return [x * c - z * s, x * s + z * c];
  };
  const site: ParkSite = { paths: [], blocks: [], approaches: [] };
  const boundary = siteBoundaryForFootprint(zones, coordinates)?.coordinates.map(local);
  const nearby = zones
    .filter((z) => z.id !== ownId && z.zone_type !== 'site_boundary' && z.coordinates.length >= 3)
    .map((z) => ({ zone: z, ring: z.coordinates.map(local) }))
    .filter(({ ring }) => clearance([0, 0], ring) > -Math.hypot(frame.width, frame.depth) / 2 - 30);
  const candidates: (ParkApproach & { score: number; edge: number; street: string })[] = [];
  for (const { zone, ring } of nearby) {
    if (zone.zone_type !== 'road') {
      if (
        site.blocks.length < 12 &&
        ring.length <= 32 &&
        ['building', 'residential', 'water', 'parking'].includes(zone.zone_type)
      )
        site.blocks.push(ring);
      continue;
    }
    const path = isSurfacePath(zone);
    const profile = path ? null : resolvePilotStreetSectionProfile(zone);
    if (!profile && !path) continue;
    const line = extractRenderableStreetCenterline(zone).map(local);
    const scale = profile
      ? (profile.metricWidthLocked
          ? (profile.targetRowM ?? profile.rowM)
          : effectiveRoadWidth(zone.properties)) / profile.rowM
      : 1;
    const bands = profile
      ? pedestrianAccessBands(profile)
      : [{ kind: 'path', centerM: 0, widthM: effectiveRoadWidth(zone.properties) }];
    const unsafe: Point[][] = [];
    const routes: { a: Point; b: Point; kind: 'sidewalk' | 'path'; width: number }[] = [];
    for (let j = 1; j < line.length; j++) {
      const start = line[j - 1],
        end = line[j],
        len = dist(start, end);
      if (len < 0.05) continue;
      // Left normal in East/North, transformed into the preview's south-positive Z.
      const n: Point = [(end[1] - start[1]) / len, (start[0] - end[0]) / len];
      for (const band of bands) {
        const a = along(start, n, scale * band.centerM),
          b = along(end, n, scale * band.centerM);
        if (dist(project([0, 0], a, b), [0, 0]) > Math.hypot(frame.width, frame.depth) / 2 + 22) continue;
        routes.push({
          a,
          b,
          kind: band.kind === 'sidewalk' ? 'sidewalk' : 'path',
          width: Math.min(2.2, band.widthM * scale),
        });
        if (site.paths.length < 24) site.paths.push([a, b]);
      }
      for (const other of profile?.bands ?? []) {
        if (bands.includes(other) || other.sourceType === 'setback') continue;
        const e = other.startM * scale,
          f = other.endM * scale;
        unsafe.push([along(start, n, e), along(end, n, e), along(end, n, f), along(start, n, f)]);
      }
    }
    if (!boundary || line.length > 128 || nearby.length > 256 || !routes.length) continue;
    for (const { a, b, kind, width } of routes) {
      if (!Number.isFinite(width) || width < 1) continue;
      const half = width / 2;
      for (let i = 0; i < frame.ring.length; i++) {
        const p = frame.ring[i],
          q = frame.ring[(i + 1) % frame.ring.length],
          len = dist(p, q);
        if (len < width + 0.4) continue;
        let n: Point = [(q[1] - p[1]) / len, (p[0] - q[0]) / len];
        const mid: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if (clearance(along(mid, n, 0.05), frame.ring) < 0) n = [-n[0], -n[1]];
        // Include exact path endpoints as well as the best aligned promenade entrance.
        for (const anchor of [project(frame.court, a, b), a, b, project(mid, a, b)]) {
          const gate = project(anchor, p, q),
            arrival = project(gate, a, b),
            gap = dist(gate, arrival);
          if (
            gap > 8 ||
            Math.min(dist(p, gate), dist(q, gate)) < half + 0.15 ||
            clearance(arrival, ring) < -0.05 ||
            clearance(arrival, frame.ring) > 0.05 ||
            dist(along(gate, n, -gap), arrival) > 0.3
          )
            continue;
          if (
            !corridorInside(arrival, gate, boundary, half) ||
            !corridorInside(gate, along(gate, n, 1.4), frame.ring, half)
          )
            continue;
          if (
            unsafe.some((ob) => corridorOverlaps(arrival, gate, ob, half)) ||
            nearby.some((ob) => ob.zone !== zone && hitsObstacle(arrival, gate, ob.ring, half + 0.1))
          )
            continue;
          const score = gap + dist(frame.court, gate) * 0.08 + (kind === 'sidewalk' ? 1 : 0);
          candidates.push({ arrival, gate, inward: n, width, kind, edge: i, street: zone.id, score });
        }
      }
    }
  }
  const used = new Set<string>();
  for (const { arrival, gate, inward, width, kind, edge, street } of candidates.sort(
    (a, b) => a.score - b.score,
  )) {
    if (used.has(street + ':' + edge) || site.approaches.some((k) => dist(gate, k.gate) < 5)) continue;
    site.approaches.push({ arrival, gate, inward, width, kind });
    used.add(street + ':' + edge);
    if (site.approaches.length === 4) break;
  }
  return { ...frame, site };
}

export function fittedSite(zone: SiteZone, zones: readonly SiteZone[]) {
  const frame = placedParkFrame(zone.coordinates, zone.properties?.studio_park_outline);
  return frame ? withParkSite(frame, zone.coordinates, zones, zone.id) : undefined;
}
