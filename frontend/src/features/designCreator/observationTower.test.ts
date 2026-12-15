import { Box3, Mesh, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { buildingEnvelope, heightOf, validDesign, type DetailedBuilding } from './design';
import { designModel, disposeModel } from './geometry';

const reference: DetailedBuilding = {
  kind: 'building',
  version: 2,
  name: 'Calgary Tower',
  form: 'observation tower',
  reference: 'calgary-tower',
  width: 28,
  depth: 28,
  storeys: 4,
  colour: '#b8ae9e',
  roof: 'flat',
  balconies: false,
  use: 'mixed use',
  cladding: 'smooth',
  entry: 'centre',
  eaves: 'simple',
  balconyStyle: 'projecting',
  tower: { height: 190.8, base: 20.12, neck: 9.45, pod: 27.13, deck: 155, glass: '#394652', band: '#c33628' },
};

it('round-trips the occupied pod, clear taper, glazing and spire as one bounded export', () => {
  const design = JSON.parse(JSON.stringify(reference));
  expect(validDesign(design)).toBe(true);
  expect(heightOf(design)).toBe(190.8);
  expect(buildingEnvelope(design).gfa).toBeCloseTo(Math.PI * 27.13 ** 2, 2);
  const group = designModel(design);
  try {
    const bounds = new Box3().setFromObject(group);
    const size = bounds.getSize(new Vector3());
    expect(bounds.min.y).toBeCloseTo(0);
    expect(size.x).toBeCloseTo(28);
    expect(size.z).toBeCloseTo(28);
    expect(size.y).toBeCloseTo(190.8);
    const levels = new Map<number, number>();
    let triangles = 0;
    for (const mesh of group.children) {
      if (!(mesh instanceof Mesh)) throw Error('Expected a mesh');
      const g = mesh.geometry;
      triangles += g.index.count / 3;
      const positions = g.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        const y = Math.round(positions.getY(i));
        levels.set(y, Math.max(levels.get(y) ?? 0, Math.hypot(positions.getX(i), positions.getZ(i))));
      }
    }
    expect(levels.get(137)).toBeCloseTo(9.45 / 2, 1);
    expect(levels.get(163)).toBeCloseTo(27.13 / 2, 1);
    expect(levels.get(191)).toBeLessThan(0.15);
    expect(triangles).toBeLessThan(50000);
    expect(group.children.length).toBeLessThan(15);
  } finally {
    disposeModel(group);
  }
});
it('rejects a detached pod, invalid heights and a tower disguised as a block', () => {
  for (const invalid of [
    { deck: 186 },
    { height: 999 },
    { pod: 29 },
    { base: 9 },
    { neck: 25 },
    { glass: 'invalid' },
  ])
    expect(validDesign({ ...reference, tower: { ...reference.tower, ...invalid } })).toBe(false);
  expect(validDesign({ ...reference, form: undefined })).toBe(false);
});
