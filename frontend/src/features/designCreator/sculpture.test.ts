import { describe, it, expect } from 'vitest';
import * as T from 'three';
import { readBrief, changeForm, validDesign, buildingEnvelope, heightOf } from './design';
import { designModel, disposeModel } from './geometry';
import { volumePlan, type Sculpted } from './volumePlan';
import { pickPart } from './mark';

const atrium: Sculpted = {
  version: 2,
  kind: 'building',
  name: 'Atrium test',
  width: 26,
  depth: 18,
  storeys: 5,
  form: 'sculpted',
  roof: 'flat',
  use: 'office',
  entry: 'centre',
  cladding: 'smooth',
  balconyStyle: 'projecting',
  eaves: 'simple',
  colour: '#bf7760',
  balconies: false,
  volumes: [
    {
      plan: 'rounded',
      x: 50,
      z: 32,
      width: 95,
      depth: 46,
      height: 60,
      midX: 0,
      midZ: 0,
      midScale: 100,
      topX: 0,
      topZ: 0,
      topScale: 90,
      twist: 0,
      base: 'solid',
      skin: 'punched',
      rhythm: 'staggered',
      colour: '#bf7760',
      crown: 'flat',
    },
    {
      plan: 'oval',
      x: 50,
      z: 62,
      width: 44,
      depth: 58,
      height: 100,
      midX: 0,
      midZ: 0,
      midScale: 108,
      topX: 0,
      topZ: 0,
      topScale: 90,
      twist: 30,
      base: 'colonnade',
      skin: 'curtain wall',
      rhythm: 'staggered',
      colour: '#63969a',
      crown: 'lantern',
    },
  ],
};
describe('custom architectural shape', () => {
  it('selects the visible side in model coordinates even from a reversed camera', () => {
    const model = designModel(atrium);
    const camera = new T.PerspectiveCamera(37, 1, 0.01, 200);
    const circle = { x: 0.5, y: 0.5, rx: 0.07, ry: 0.08 };
    try {
      for (const side of [1, -1]) {
        camera.position.set(0, 2, 50 * side);
        camera.lookAt(0, 2, 0);
        camera.updateMatrixWorld();
        const picked = pickPart(atrium, model, camera, circle);
        expect(picked?.level).toEqual(1);
        expect(picked?.wing).toEqual(side === 1 ? 1 : 0);
        expect(picked?.bearing).toEqual(side === 1 ? 0 : 180);
        expect(pickPart(atrium, model, camera, { ...circle, x: 0.01, y: 0.01 })).toBeUndefined();
      }
    } finally {
      disposeModel(model);
    }
  });
  it('retains a circled entrance in 3D without changing the measured footprint, floors or area', () => {
    for (const bearing of [0, 45, 120, 180, 270]) {
      const draft: Sculpted = {
        ...atrium,
        portal: { wing: 1, bearing, style: bearing ? 'round arch' : 'pointed arch', colour: '#fafafa' },
      };
      const reopened = JSON.parse(JSON.stringify(draft));
      expect(validDesign(reopened)).toBe(true);
      expect(validDesign({ ...reopened, portal: { ...draft.portal, wing: 3 } })).toBe(false);
      expect(changeForm(reopened, false)).not.toHaveProperty('portal');
      expect(buildingEnvelope(reopened)).toEqual(buildingEnvelope(atrium));
      const model = designModel(reopened);
      try {
        expect(
          model.children.some(
            (child) =>
              (child as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material.color.getHexString() ===
              'fafafa',
          ),
        ).toBe(true);
        const bounds = new T.Box3().setFromObject(model).getSize(new T.Vector3());
        expect(bounds.x).toBeCloseTo(draft.width);
        expect(bounds.z).toBeCloseTo(draft.depth);
        expect(bounds.y).toBeCloseTo(heightOf(draft));
      } finally {
        disposeModel(model);
      }
    }
  });
  it('draws a shared roof just once across overlapping parts', () => {
    const wing = { ...atrium.volumes[0], plan: 'box' as const, topScale: 100, width: 60 };
    const design = { ...atrium, storeys: 1, volumes: [wing, { ...wing, x: 68 }] };
    const group = designModel(design);
    try {
      let area = 0;
      for (const child of group.children) {
        const geo = (child as T.Mesh).geometry;
        const attr = geo.attributes.position;
        const index = geo.index!;
        for (let i = 0; i < index.count; i += 3) {
          const points = [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(attr, index.getX(i + k)));
          if (points.every((pt) => Math.abs(pt.y - heightOf(design)) < 1e-4)) {
            const tri = new T.Triangle(points[0], points[1], points[2]);
            expect(tri.getNormal(new T.Vector3()).y).toBeCloseTo(1);
            area += tri.getArea();
          }
        }
      }
      expect(area).toBeCloseTo((design.width - 3) * (design.depth - 3), 2);
    } finally {
      disposeModel(group);
    }
  });
  it('uses the same plate unions as the backend for a tapered wing and raised glazed atrium', () => {
    expect(validDesign(atrium)).toBe(true);
    expect(buildingEnvelope(atrium).gfa).toBe(855.03);
    const [a, b] = volumePlan(atrium);
    expect(a.count).toBe(3);
    expect(b.count).toBe(5);
    expect(b.raised).toBe(true);
    expect(b.ground).not.toEqual(b.levels[1]);
    const wing = atrium.volumes[0];
    expect(buildingEnvelope({ ...atrium, volumes: [wing, wing] }).gfa).toBe(
      buildingEnvelope({ ...atrium, volumes: [wing] }).gfa,
    );
  });
  it('never trusts unrestricted geometry, mixed recipes or bad dimensions', () => {
    for (const volumes of [
      [],
      [null],
      Array(5).fill(atrium.volumes[0]),
      ...[
        { x: 200 },
        { width: 0 },
        { midScale: NaN },
        { twist: '10' },
        { colour: '@wall' },
        { plan: 'custom' },
        { mesh: 'unknown' },
      ].map((edit) => [{ ...atrium.volumes[0], ...edit }]),
    ]) {
      expect(validDesign({ ...atrium, volumes })).toBe(false);
    }
    expect(validDesign({ ...atrium, form: 'garden court' })).toBe(false);
    expect(validDesign({ ...atrium, volumes: undefined })).toBe(false);
    const plain = changeForm(atrium, false);
    expect(plain).not.toHaveProperty('volumes');
    expect(validDesign(plain)).toBe(true);
    expect(validDesign(readBrief(atrium, '6 storeys, 35 by 19 m, brick').design)).toBe(true);
  });
  it.each([
    atrium,
    {
      ...atrium,
      storeys: 10,
      volumes: [
        { ...atrium.volumes[0], skin: 'wrap balconies' },
        { ...atrium.volumes[1], skin: 'arched balconies', crown: 'vault' },
      ],
    },
    { ...atrium, width: 12, depth: 12, storeys: 1 },
    {
      ...atrium,
      storeys: 8,
      volumes: [
        { ...atrium.volumes[0], plan: 'box', skin: 'ribbon' },
        {
          ...atrium.volumes[1],
          base: 'splayed',
          skin: 'projecting windows',
          rhythm: 'wave',
          midScale: 48,
          topX: -30,
          crown: 'lattice',
        },
      ],
    },
  ] as Sculpted[])('bounds all surfaces, supports and canopies at $storeys floors', (d) => {
    const group = designModel(d);
    try {
      const bounds = new T.Box3().setFromObject(group);
      const size = bounds.getSize(new T.Vector3());
      expect(size.x).toBeCloseTo(d.width, 3);
      expect(size.z).toBeCloseTo(d.depth, 3);
      expect(size.y).toBeCloseTo(heightOf(d), 1);
      expect(bounds.min.y).toBeCloseTo(0, 3);
      expect(group.children.length).toBeLessThan(40);
      for (const child of group.children) {
        const geo = (child as T.Mesh).geometry;
        expect(geo.index!.count).toBeGreaterThan(0);
        expect(geo.attributes.position.array.every(Number.isFinite)).toBe(true);
        expect(geo.attributes.normal.array.every(Number.isFinite)).toBe(true);
      }
    } finally {
      disposeModel(group);
    }
  });
});
