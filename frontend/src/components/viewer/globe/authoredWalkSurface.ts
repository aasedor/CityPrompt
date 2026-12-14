import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { AUTHORED_WALK_STEP_M, AUTHORED_WALK_ZONE, findAuthoredWalkSurface,
  type AuthoredWalkMatch, type AuthoredWalkPath, type AuthoredWalkStepSurface } from './authoredWalkProfiles';
import { isSpatiallyMaskedTileHit, materialForRayHit } from './TileSpatialMaskPlugin';
import { visibleWalkMeshes } from './preparedWalkSurface';
import type { WalkPose } from './walkNavigation';

const DEGREES = 180 / Math.PI;
const PAVING_SEAM_RAY_DEPTH_M = .05;

export interface WalkSurfaceHit {
  lngLat: [number, number];
  height: number;
  // An imported-model hit without a matching surface is a blocked start.
  authoredSurface?: AuthoredWalkMatch | null;
}

function isVisibleHit(hit: THREE.Intersection): boolean {
  const material = materialForRayHit(hit);
  return Boolean(material?.visible && material.colorWrite && (!material.transparent || material.opacity > 0));
}

function visibleWalkHits(ray: THREE.Raycaster, scene: THREE.Object3D, tiles: THREE.Object3D | null | undefined) {
  const model = ray.intersectObjects(visibleWalkMeshes(scene, tiles), false).filter(isVisibleHit);
  const tile = tiles && ray.intersectObjects(visibleWalkMeshes(tiles), false)
    .find(hit => isVisibleHit(hit) && !isSpatiallyMaskedTileHit(hit));
  return tile ? [...model.filter(hit => hit.distance <= tile.distance), tile] : model;
}

function isWalkFloor(hit: THREE.Intersection, up: THREE.Vector3): boolean {
  if (!hit.face) return false;
  const world = hit.object.matrixWorld.clone();
  if (hit.object instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
    const instance = new THREE.Matrix4();
    hit.object.getMatrixAt(hit.instanceId, instance);
    world.multiply(instance);
  }
  return hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(world)).dot(up) >= .45;
}

function walkSurfaceZoneId(object: THREE.Object3D): string | undefined {
  let owner: THREE.Object3D | null = object;
  while (owner) {
    const id = owner.userData[AUTHORED_WALK_ZONE];
    if (typeof id === 'string') return id;
    owner = owner.parent;
  }
}

/** Look for the clicked visible model, with the same terrain cuts as the renderer. */
export function authoredWalkSurface(
  ray: THREE.Raycaster, paths: readonly AuthoredWalkPath[], scene: THREE.Object3D | null, tiles?: THREE.Object3D | null,
): WalkSurfaceHit | null {
  if (!scene || !paths.length) return null;
  const [hit, ...behind] = visibleWalkHits(ray, scene, tiles);
  if (!hit) return null;
  const zoneId = walkSurfaceZoneId(hit.object);
  if (!zoneId || !paths.some(path => path.zoneId === zoneId)) return null;
  const {lat, lon, height} = WGS84_ELLIPSOID.getPositionToCartographic(hit.point, {lat: 0, lon: 0, height: 0});
  const lngLat: [number, number] = [lon * DEGREES, lat * DEGREES];
  const up = WGS84_ELLIPSOID.getCartographicToNormal(lat, lon, new THREE.Vector3());
  const authoredSurface = findAuthoredWalkSurface(paths, ...lngLat, height, zoneId);
  if (isWalkFloor(hit, up)) return { lngLat, height, authoredSurface };
  // A joint can present a tiny side face over the walkable bed. Only inspect
  // the few centimetres behind a seam already at the authored path height.
  if (authoredSurface) {
    for (const candidate of behind) {
      if (candidate.distance - hit.distance > PAVING_SEAM_RAY_DEPTH_M || walkSurfaceZoneId(candidate.object) !== zoneId) break;
      if (!isWalkFloor(candidate, up)) continue;
      const floor = WGS84_ELLIPSOID.getPositionToCartographic(candidate.point, {lat: 0, lon: 0, height: 0});
      const coordinates: [number, number] = [floor.lon * DEGREES, floor.lat * DEGREES];
      return { lngLat: coordinates, height: floor.height, authoredSurface: findAuthoredWalkSurface(paths, ...coordinates, floor.height, zoneId) };
    }
  }
  return { lngLat, height, authoredSurface: null };
}

/** Corroborate an adjacent surface before taking a step off or onto a profile. */
export function sampleAuthoredWalkStep(
  pose: WalkPose, scene: THREE.Object3D | null, tiles?: THREE.Object3D | null,
): AuthoredWalkStepSurface | null {
  if (!scene) return null;
  const lat = pose.lat / DEGREES, lon = pose.lng / DEGREES;
  const up = WGS84_ELLIPSOID.getCartographicToNormal(lat, lon, new THREE.Vector3());
  const origin = WGS84_ELLIPSOID.getCartographicToPosition(lat, lon, pose.groundHeight + AUTHORED_WALK_STEP_M, new THREE.Vector3());
  const ray = new THREE.Raycaster(origin, up.clone().negate(), 0, AUTHORED_WALK_STEP_M * 2);
  const [hit] = visibleWalkHits(ray, scene, tiles);
  return hit && isWalkFloor(hit, up)
    ? { height: WGS84_ELLIPSOID.getPositionElevation(hit.point), zoneId: walkSurfaceZoneId(hit.object) }
    : null;
}
