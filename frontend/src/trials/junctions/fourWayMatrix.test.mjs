import { it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import {isSpecialistStreet} from '@/components/viewer/globe/specialistStreetProgram';
import { classify, profiles, fourWayModel } from './fourWay';

const usesAtGradeJunction = profile => !isSpecialistStreet(profile.id)
  && profile.sourceArchetypeId !== 'high_speed_rail_corridor';

it('classifies every native street pairing and verifies the generated mesh coordinates', () => {
  const rows = [['Through street', 'Cross street', 'Through width (m)', 'Cross width (m)', 'Angle', 'Result', 'Mesh count']];
  for (const [index, first] of profiles.entries()) {
    for (const second of profiles.slice(index)) {
      for (const angle of [60, 90, 120]) {
        const result = classify(first, second, angle);
        expect(Boolean(result.layout),first.id+' × '+second.id+' at '+angle)
          .toBe(usesAtGradeJunction(first) && usesAtGradeJunction(second));
        const group = fourWayModel(result);
        expect(group.children.length > 0).toBe(Boolean(result.layout));
        for (const mesh of group.children) {
          expect(mesh.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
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
}, 600000);

it('keeps backend admission in sync with all at-grade catalogue variants',async()=>{
  const {default:catalogue}=await import('@/data/streetPathArchetypes.json');
  const {catalogueTreatment}=await import('@/components/viewer/globe/catalogueJunctionPolicy');
  const {readFileSync}=await import('node:fs');
  const path='../backend/app/data/junction_street_sections.json';
  const expected=Object.fromEntries(catalogue.archetypes.filter(row=>catalogueTreatment(row)==='at grade')
    .map(row=>[row.id,{width:row.typicalWidth_m,variants:row.variants.map(v=>v.id)}]));
  if(process.env.UPDATE_JUNCTION_CATALOGUE==='1')writeFileSync(path,JSON.stringify(expected,null,2)+'\n');
  expect(JSON.parse(readFileSync(path,'utf8'))).toEqual(expected);
});
