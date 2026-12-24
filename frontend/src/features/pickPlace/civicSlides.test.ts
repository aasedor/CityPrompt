import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import trial from '@/data/civicTrial.json';
import { civicFloorHeightAt, civicGroundProfile } from './civicGround';
import { civicSlideRoutes, nearestCivicSlide, prepareCivicSlidePath } from './civicSlides';

const models = trial.filter(model => model.footprint.length > 0);

describe('civic water slide routes', () => {
  it('offers only registered flumes and returns to a measured walking surface', () => {
    const waterparks = models.filter(model => model.variant.startsWith('civic_waterpark_'));
    expect(waterparks).toHaveLength(3);
    for (const model of waterparks) {
      const routes = civicSlideRoutes(model.id, model.revision);
      const profile = civicGroundProfile(model.id, model.revision)!;
      expect(routes).toHaveLength(7);
      expect(civicSlideRoutes(model.id, 'different revision')).toEqual([]);
      expect(routes.some(route => route.name === 'Amber spiral')).toBe(true);
      for (const route of routes) {
        expect(nearestCivicSlide(routes, route.launch)?.route).toBe(route);
        expect(nearestCivicSlide(routes, route.landing)?.route).toBe(route);
        const [east, north, deck] = route.landing;
        expect(nearestCivicSlide(routes, [east, north, deck - 2])).toBeNull();
        expect(civicFloorHeightAt(profile, [east, north], deck, layer => layer === 'main')).toBeCloseTo(deck);
        expect(route.points.every((point, i) => i === 0 || point[2] <= route.points[i - 1][2])).toBe(true);
      }
    }
  });

  it('advances evenly between differently spaced mesh stations', () => {
    const points = [[0, 0, 0], [2, 0, 0], [2, 6, 0]].map(([x, y, z]) => new Vector3(x, y, z));
    const path = prepareCivicSlidePath(points);
    const target = new Vector3();
    expect(path.length).toBe(8);
    expect(path.at(-.1, target).toArray()).toEqual([0, 0, 0]);
    expect(path.at(4, target).toArray()).toEqual([2, 2, 0]);
    expect(path.at(99, target).toArray()).toEqual([2, 6, 0]);
  });
});
