import {expect,it} from 'vitest';
import {classify,profiles} from './fourWay';
import catalogue from '@/data/streetPathArchetypes.json';
import {catalogueTreatment} from '@/components/viewer/globe/catalogueJunctionPolicy';
const host=profiles.find(p=>p.id==='calgary_collector_manual_v1')!;
it('every at-grade catalogue card resolves a joined surface against the collector',()=>{
  const failures:string[]=[];
  for(const row of catalogue.archetypes.filter(r=>catalogueTreatment(r)==='at grade')){
    const p=profiles.find(p=>p.id===row.variants[0]?.id);
    for(const v of row.variants)for(const angle of [15,90,165]){
      for(const arms of [3,4] as const)if(!p || !classify(host,{...p,id:v.id,widthM:row.typicalWidth_m},angle,arms).layout)
        failures.push(v.id+' at '+angle+' with '+arms+' arms');
    }
  }
  expect(failures).toEqual([]);
});
it('keeps drawable high-speed rail corridors out of at-grade road junctions', () => {
  const corridor = catalogue.archetypes.find(row => row.id === 'high_speed_rail_corridor')!;
  const pilot = profiles.find(profile => profile.id === 'student_high_speed_rail_line_v1')!;

  expect(corridor.shape).toBe('linear');
  expect(catalogueTreatment(corridor)).toBe('separate levels or specialist');
  expect(classify(host, pilot, 90).layout).toBeNull();
});
it('covers acute, obtuse and fractional turns, preserving collinear cases',()=>{
  for(const angle of [...Array.from({length:179},(_,i)=>i+1),44.25,89.75,90.25,142.5])
    expect(classify(host,host,angle).layout,'angle '+angle).toBeTruthy();
  for(const angle of [0,180])expect(classify(host,host,angle).layout).toBeFalsy();
});
