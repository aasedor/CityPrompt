import { expect, it } from 'vitest';
import { Mesh } from 'three';
import type { SiteZone } from '@/types';
import { glbProjector } from '../projectExport/glbGeometry';
import { buildGlbPark } from '../projectExport/glbParks';
import { defaults, type ParkPlan } from './design';
import { designModel, disposeModel } from './geometry';
import { defaultLandscape } from './landscape';
import { waterColour } from './landscapeGeometry';
import { clearance, parkFrame } from './parkFrame';
import { parkLayout } from './parkLayout';

const templates = [
  [
    [0, 0],
    [72, 0],
    [92, 21],
    [92, 58],
    [0, 58],
  ],
  [
    [0, 0],
    [51, 64],
    [98, 0],
  ],
  [
    [0, 0],
    [88, 0],
    [88, 26],
    [38, 26],
    [38, 66],
    [0, 66],
  ],
  [
    [0, 0],
    [98, 29],
    [94, 42],
    [-4, 13],
    [0, 0],
  ],
  [
    [0, 0],
    [35, 0],
    [35, 52],
    [30, 52],
    [30, 16],
    [13, 16],
    [13, 52],
    [0, 52],
  ],
];
const atMap = (points: number[][]) =>
  points.map(([x, z]) => [-114 + x / (111320 * Math.cos((51 * Math.PI) / 180)), 51 - z / 111320]);
const garden: ParkPlan = {
  ...(defaults.park as ParkPlan),
  centre: 'pool',
  trees: 24,
  benches: 8,
  beds: true,
  landscape: { ...defaultLandscape, hedge: 'scroll', treeForm: 'boxed' },
};
it.each(templates.map((points, i) => ({ points, i })))(
  'keeps all visible geometry inside site $i after save and export',
  async ({ points, i }) => {
    const coords = atMap(points);
    const parcel = parkFrame(coords);
    if (typeof parcel === 'string') throw Error(parcel);
    const d: ParkPlan = { ...garden, path: i % 3 === 0 ? 'cross' : i % 3 === 1 ? 'loop' : 'curved' };
    const layout = parkLayout(d, parcel);
    expect(layout.walks).toHaveLength(2);
    if (i < 3) expect(layout.beds.length).toBeGreaterThan(0);
    if (i === 0) expect(layout.trees.length).toBe(24);
    for (const bed of layout.beds)
      expect(
        Math.max(
          (bed.right - bed.left) / (bed.far - bed.near),
          (bed.far - bed.near) / (bed.right - bed.left),
        ),
      ).toBeLessThan(6);
    const zone = JSON.parse(
      JSON.stringify({
        zone_type: 'green_space',
        properties: { studio_design: d, studio_park_outline: true },
        coordinates: coords,
      }),
    ) as SiteZone;
    const glb = await buildGlbPark(zone, glbProjector(parcel.center), async () => {
      throw Error('unexpected asset');
    });
    const model = designModel(d, parcel);
    let worst = 0,
      vertices = 0;
    for (const mesh of model.children as Mesh[]) {
      const v = mesh.geometry.attributes.position;
      vertices += v.count;
      for (let n = 0; n < v.count; n++)
        worst = Math.min(worst, clearance([v.getX(n), v.getZ(n)], parcel.ring));
    }
    expect(worst).toBeGreaterThan(-0.002);
    expect(vertices).toBeGreaterThan(1000);
    expect(
      model.children.some(
        (m) =>
          (
            m as import('three').Mesh<import('three').BufferGeometry, import('three').MeshStandardMaterial>
          ).material.color?.getHexString() === waterColour.slice(1),
      ),
    ).toBe(true);
    expect(glb.object?.children[0].children.length).toBe(model.children.length);
    disposeModel(model);
  },
);
it('protects unusable plots before a photo submission', () => {
  for (const points of [
    [
      [0, 0],
      [60, 0],
      [60, 6],
      [0, 6],
    ],
    [
      [0, 0],
      [42, 30],
      [0, 30],
      [38, 0],
    ],
    [
      [0, 0],
      [360, 0],
      [120, 80],
    ],
  ])
    expect(typeof parkFrame(atMap(points))).toBe('string');
});
