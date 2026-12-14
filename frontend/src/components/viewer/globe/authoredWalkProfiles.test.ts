import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import type { SiteZone } from '@/types';
import { METERS_PER_DEG_LAT } from '../mapEngine/geoUtils';
import { authoredCameraGround } from './authoredCameraGround';
import { authoredWalkPathsForZone, findAuthoredWalkSurface, resolveAuthoredWalkMove } from './authoredWalkProfiles';
import { authoredWalkSurface } from './authoredWalkSurface';
import { createTileSpatialMaskConfig, patchMaterialForSpatialMask } from './TileSpatialMaskPlugin';
import type { WalkPose } from './walkNavigation';

const degree = (meters: number) => meters / METERS_PER_DEG_LAT;
const point = (x: number, y: number, height: number): [number, number, number] => [degree(x), degree(y), height];
const pose = (x: number, y: number, groundHeight: number): WalkPose => ({
  lng: degree(x), lat: degree(y), groundHeight, heading: 0,
});
const zone = (id: string, profile?: unknown): SiteZone => ({
  id, project_id: 'test', zone_type: 'building', building_id: id,
  coordinates: [[-10, -15], [10, -15], [10, 15], [-10, 15]].map(([x, y]) => [degree(x), degree(y)]),
  properties: { authored_walk_profile: profile as NonNullable<SiteZone['properties']>['authored_walk_profile'] },
  color: '#aaa', sort_order: 0, created_at: '', updated_at: '',
});
const profile = (...paths: [number, number, number][][]) => ({
  version: 1, paths: paths.map(points => ({width_m: 2, points})),
});
const low = [point(0, -10, 100), point(0, 0, 101), point(0, 10, 102)];
const high = [point(-8, 0, 105), point(8, 0, 105)];

describe('imported Walk elevation profiles', () => {
  it('uses a matching authored elevation rather than flattening the ramp to the prepared datum', () => {
    const model = zone('model', profile(low));
    const surface = findAuthoredWalkSurface(authoredWalkPathsForZone(model), 0, degree(-5), 100.6);
    expect(surface?.height).toBeCloseTo(100.5);
    expect(authoredCameraGround([model], 0, degree(-5), 98, 100.6, surface?.height)).toBeCloseTo(100.5);
    expect(authoredCameraGround([model], 0, degree(-5), 98, 100.6)).toBe(98);
  });

  it('rejects wrong levels and points outside the authored width', () => {
    const paths = authoredWalkPathsForZone(zone('model', profile(low, high)));
    expect(findAuthoredWalkSurface(paths, 0, 0, 103)).toBeNull();
    expect(findAuthoredWalkSurface(paths, degree(1.25), degree(-5), 100.5)).toBeNull();
    expect(findAuthoredWalkSurface(paths, 0, 0, 105)?.height).toBe(105);
  });

  it('ignores malformed paths without joining points either side of the malformed entry', () => {
    const malformed = [point(0, -10, 100), [0, 'bad', 100], point(0, 10, 102)];
    const bad = zone('bad', {version: 1, paths: [{width_m: 2, points: malformed}]});
    const vertical = zone('vertical', profile([point(0, 0, 101), point(0, 0, 110)]));
    expect(authoredWalkPathsForZone(bad)).toEqual([]);
    expect(authoredWalkPathsForZone(vertical)).toEqual([]);
    expect(authoredWalkPathsForZone(zone('absent'))).toEqual([]);
    expect(authoredWalkPathsForZone(zone('unknown', {version: 2, paths: []}))).toEqual([]);
  });

  it('retains the active route through an overlapping crossing and keeps interpolating its slope', () => {
    const paths = authoredWalkPathsForZone(zone('model', profile(low, high)));
    const prior = pose(0, -.1, 100.99);
    const active = findAuthoredWalkSurface(paths, prior.lng, prior.lat, prior.groundHeight);
    const result = resolveAuthoredWalkMove(paths, prior, pose(0, .08, 100.99), active,
      () => ({height: 105, zoneId: 'model'}), () => 105);
    expect(result?.pose.groundHeight).toBeCloseTo(101.008);
    expect(result?.pose.lat).toBeCloseTo(degree(.08), 10);
  });

  it('does not step across to a disconnected elevated path', () => {
    const paths = authoredWalkPathsForZone(zone('model', profile(low, high)));
    const prior = pose(.95, 0, 101);
    const active = findAuthoredWalkSurface(paths, prior.lng, prior.lat, prior.groundHeight);
    const result = resolveAuthoredWalkMove(paths, prior, {...pose(1.08, 0, 101), heading: 90}, active,
      () => ({height: 105, zoneId: 'model'}), () => 105);
    expect(result?.pose).toEqual({...prior, heading: 90});
  });

  it('resumes verified adjacent grade at a path endpoint and can join a matching paved continuation', () => {
    const continuation = [point(0, 10, 102.02), point(0, 14, 102.06)];
    const paths = [
      ...authoredWalkPathsForZone(zone('model', profile(low))),
      ...authoredWalkPathsForZone(zone('neighbor', profile(continuation))),
    ];
    const prior = pose(0, 9.95, 101.995);
    const active = findAuthoredWalkSurface(paths, prior.lng, prior.lat, prior.groundHeight);
    const next = pose(0, 10.1, prior.groundHeight);
    expect(resolveAuthoredWalkMove(paths, prior, next, active, () => ({height: 102.02, zoneId: 'neighbor'}), () => 102.02)
      ?.surface?.height).toBeCloseTo(102.021);
    expect(resolveAuthoredWalkMove(paths, prior, next, active, () => ({height: 102.03}), () => 102.03)?.pose.groundHeight).toBe(102.03);
    expect(resolveAuthoredWalkMove(paths, prior, next, active, () => ({height: 102.03, zoneId: 'unrelated'}), () => 102.03)
      ?.surface).toBeNull();
    expect(resolveAuthoredWalkMove(paths, prior, next, active, () => null, () => 102.03)?.pose).toEqual(prior);
  });

  it('follows the same visible ramp beyond its profile edge and holds at its physical edge', () => {
    const paths = authoredWalkPathsForZone(zone('model', profile(low)));
    const prior = pose(.96, 0, 101);
    const active = findAuthoredWalkSurface(paths, prior.lng, prior.lat, prior.groundHeight);
    const next = pose(1.08, 0, prior.groundHeight);
    const edge = resolveAuthoredWalkMove(paths, prior, next, active, () => ({height: 101.04, zoneId: 'model'}), () => 96)!;
    expect(edge.surface?.path.zoneId).toBe('model');
    const continued = resolveAuthoredWalkMove(paths, edge.pose, pose(1.18, 0, edge.pose.groundHeight), edge.surface,
      () => ({height: 101.05, zoneId: 'model'}), () => 96)!;
    expect(continued.pose.groundHeight).toBe(101.05);
    const unsupported = resolveAuthoredWalkMove(paths, continued.pose, pose(1.28, 0, continued.pose.groundHeight),
      continued.surface, () => null, () => 96);
    expect(unsupported?.pose).toEqual(continued.pose);
  });

  it('releases the profile only when the ordinary terrain resolver agrees with the next visible floor', () => {
    const paths = authoredWalkPathsForZone(zone('model', profile(low)));
    const prior = pose(0, 9.95, 101.995);
    const active = findAuthoredWalkSurface(paths, prior.lng, prior.lat, prior.groundHeight);
    const next = pose(0, 10.1, prior.groundHeight);
    const edge = resolveAuthoredWalkMove(paths, prior, next, active, () => ({height: 102.02}), () => 96)!;
    expect(edge.surface?.path.zoneId).toBe('model');
    const continued = resolveAuthoredWalkMove(paths, edge.pose, pose(0, 10.25, edge.pose.groundHeight), edge.surface,
      () => ({height: 102.04}), () => 102.04);
    expect(continued?.pose.groundHeight).toBe(102.04);
    expect(continued?.surface).toBeNull();
  });
});

