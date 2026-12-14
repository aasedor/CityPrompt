import { expect, it } from 'vitest';
import bounds from '@/data/nativeStreetModuleBounds.json';
import { nativeStreetPilot, placeNativeStreetModules } from '@/components/viewer/globe/nativeStreetPilot';
import { streetJunctionOverlapsFootprint } from '@/components/viewer/globe/streetJunctionGeometry';
import { classify, profiles } from './fourWay';
import { junctionFurniturePoses } from './junctionFurniture';

it.each([
  ['student_school_street_v1', 'student_quiet_residential_street_v1', 75, 3],
  ['student_cycle_avenue_v1', 'student_main_street_v1', 90, 4],
  ['student_market_street_v1', 'student_green_alley_v1', 60, 3],
  ['student_grass_tram_avenue_v1', 'student_compact_one_way_shopping_street_v1', 105, 4],
  ['student_separated_walking_cycling_greenway_v1', 'student_rain_garden_residential_street_v1', 70, 4],
] as const)('keeps authored furniture outside the %s × %s junction', (a, b, angle, arms) => {
  const profile = (id: string) => profiles.find(p => p.id === id)!;
  const result = classify(profile(a), profile(b), angle, arms);
  const poses = junctionFurniturePoses(result);
  const unfiltered = result.approaches.flatMap(({zone, route}) =>
    placeNativeStreetModules(nativeStreetPilot(String(zone.properties?.road_selected_variant_id))!, route));
  expect(poses.length).toBeGreaterThan(0);
  expect(poses.length).toBeLessThan(unfiltered.length);
  for (const pose of poses) {
    const [min, max] = bounds[pose.sha256 as keyof typeof bounds].plan;
    const ring = [[min[0],min[1]], [max[0],min[1]], [max[0],max[1]], [min[0],max[1]]]
      .map(([x,y]) => ({
        x: pose.x + pose.scale*(x*Math.cos(pose.yaw)-y*Math.sin(pose.yaw)),
        y: pose.y + pose.scale*(x*Math.sin(pose.yaw)+y*Math.cos(pose.yaw)),
      }));
    expect(streetJunctionOverlapsFootprint(result.layout!, ring), pose.kind).toBe(false);
  }
});
