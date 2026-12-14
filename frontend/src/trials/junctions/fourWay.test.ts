import { describe, it, expect } from 'vitest';
import { Mesh } from 'three';
import { classify, profiles, fourWayModel } from './fourWay';

describe('four-way archetype trials', () => {
  for (const angle of [60,90,120]) {
    it('joins a main street and pedestrian market at ' + angle + ' degrees', () => {
      const result = classify(profiles[0],profiles[1],angle);
      expect(result.layout?.sidesB).toHaveLength(2);
      expect(result.layout?.pedestrianAxes?.filter(Boolean)).toHaveLength(1);
      const group = fourWayModel(result);
      const paint = (group.getObjectByName('crosswalks') as Mesh).geometry.getAttribute('position');
      const theta = angle * Math.PI / 180;
      // Each end must land in one of Market Street's two 2.5 m walking
      // bands. The intervening furniture strip is not a pedestrian landing.
      for (let i = 0; i < paint.count; i++) {
        const offset = Math.abs(-Math.sin(theta) * paint.getX(i) + Math.cos(theta) * paint.getY(i));
        expect(offset).toBeGreaterThanOrEqual(6.5 - .001);
        expect(offset).toBeLessThanOrEqual(9 + .001);
      }
      const pads = (group.getObjectByName('tactilePads') as Mesh).geometry.getAttribute('position');
      expect(pads.count).toBe(4 * 6);
      for (let i = 0; i < pads.count; i += 6) {
        const offsets = Array.from({length: 6}, (_, j) =>
          -Math.sin(theta) * pads.getX(i + j) + Math.cos(theta) * pads.getY(i + j));
        expect(Math.abs((Math.max(...offsets) + Math.min(...offsets)) / 2)).toBeCloseTo(7.75, 3);
      }
      for (let i = 0; i < paint.count; i += 6) {
        const ys = Array.from({ length: 6 }, (_, j) => paint.getY(i + j));
        expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(.6);
      }
      expect(group.getObjectByName('promenadePaving')).toBeDefined();
      for (const mesh of group.children as Mesh[]) {
        expect(Array.from(mesh.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true);
        mesh.geometry.dispose();
      }
    });
  }
  it('keeps elevated rail out of a ground-level four-way join', () => {
    const rail = profiles.find(p => p.id === 'skytrain_elevated_corridor_v0')!;
    expect(classify(profiles[0],rail,90).layout).toBeFalsy();
  });
});