describe('imported Walk starting ray', () => {
  const model = zone('model', profile(low));
  const paths = authoredWalkPathsForZone(model);
  const worldPoint = (height: number) => WGS84_ELLIPSOID.getCartographicToPosition(0, 0, height, new THREE.Vector3());
  const ray = new THREE.Raycaster(worldPoint(120), new THREE.Vector3(-1, 0, 0));
  const surface = (height: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial());
    mesh.rotation.y = Math.PI / 2;
    mesh.position.copy(worldPoint(height));
    return mesh;
  };
  const setup = () => {
    const scene = new THREE.Scene();
    const tileGroup = new THREE.Group();
    const imported = new THREE.Group();
    imported.userData.siteforgeAuthoredWalkZoneId = model.id;
    imported.add(surface(101));
    scene.add(imported, tileGroup);
    return { scene, tileGroup, imported };
  };

  it('hits the visible imported paving beneath a spatially masked Google tile', () => {
    const {scene, tileGroup} = setup();
    const tile = surface(104);
    patchMaterialForSpatialMask(tile.material, createTileSpatialMaskConfig(model, 100)!);
    tileGroup.add(tile);
    scene.updateMatrixWorld(true);
    expect(authoredWalkSurface(ray, paths, scene, tileGroup)?.authoredSurface?.height).toBeCloseTo(101);
  });

  it('looks through an editor hit target that writes no color or depth', () => {
    const {scene, tileGroup} = setup();
    const editorTarget = surface(103);
    editorTarget.material.colorWrite = false;
    editorTarget.material.depthWrite = false;
    scene.add(editorTarget);
    scene.updateMatrixWorld(true);
    expect(authoredWalkSurface(ray, paths, scene, tileGroup)?.authoredSurface?.height).toBeCloseTo(101);
  });

  it('accepts the visible path when the click first grazes a paver seam', () => {
    const {scene, tileGroup, imported} = setup();
    const graze = new THREE.Raycaster(worldPoint(103).add(new THREE.Vector3(0, -2, 0)), new THREE.Vector3(-1, 1, 0).normalize());
    const riser = new THREE.Mesh(new THREE.PlaneGeometry(.015, 1), new THREE.MeshBasicMaterial());
    riser.rotation.x = Math.PI / 2;
    riser.position.copy(worldPoint(101.01)).add(new THREE.Vector3(0, -.01, 0));
    imported.add(riser);
    scene.updateMatrixWorld(true);
    expect(authoredWalkSurface(graze, paths, scene, tileGroup)?.authoredSurface?.height).toBeCloseTo(101);

    scene.add(surface(101.004));
    scene.updateMatrixWorld(true);
    expect(authoredWalkSurface(graze, paths, scene, tileGroup)?.authoredSurface).toBeNull();
  });

  it('keeps unmasked tile occlusion and refuses a roof above the same path', () => {
    const {scene, tileGroup, imported} = setup();
    const tile = surface(104);
    tileGroup.add(tile);
    scene.updateMatrixWorld(true);
    expect(authoredWalkSurface(ray, paths, scene, tileGroup)).toBeNull();
    tileGroup.remove(tile);
    imported.add(surface(105));
    scene.updateMatrixWorld(true);
    expect(authoredWalkSurface(ray, paths, scene, tileGroup)?.authoredSurface).toBeNull();
  });
});
