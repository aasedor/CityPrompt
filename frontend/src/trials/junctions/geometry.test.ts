import {describe,it,expect} from 'vitest';
import clipping, {type MultiPolygon} from 'polygon-clipping';
import {build,initial,point,valid} from './geometry';
function area(p:MultiPolygon){
 return p.reduce((total,poly)=>total+poly.reduce((n,ring)=>n+ring.slice(1).reduce((a,b,i)=>a+(ring[i][0]*b[1]-b[0]*ring[i][1])/2,0),0),0);
}
describe('curved junction trials',()=>{
 for(const inside of [false,true]) for(const radius of [32,48,64]) for(const station of [-15,0,15]){
  it(`joins a T from ${inside?'inside':'outside'} at ${station} m on a ${radius} m radius`,()=>{
   const layers=build({...initial,radius,station,inside});
   const road=layers[0].polygons,cycle=layers[1].polygons,walk=layers[2].polygons;
   expect(road.length).toBe(inside?1:2); // crossing the cycle band splits the outer road mesh
   for(const [a,b] of [[road,cycle],[walk,cycle],[walk,road]])expect(Math.abs(area(clipping.intersection(a,b)))).toBeLessThan(.001);
   expect(area(walk)).toBeGreaterThan(300);
  });
 }
 it('keeps the carriageway and cycle track fixed when widening the outer sidewalk',()=>{
  const a=build(initial),b=build({...initial,sidewalk:5});
  expect(b.slice(0,2)).toEqual(a.slice(0,2));expect(area(b[2].polygons)).toBeGreaterThan(area(a[2].polygons)+100);
 });
 it('connects the station walk at ground level and keeps the rail elevated after reshaping',()=>{
  for(const radius of [32,64])for(const station of [-15,15]){
   const l=build({...initial,scene:'station',radius,station});
   expect(l[2].polygons).toHaveLength(2); // two sidewalks; entrance walk joins the outer one
   const contact=clipping.intersection(l[2].polygons,[[[17.9,39.6],[18.1,39.6],[18.1,39.9],[17.9,39.9]]]);
   expect(area(contact)).toBeGreaterThan(.05);
   expect(l.find(x=>x.name==='Elevated rail deck')!.z).toBeGreaterThan(5);
   expect(l.find(x=>x.name==='Station entrance')!.polygons[0][0][0]).toEqual([14,40]);
  }
 });
 it('rejects malformed saved state and keeps direction edits confined to markings',()=>{
  expect(valid({...initial,radius:null})).toBe(false);
  expect(build({...initial,reversed:true}).slice(0,3)).toEqual(build(initial).slice(0,3));
  expect(point(48,0,3)).toEqual([0,3]);
 });
});
