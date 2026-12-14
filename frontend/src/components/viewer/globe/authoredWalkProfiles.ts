import type { SiteZone } from '@/types';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';
import type { WalkPose } from './walkNavigation';

export const AUTHORED_WALK_ZONE = 'siteforgeAuthoredWalkZoneId';
export const AUTHORED_WALK_STEP_M = 0.35;

type WalkPoint = [number, number, number];

interface WalkSegment {
  start: WalkPoint;
  end: WalkPoint;
  east: number;
  north: number;
  lengthSquared: number;
}

export interface AuthoredWalkPath {
  zoneId: string;
  zoneRevision: string;
  index: number;
  origin: WalkPoint;
  metersPerLongitude: number;
  halfWidth: number;
  segments: WalkSegment[];
}

export interface AuthoredWalkMatch {
  path: AuthoredWalkPath;
  segmentIndex: number;
  lateralDistance: number;
  height: number;
}

export interface AuthoredWalkStepSurface {
  height: number;
  zoneId?: string;
}

function isWalkPoint(point: unknown): point is WalkPoint {
  return Array.isArray(point) && point.length === 3 && point.every(Number.isFinite)
    && Math.abs(point[0]) <= 180 && Math.abs(point[1]) < 90;
}

/** Treat a malformed path as a whole. Skipping a bad vertex could connect two different levels. */
export function authoredWalkPathsForZone(zone: SiteZone): AuthoredWalkPath[] {
  const profile = zone.properties?.authored_walk_profile;
  if (profile?.version !== 1 || !Array.isArray(profile.paths)) return [];
  return profile.paths.flatMap((path, index) => {
    if (!path || !Number.isFinite(path.width_m) || path.width_m <= 0
      || !Array.isArray(path.points) || path.points.length < 2 || !path.points.every(isWalkPoint)) return [];
    const origin = path.points[0];
    const metersPerLongitude = metersPerDegLon(origin[1]);
    const local = path.points.map(([lng, lat, height]): WalkPoint => [
      (lng - origin[0]) * metersPerLongitude, (lat - origin[1]) * METERS_PER_DEG_LAT, height,
    ]);
    const segments = local.slice(1).map((end, segmentIndex) => {
      const start = local[segmentIndex];
      const east = end[0] - start[0];
      const north = end[1] - start[1];
      return { start, end, east, north, lengthSquared: east ** 2 + north ** 2 };
    });
    if (segments.some(segment => segment.lengthSquared < 1e-6)) return [];
    return [{
      zoneId: zone.id, zoneRevision: zone.updated_at, index, origin, metersPerLongitude,
      halfWidth: path.width_m / 2, segments,
    }];
  });
}

function matchesOnPath(path: AuthoredWalkPath, lng: number, lat: number, segmentIndex?: number): AuthoredWalkMatch[] {
  const east = (lng - path.origin[0]) * path.metersPerLongitude;
  const north = (lat - path.origin[1]) * METERS_PER_DEG_LAT;
  const first = segmentIndex === undefined ? 0 : Math.max(0, segmentIndex - 1);
  const last = segmentIndex === undefined ? path.segments.length - 1 : Math.min(path.segments.length - 1, segmentIndex + 1);
  const matches: AuthoredWalkMatch[] = [];
  for (let i = first; i <= last; i++) {
    const { start, end, east: dx, north: dy, lengthSquared } = path.segments[i];
    const x = east - start[0], y = north - start[1];
    const t = (x * dx + y * dy) / lengthSquared;
    // Round interior joins, but stop at the ends of the authored surface.
    if ((i === 0 && t < -1e-8) || (i === path.segments.length - 1 && t > 1 + 1e-8)) continue;
    const fraction = Math.min(1, Math.max(0, t));
    const lateralDistance = Math.hypot(x - dx * fraction, y - dy * fraction);
    if (lateralDistance <= path.halfWidth) {
      matches.push({ path, segmentIndex: i, lateralDistance, height: start[2] + (end[2] - start[2]) * fraction });
    }
  }
  return matches;
}

export function findAuthoredWalkSurface(
  paths: readonly AuthoredWalkPath[], lng: number, lat: number, height: number, zoneId?: string,
): AuthoredWalkMatch | null {
  if (!Number.isFinite(height)) return null;
  const matches = paths.flatMap(path => zoneId === undefined || path.zoneId === zoneId ? matchesOnPath(path, lng, lat) : []);
  return matches.filter(match => Math.abs(match.height - height) <= AUTHORED_WALK_STEP_M).sort((a, b) =>
    Math.abs(a.height - height) - Math.abs(b.height - height) || a.lateralDistance - b.lateralDistance)[0] ?? null;
}

function samePath(a: AuthoredWalkPath, b: AuthoredWalkPath): boolean {
  return a.zoneId === b.zoneId && a.zoneRevision === b.zoneRevision && a.index === b.index;
}

/** Follow the current strip through overlapping levels. Keep its last match as
 * a guard over visible paving beyond the strip until ordinary ground takes over. */
export function resolveAuthoredWalkMove(
  paths: readonly AuthoredWalkPath[],
  previous: WalkPose,
  next: WalkPose,
  active: AuthoredWalkMatch | null,
  sampleGround: () => AuthoredWalkStepSurface | null,
  ordinaryGround: (pose: WalkPose) => number,
): { pose: WalkPose; surface: AuthoredWalkMatch | null } | null {
  const currentPath = active && paths.find(candidate => samePath(candidate, active.path));
  if (active && currentPath) {
    const current = matchesOnPath(currentPath, next.lng, next.lat, active.segmentIndex)
      .filter(match => Math.abs(match.height - previous.groundHeight) <= AUTHORED_WALK_STEP_M)
      .sort((a, b) => a.lateralDistance - b.lateralDistance)[0];
    if (current) return { pose: { ...next, groundHeight: current.height }, surface: current };
  } else if (!active && !findAuthoredWalkSurface(paths, next.lng, next.lat, previous.groundHeight)) {
    return null;
  }
  const ground = sampleGround();
  if (ground && Math.abs(ground.height - previous.groundHeight) <= AUTHORED_WALK_STEP_M) {
    const match = ground.zoneId ? findAuthoredWalkSurface(paths, next.lng, next.lat, ground.height, ground.zoneId) : null;
    if (match && Math.abs(match.height - previous.groundHeight) <= AUTHORED_WALK_STEP_M) {
      return { pose: { ...next, groundHeight: match.height }, surface: match };
    }
    if (active) {
      const pose = { ...next, groundHeight: ground.height };
      const ordinary = ground.zoneId !== active.path.zoneId
        && Math.abs(ordinaryGround(pose) - ground.height) <= AUTHORED_WALK_STEP_M;
      return { pose, surface: ordinary ? null : active };
    }
  }
  return active ? { pose: { ...previous, heading: next.heading }, surface: active } : null;
}
