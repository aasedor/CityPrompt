import { expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { portraitCamera } from './buildingPortrait';

it.each([
  [60, 6, 18],
  [28, 191, 28],
  [27, 29, 27],
  [14, 52, 42],
])('keeps the whole %s m wide model and straight verticals in the picker', (w, h, d) => {
  const model = new Group();
  const part = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial());
  part.position.set(3, h / 2, -4);
  model.add(part);
  const lens = portraitCamera(model);
  lens.updateMatrixWorld();
  const points = part.geometry.getAttribute('position');
  const projected = Array.from({ length: points.count }, (_, i) =>
    new Vector3().fromBufferAttribute(points, i).applyMatrix4(part.matrixWorld).project(lens),
  );
  for (const axis of ['x', 'y'] as const) {
    const min = Math.min(...projected.map((p) => p[axis])),
      max = Math.max(...projected.map((p) => p[axis]));
    expect(min).toBeGreaterThan(-0.9);
    expect(max).toBeLessThan(0.9);
    expect(min + max).toBeCloseTo(0, 3);
  }
  expect(Math.max(...projected.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))))).toBeGreaterThan(0.8);
  expect(lens.getWorldDirection(new Vector3()).y).toBeCloseTo(0, 5);
  part.geometry.dispose();
  part.material.dispose();
});
