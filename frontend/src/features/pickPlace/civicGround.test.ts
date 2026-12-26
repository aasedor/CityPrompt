import { describe, expect, it } from 'vitest';
import trial from '@/data/civicTrial.json';
import { civicGroundProfile, civicFloorHeightAt, type CivicGroundProfile } from './civicGround';

const models = trial.filter(model => model.footprint.length > 0);

describe('measured civic footprints and walking surfaces', () => {
  it('binds a structural footprint and an exterior approach to each of the six layered model revisions', () => {
    expect(models).toHaveLength(6);
    for (const model of models) {
      const profile = civicGroundProfile(model.id, model.revision);
      expect(profile?.footprint.length, model.id).toBeGreaterThan(0);
      expect(profile?.planes.some(surface => surface.layer !== 'main'), model.id).toBe(true);
      expect(civicGroundProfile(model.id, 'stale-revision')).toBeUndefined();
    }
  });

  it('uses the waterpark deck elevation when selected and keeps a walker on that level', () => {
    const model = models.find(row => row.id === 'civic_destination_station_springs')!;
    const profile = civicGroundProfile(model.id, model.revision)!;
    const available = () => true;
    expect(civicFloorHeightAt(profile, [-9, 18], 0, available, 3.15)).toBeCloseTo(3.15);
    expect(civicFloorHeightAt(profile, [-9, 18], 3.14, available)).toBeCloseTo(3.15);
    expect(civicFloorHeightAt(profile, [-9, 18], 0, available, 21)).toBeNull();
  });

  it('walks the treads over a lower overlapping floor in both directions', () => {
    const tile = (left: number, right: number): [number, number][][] => [
      [[left, -1], [right, -1], [right, 1], [left, 1]],
    ];
    const profile = {
      id: 'test', revision: 'test', origin: [0, 0, 0], footprint: [],
      walkBounds: [-1, -1, 3, 1], ramps: [], slides: [],
      planes: [
        { layer: 'main', height: 0, polygons: [tile(-1, 3)] },
        { layer: 'main', height: .18, stair: true, polygons: [tile(0, 1)] },
        { layer: 'main', height: .36, stair: true, polygons: [tile(1, 2)] },
        { layer: 'main', height: .54, polygons: [tile(2, 3)] },
      ],
    } as CivicGroundProfile;
    const choose = (x: number, previous: number, picked?: number) =>
      civicFloorHeightAt(profile, [x, 0], previous, () => true, picked);
    expect(choose(.5, 0)).toBe(.18);
    expect(choose(1.5, .18)).toBe(.36);
    expect(choose(2.5, .36)).toBe(.54);
    expect(choose(1.5, .54)).toBe(.36);
    expect(choose(.5, .36)).toBe(.18);
    expect(choose(-.5, .18)).toBe(0);
    expect(choose(.5, 0, 0)).toBe(0);
    expect(choose(2.5, 0)).toBe(0);
  });

  it.each([
    ['civic_destination_winterlight_cove', 20, -43, -36.6, .18, 2, 11],
    ['civic_destination_lantern_lagoon', -22.6, -44.3, -36.65, .18, 2, 11],
    ['civic_destination_station_springs', -44, -44, -35.4, .18, 3.15, 18],
  ] as const)('follows the public entry stair in both directions for %s', (id, x, bottom, top, dry, wet, treads) => {
    const model = models.find(row => row.id === id)!;
    const profile = civicGroundProfile(id, model.revision)!;
    const count = Math.ceil((top - bottom) / .07);
    const path = Array.from({ length: count + 1 }, (_, index): [number, number] => [
      x - profile.origin[0],
      bottom + (top - bottom) * index / count + profile.origin[2],
    ]);
    const walk = (points: [number, number][], initial: number) => {
      let height = initial;
      const visited = new Set<number>();
      for (const point of points) {
        const next = civicFloorHeightAt(profile, point, height, () => true);
        expect(next, `ground at ${point} from ${height} m`).not.toBeNull();
        height = next!;
        visited.add(height);
      }
      expect(visited.size).toBeGreaterThanOrEqual(treads + 1);
      return height;
    };
    expect(walk(path, dry)).toBeCloseTo(wet);
    expect(walk(path.reverse(), wet)).toBeCloseTo(dry, 1);
  });

  it.each([1, -1])('follows the Winterlight entry ramp over the dry slab, side %d', side => {
    const model = models.find(row => row.id === 'civic_destination_winterlight_cove')!;
    const profile = civicGroundProfile(model.id, model.revision)!;
    let height = .18;
    for (let step = 0; step <= 120; step++) {
      const x = side * (79.7 - step / 3);
      const next = civicFloorHeightAt(profile, [x - profile.origin[0], -39.6 + profile.origin[2]], height, () => true);
      expect(next).not.toBeNull();
      expect(next).toBeGreaterThanOrEqual(height - .01);
      height = next!;
    }
    expect(height).toBeCloseTo(2, 1);
  });

  it.each([
    ['civic_destination_winterlight_cove', [0, -61.4], .17, 'main'],
    ['civic_destination_lantern_lagoon', [17, 6.9], 2, 'main'],
  ] as const)('keeps the authored pedestrian approach available for %s', (id, [x, y], elevation, layer) => {
    const model = models.find(row => row.id === id)!;
    const profile = civicGroundProfile(id, model.revision)!;
    expect(civicFloorHeightAt(profile, [x, y], elevation, visible => visible === layer)).toBeCloseTo(elevation);
  });

  it('accepts submillimetre datum rounding at the Rail Yards entrance without allowing a larger step', () => {
    const model = models.find(row => row.id === 'civic_destination_rail_yards_exchange')!;
    const profile = civicGroundProfile(model.id, model.revision)!;
    expect(civicFloorHeightAt(profile, [.6, -30.6], -.04008, () => true)).toBeCloseTo(.24);
    expect(civicFloorHeightAt(profile, [.6, -30.6], -.042, () => true)).toBeNull();
  });
});
