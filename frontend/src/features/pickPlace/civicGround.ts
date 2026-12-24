import { Vector3, type Object3D } from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import profiles from '@/data/civicGround.json?raw';
import type { SiteZone } from '@/types';
import type { WalkPose } from '@/components/viewer/globe/walkNavigation';
import { pointInPolygon } from '@/utils/coordTransform';
import { civicSlideRoutes, nearestCivicSlide, type CivicSlideRoute } from './civicSlides';

type GroundPoint = [number, number];
type Triangle = [[number, number, number], [number, number, number], [number, number, number]];

export interface CivicGroundProfile {
  id: string;
  revision: string;
  origin: [number, number, number];
  footprint: GroundPoint[][];
  walkBounds: [number, number, number, number];
  planes: { layer: string; height: number; polygons: GroundPoint[][][]; stair?: true }[];
  ramps: { layer: string; triangles: Triangle[] }[];
}

const measured: CivicGroundProfile[] = import.meta.env.DEV ? JSON.parse(profiles) : [];

export function civicGroundProfile(id: unknown, revision: unknown) {
  return measured.find(row => row.id === id && row.revision === revision);
}

export function rotatedCivicFootprints(profile: CivicGroundProfile, yaw: number): GroundPoint[][] {
  const cosine = Math.cos(yaw), sine = Math.sin(yaw);
  return profile.footprint.map(ring => ring.map(([x, y]) => [x * cosine - y * sine, x * sine + y * cosine]));
}

function rampHeight([x, y]: GroundPoint, [a, b, c]: Triangle) {
  const determinant = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (Math.abs(determinant) < 1e-8) return null;
  const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / determinant;
  const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / determinant;
  const w = 1 - u - v;
  return Math.min(u, v, w) >= -1e-5 ? u * a[2] + v * b[2] + w * c[2] : null;
}

function civicFloorHeights(profile: CivicGroundProfile, point: GroundPoint, isVisible: (layer: string) => boolean) {
  const heights: number[] = [];
  const stairs: number[] = [];
  const slopes: number[] = [];
  const [x, y] = point;
  for (const plane of profile.planes) {
    if (!isVisible(plane.layer) || !plane.polygons.some(([outer, ...holes]) =>
      pointInPolygon(x, y, outer) && !holes.some(hole => pointInPolygon(x, y, hole)))) continue;
    heights.push(plane.height);
    if (plane.stair) stairs.push(plane.height);
  }
  for (const ramp of profile.ramps) {
    if (!isVisible(ramp.layer)) continue;
    for (const triangle of ramp.triangles) {
      const height = rampHeight(point, triangle);
      if (height !== null) {
        heights.push(height);
        slopes.push(height);
      }
    }
  }
  return { heights, stairs, slopes };
}

export const CIVIC_WALK_STEP_METERS = .28;
const WALK_DATUM_TOLERANCE_METERS = .001;

function closestFloor(heights: number[], previous: number, pickedHeight?: number) {
  const reference = pickedHeight ?? previous;
  // Allow ordinary steps and ramps without jumping from ground to a deck or a roof.
  // Site-grade heights round-trip through the globe's cartographic datum.
  const limit = pickedHeight === undefined ? CIVIC_WALK_STEP_METERS + WALK_DATUM_TOLERANCE_METERS : .24;
  let closest: number | null = null;
  for (const height of heights) {
    const distance = Math.abs(height - reference);
    if (distance <= limit && (closest === null || distance < Math.abs(closest - reference)
      || (distance === Math.abs(closest - reference) && height > closest))) closest = height;
  }
  return closest;
}

function reachableFloor({ heights, stairs, slopes }: ReturnType<typeof civicFloorHeights>, previous: number, pickedHeight?: number) {
  if (pickedHeight !== undefined) return closestFloor(heights, previous, pickedHeight);
  // Entry stairs and ramps can share plan area with the dry slab underneath.
  return closestFloor(stairs, previous) ?? closestFloor(slopes, previous) ?? closestFloor(heights, previous);
}

export function civicFloorHeightAt(profile: CivicGroundProfile, point: GroundPoint, previous: number,
  isVisible: (layer: string) => boolean, pickedHeight?: number) {
  return reachableFloor(civicFloorHeights(profile, point, isVisible), previous, pickedHeight);
}

interface MountedCivicGround {
  zone: SiteZone;
  frame: Object3D;
  profile: CivicGroundProfile;
  yaw: number;
  layerFrame: Object3D | null;
  fullInterior: boolean;
}
const mounted = new Map<string, MountedCivicGround>();

