import { expect, it } from 'vitest';
import { Box3, Mesh, Raycaster, Vector3 } from 'three';
import { buildingEnvelope, defaults, heightOf, isCourt, readBrief, validDesign } from './design';
import { courtLevel, courtRing } from './courtPlan';
import { designModel, disposeModel } from './geometry';

const brief =
  'Six-storey mixed-use garden court, 48 by 34 m. Round both wings, step them back into planted terraces, with pale brick, projecting balconies, timber eaves, shops below and the main entrance in the centre.';
const study = readBrief(defaults.building, brief).design;
it('uses a distinct, editable form and never inflates a small plot to fit it', () => {
  expect(study).toMatchObject({
    width: 48,
    depth: 34,
    storeys: 6,
    form: 'garden court',
    roof: 'terrace',
    balconyStyle: 'projecting',
    use: 'mixed use',
    cladding: 'brick',
    eaves: 'timber',
    entry: 'centre',
  });
  if (!isCourt(study)) throw Error();
  expect(buildingEnvelope(study).gfa).toBe(4535.89);
  expect(validDesign({ ...study, roof: 'gable' })).toBe(false);
  expect(validDesign({ ...study, form: 'mystery' })).toBe(false);
  const tooSmall = readBrief(study, '20 x 14 m').design;
  expect(tooSmall.width).toBe(20);
  expect(validDesign(tooSmall)).toBe(false);
  expect(validDesign(readBrief(tooSmall, 'straight block').design)).toBe(true);
  expect(validDesign({ ...defaults.park, form: 'garden court' })).toBe(false);
});

it('keeps curved galleries in bounds and the entrance open across the permitted sizes', () => {
  if (!isCourt(study)) throw Error();
  for (const width of [26, 34, 48, 60])
    for (const depth of [18, 23, 34, 50])
      for (const storeys of [3, 4, 5, 6, 7, 8]) {
        const dims = { width, depth, storeys };
        const floors = Array.from({ length: storeys }, (_, i) => courtLevel(dims, i));
        expect(floors[floors.length - 1]).toMatchObject({ left: 0, right: 0 });
        for (const plan of floors) {
          const ring = courtRing(plan, 1.65);
          expect(
            ring.every(({ x, z }, i) => {
              const next = ring[(i + 1) % ring.length];
              return (
                Math.abs(x) < width / 2 &&
                Math.abs(z) < depth / 2 &&
                Math.hypot(next.x - x, next.z - z) > 0.001
              );
            }),
          ).toBe(true);
        }
      }
});
it('opens the garden to the sky between separate wings and keeps the canopy on the ground floor', () => {
  if (!isCourt(study)) throw Error();
  for (const d of [
    study,
    { ...study, width: 26, depth: 18, storeys: 3 },
    { ...study, width: 60, depth: 50, storeys: 8 },
  ]) {
    const model = designModel(d);
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    expect(bounds.min.y).toBeCloseTo(0, 5);
    expect(size.x).toBeCloseTo(d.width, 4);
    expect(size.z).toBeCloseTo(d.depth, 4);
    expect(size.y).toBeCloseTo(heightOf(d), 4);
    expect(model.children.length).toBeLessThan(25);
    expect(model.children.every((m) => m instanceof Mesh && m.castShadow && m.receiveShadow)).toBe(true);
    const ray = (x: number, z: number) =>
      new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0)).intersectObject(model)[0].point.y;
    const plan = courtLevel(d, 0);
    expect(ray(0, plan.join + plan.rear * 0.8)).toBeLessThan(0.2);
    expect(ray(0, plan.join + 1)).toBeGreaterThan(3);
    const jamb = new Raycaster(new Vector3(0, 1.6, plan.join + 1.2), new Vector3(0, 0, -1)).intersectObject(
      model,
    )[0].point;
    expect(jamb.z - plan.join).toBeCloseTo(0.058, 3);
    expect(ray(plan.half - plan.wing / 2, plan.join + 2)).toBeGreaterThan(4);
    expect(ray(-plan.half + plan.wing / 2, plan.join + 2)).toBeGreaterThan(4);
    disposeModel(model);
  }
}, 20000);

it('can remove projecting galleries while keeping usable garden setbacks', () => {
  if (!isCourt(study)) throw Error();
  const plan = courtLevel(study, 0);
  const model = designModel({ ...study, balconies: false });
  const hit = (x: number, z: number) =>
    new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0)).intersectObject(model)[0].point.y;
  expect(hit(plan.half + 1, -plan.rear / 2)).toBeLessThan(0.2);
  expect(hit(-plan.half + plan.wing / 2, plan.join + plan.left - 0.5)).toBeGreaterThan(4.2);
  disposeModel(model);
}, 10000);
