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
      expect(group.getObjectByName('crosswalks')).toBeDefined();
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
