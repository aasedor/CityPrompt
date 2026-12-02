import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Mesh } from 'three';
import { classify, profiles, fourWayModel } from './fourWay';

it('classifies every native street pairing and verifies the generated mesh coordinates', () => {
  const rows = [['Through street', 'Cross street', 'Through width (m)', 'Cross width (m)', 'Angle', 'Result', 'Mesh count']];
  for (const [index, first] of profiles.entries()) {
    for (const second of profiles.slice(index)) {
      for (const angle of [60, 90, 120]) {
        const result = classify(first, second, angle);
        const group = fourWayModel(result);
        expect(group.children.length > 0).toBe(Boolean(result.layout));
        for (const mesh of group.children as Mesh[]) {
          expect(Array.from(mesh.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true);
          mesh.geometry.dispose();
          if (!Array.isArray(mesh.material)) mesh.material.dispose();
        }
        rows.push([first.title, second.title, String(first.widthM), String(second.widthM),
          String(angle), result.status, String(group.children.length)]);
      }
    }
  }
  if (process.env.JUNCTION_MATRIX_CSV) {
    const csv = rows.map(row => row.map(value => '"' + value.replace(/"/g, '""') + '"').join(',')).join('\n');
    writeFileSync(process.env.JUNCTION_MATRIX_CSV, csv);
  }
}, 60000);
