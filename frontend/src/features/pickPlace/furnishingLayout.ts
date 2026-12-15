import type {CustomSection} from './customStreetSection';
import {sectionOnly, type Placement} from './sectionDetailCatalogue';

interface Occurrence {key:string; distance:number; band:number; slot:number}
interface Run {start:number;end:number;placement:Placement;segments:{start:number;band:number;slot:number}[]}

// A copied station carries the same furnishing key. Continue the spacing through it.
export function furnishingLayout(design:CustomSection,length:number):Occurrence[] {
  if(length<.01)return [];
  const stations=[{at:0,bands:design.bands},...(design.stations??[])];
  const runs:Run[]=[];
  let previous=new Map<string,Run>();
  stations.forEach((station,index)=>{
    const start=station.at*length/100,end=(stations[index+1]?.at??100)*length/100;
    const next=new Map<string,Run>();
    function add(placement:Placement|undefined,band:number,slot:number) {
      if(!placement)return;
      let run=previous.get(placement.key);
      if(!run || run.placement.spacing!==placement.spacing) {
        run={start,end,placement,segments:[]};
        runs.push(run);
      }
      run.end=end;
      run.segments.push({start,band,slot});
      next.set(placement.key,run);
    }
    station.bands.forEach((band,i)=>{
      if(band.fixture)add(band.fixturePlacement,i,-1);
      band.details?.forEach((item,j)=>{ if (!sectionOnly(item.id)) add(item.placement,i,j); });
    });
    previous=next;
  });
  return runs.flatMap(({start,end,placement,segments})=>{
    const span=end-start;
    const count=placement.spacing ? Math.max(1,Math.floor(span/placement.spacing)) : 1;
    const first=start+(span-(count-1)*placement.spacing)/2;
    let segment=0;
    return Array.from({length:count},(_,i)=>{
      const distance=first+i*placement.spacing;
      while(segment+1<segments.length && distance>=segments[segment+1].start)segment++;
      return {key:placement.key,distance,band:segments[segment].band,slot:segments[segment].slot};
    });
  });
}

export function blockPoints(route?:number[][]) {
  const coords=route?.filter(p=>p.length>=2 && p.every(Number.isFinite)),base=coords?.[0];
  return base && coords!.length>=2 ? coords!.map(p=>({
    x:(p[0]-base[0])*111320*Math.cos(base[1]*Math.PI/180),y:(p[1]-base[1])*111320
  })) : [{x:0,y:0},{x:0,y:50}];
}
