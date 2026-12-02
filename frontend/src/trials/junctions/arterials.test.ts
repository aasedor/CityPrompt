import { expect, it } from 'vitest';
import { Mesh } from 'three';
import { classify, fourWayModel, profiles } from './fourWay';

const collector = profiles.find(p => p.id === 'calgary_collector_manual_v1')!;
for (const arterial of profiles.filter(p => p.id.startsWith('calgary_arterial_'))) {
  for (const angle of [60, 90, 120]) {
    it(arterial.title + ' × Collector at ' + angle + '°', () => {
      const result = classify(arterial, collector, angle);
      expect(result.layout?.sidesB).toHaveLength(2);
      const median = result.layout!.medianBands![0]!;
      const model = fourWayModel(result);
      const paint = (model.getObjectByName('crosswalks') as Mesh).geometry.getAttribute('position');
      const theta = angle * Math.PI / 180;
      const seen = new Set<string>();
      for (let i=0; i<paint.count; i+=6) {
        const xs = Array.from({length:6}, (_,j) => paint.getX(i+j));
        const ys = Array.from({length:6}, (_,j) => paint.getY(i+j));
        const acrossArterial = Math.max(...ys)-Math.min(...ys)<.8;
        if (acrossArterial) {
          expect(Math.max(...ys) <= median.low || Math.min(...ys) >= median.high).toBe(true);
          seen.add('arterial'+Math.sign(-Math.sin(theta)*xs[0]+Math.cos(theta)*ys[0]));
        } else {
          const band = result.layout!.walkingBands![0].find(b =>
            Math.min(...ys)>=b.low-.001 && Math.max(...ys)<=b.high+.001);
          expect(band).toBeDefined();
          seen.add('collector'+Math.sign(ys[0]));
        }
      }
      expect(seen.size).toBe(4);
      for (const mesh of model.children as Mesh[]) {
        mesh.geometry.dispose();
        if (!Array.isArray(mesh.material)) mesh.material.dispose();
      }
    });
  }
}
