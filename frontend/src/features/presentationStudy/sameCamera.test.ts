import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import type { Direct3DCameraManifest } from '@/components/viewer/globe/direct3dCapture';
import { sameCamera } from './sameCamera';

const perspective = new PerspectiveCamera(50, 1.4);
const camera: Direct3DCameraManifest = {
  projection: 'perspective',
  projection_matrix: perspective.projectionMatrix.toArray(),
  matrix_world: perspective.matrixWorld.toArray(),
  position: [-1643842.35, -3667967.29, 4937190.67],
  quaternion: [0, 0, 0, 1],
};

describe('same view for comparison', () => {
  it('accepts the same lens and pose with an equivalent quaternion', () => {
    expect(sameCamera(camera, { ...camera, quaternion: [0, 0, 0, -1] })).toBe(true);
  });
  it('rejects a flat-site source, a shifted lens and missing camera metadata', () => {
    expect(sameCamera(camera, { ...camera, position: [camera.position[0], camera.position[1], camera.position[2] - 800] })).toBe(false);
    const lens = new PerspectiveCamera(51, 1.4);
    expect(sameCamera(camera, { ...camera, projection_matrix: lens.projectionMatrix.toArray() })).toBe(false);
    expect(sameCamera(camera, null)).toBe(false);
  });
});
