import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shadowGroundElevation, type ShadowGroundField } from '@/features/presentationStudy/shadowGroundField';
import { createShadowGroundField, createShadowGroundGeometry } from './shadowGroundReceiver';

const site = { longitude: -114.13838, latitude: 51.03957, height: 1105, radius: 30 };

const foldedCell: ShadowGroundField = {
  minEast: 5,
  minNorth: -5,
  spacing: 10,
  columns: 2,
  rows: 2,
  heights: new Float32Array([0, 8, 4, 24]),
};

describe('shadow receiver surface', () => {
  it('interpolates both faces of a folded cell with the southeast–northwest diagonal', () => {
    expect(shadowGroundElevation(foldedCell, 7.5, -2.5)).toBe(3);
    expect(shadowGroundElevation(foldedCell, 12.5, 2.5)).toBe(15);
    expect(shadowGroundElevation(foldedCell, 10, 0)).toBe(6);
  });

  it('includes the last grid vertices and rejects points outside the surveyed field', () => {
    expect(shadowGroundElevation(foldedCell, 15, 5)).toBe(24);
    expect(shadowGroundElevation(foldedCell, 15, -5)).toBe(8);
    expect(shadowGroundElevation(foldedCell, 15.001, 5)).toBeNull();
    expect(shadowGroundElevation(foldedCell, 7, -5.001)).toBeNull();
    expect(shadowGroundElevation(foldedCell, 7, NaN)).toBeNull();
  });

  it('puts the rendered triangles at the same elevations as the hours sampler', () => {
    const geometry = createShadowGroundGeometry(foldedCell);
    const material = new THREE.MeshBasicMaterial();
    const receiver = new THREE.Mesh(geometry, material);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
    try {
      for (const [east, north, expected] of [[7.5, -2.5, 3], [12.5, 2.5, 15]]) {
        ray.ray.origin.set(east, north, 50);
        expect(ray.intersectObject(receiver)[0]?.point.z).toBeCloseTo(expected, 5);
      }
    } finally {
      geometry.dispose();
      material.dispose();
    }
  });

  it('uses the independent height relative to the study frame and preserves the terrain slope', () => {
    const field = createShadowGroundField(site, longitude => 1109 + (longitude - site.longitude) * 12000);
    expect(field).not.toBeNull();
    expect(shadowGroundElevation(field!, 0, 0)).toBeCloseTo(4, 5);
    expect(shadowGroundElevation(field!, -30, 0)).toBeCloseTo(-1.13, 2);
    expect(shadowGroundElevation(field!, 30, 0)).toBeCloseTo(9.13, 2);
  });

  it('keeps the authored grade within the site and samples the independent surface outside it', () => {
    const { longitude, latitude } = site;
    const boundary = [
      [longitude - 0.00022, latitude - 0.00012],
      [longitude + 0.00022, latitude - 0.00012],
      [longitude + 0.00022, latitude + 0.00012],
      [longitude - 0.00022, latitude + 0.00012],
    ] as const;
    // The DEM need only cover the non-authored portion.
    const field = createShadowGroundField(site, (lng, lat) =>
      Math.abs(lng - longitude) < 0.0002 && Math.abs(lat - latitude) < 0.00011 ? null : 1117,
    boundary);
    expect(field).not.toBeNull();
    expect(shadowGroundElevation(field!, -5, 5)).toBe(0);
    expect(shadowGroundElevation(field!, 30, 0)).toBeCloseTo(12, 3);
  });

  it('rejects incomplete receiver coverage instead of interpolating through unsampled ground', () => {
    expect(createShadowGroundField(site, longitude => longitude < site.longitude ? null : 1117)).toBeNull();
    expect(createShadowGroundField(site, () => NaN)).toBeNull();
  });
});