/** The unrotated foundation frame supplies the same datum as the rendered GLB. */
export function mountCivicWalkGround(zone: SiteZone, frame: Object3D, profile: CivicGroundProfile, yaw: number,
  layerFrame: Object3D | null, fullInterior: boolean) {
  const record = { zone, frame, profile, yaw, layerFrame, fullInterior };
  mounted.set(zone.id, record);
  return () => { if (mounted.get(zone.id) === record) mounted.delete(zone.id); };
}

const RADIANS = Math.PI / 180;

function isCurrentGround(record: MountedCivicGround, zones: SiteZone[]) {
  const zone = zones.find(candidate => candidate.id === record.zone.id);
  return zone?.properties?.pick_place_model_revision === record.profile.revision
    && zone.coordinates.length === record.zone.coordinates.length
    && zone.coordinates.every(([x, y], index) => x === record.zone.coordinates[index][0] && y === record.zone.coordinates[index][1]);
}

function modelPoint(record: MountedCivicGround, world: Vector3) {
  const local = record.frame.worldToLocal(world.clone());
  const cosine = Math.cos(record.yaw), sine = Math.sin(record.yaw);
  const point: GroundPoint = [local.x * cosine + local.y * sine, -local.x * sine + local.y * cosine];
  return { local, point };
}

export function civicWalkSlide(zones: SiteZone[], pose: WalkPose) {
  let best: { record: MountedCivicGround; route: CivicSlideRoute; distance: number } | null = null;
  const world = new Vector3();
  for (const record of mounted.values()) {
    if (!record.fullInterior) continue;
    const routes = civicSlideRoutes(record.profile.id, record.profile.revision);
    if (!routes.length || !isCurrentGround(record, zones)) continue;
    WGS84_ELLIPSOID.getCartographicToPosition(pose.lat * RADIANS, pose.lng * RADIANS, pose.groundHeight, world);
    const { local, point } = modelPoint(record, world);
    const nearest = nearestCivicSlide(routes, [...point, local.z]);
    if (nearest && (!best || nearest.distance < best.distance)) best = { record, ...nearest };
  }
  return best;
}

export function civicSlideTrip({ record, route }: NonNullable<ReturnType<typeof civicWalkSlide>>, heading: number) {
  const cosine = Math.cos(record.yaw), sine = Math.sin(record.yaw);
  const world = ([x, y, z]: [number, number, number]) => record.frame.localToWorld(
    new Vector3(x * cosine - y * sine, x * sine + y * cosine, z));
  const landing = WGS84_ELLIPSOID.getPositionToCartographic(world(route.landing), { lat: 0, lon: 0, height: 0 });
  return {
    points: route.points.map(world),
    landing: { lng: landing.lon / RADIANS, lat: landing.lat / RADIANS, groundHeight: landing.height, heading },
    available: (zones: SiteZone[]) => {
      const current = mounted.get(record.zone.id);
      return current?.fullInterior && current.frame === record.frame && isCurrentGround(current, zones);
    },
  };
}

export function civicWalkGround(zones: SiteZone[], pose: WalkPose, pickedHeight?: number) {
  if (!mounted.size) return null;
  const toWorld = (height: number) => WGS84_ELLIPSOID.getCartographicToPosition(
    pose.lat * RADIANS, pose.lng * RADIANS, height, new Vector3());
  const world = toWorld(pose.groundHeight);
  let blocked = false;
  for (const record of mounted.values()) {
    if (!isCurrentGround(record, zones)) continue;
    const { local, point } = modelPoint(record, world);
    const [left, bottom, right, top] = record.profile.walkBounds;
    if (point[0] < left || point[0] > right || point[1] < bottom || point[1] > top) continue;
    const reference = pickedHeight === undefined ? undefined : record.frame.worldToLocal(toWorld(pickedHeight)).z;
    const available = (layer: string) => layer === 'main' || Boolean(record.layerFrame?.children.some(
      child => child.visible && child.name === `civic-destination-layer-${layer}`,
    ));
    const surfaces = civicFloorHeights(record.profile, point, available);
    const height = reachableFloor(surfaces, local.z, reference);
    if (height !== null) {
      const surface = record.frame.localToWorld(local.setZ(height));
      return { height: WGS84_ELLIPSOID.getPositionElevation(surface), aboveBase: height, blocked: false };
    }
    // A raised slab is a boundary until the walker reaches its stair or ramp.
    // Do not drop to site grade and continue underneath it.
    blocked ||= record.profile.footprint.some(ring => pointInPolygon(...point, ring))
      && surfaces.heights.some(candidate => Math.abs(candidate - local.z) > CIVIC_WALK_STEP_METERS);
  }
  return blocked ? { height: null, aboveBase: null, blocked: true } : null;
}
