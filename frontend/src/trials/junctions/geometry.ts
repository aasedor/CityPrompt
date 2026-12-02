import clipping, { type Pair, type Polygon, type MultiPolygon } from 'polygon-clipping';

export interface Trial {
  scene: 'collector' | 'station';
  radius: number;
  station: number; // metres along the reference arc, relative to its midpoint
  inside: boolean;
  sidewalk: number;
  reversed: boolean;
}
export const initial: Trial = { scene:'collector', radius:48, station:0, inside:false, sidewalk:3, reversed:false };
export const entrance: Pair = [18,40];
export function valid(v: unknown): v is Trial {
  if (!v || typeof v !== 'object') return false;
  const s = v as Trial;
  return ['collector','station'].includes(s.scene) && Number.isFinite(s.radius) && s.radius>=32 && s.radius<=64 &&
    Number.isFinite(s.station) && Math.abs(s.station)<=15 && Number.isFinite(s.sidewalk) && s.sidewalk>=2 && s.sidewalk<=5 &&
    typeof s.inside==='boolean' && typeof s.reversed==='boolean';
}
export function point(radius:number, station:number, offset:number): Pair {
  const a=station/radius;
  return [Math.round(1000*(radius+offset)*Math.sin(a))/1000,Math.round(1000*((radius+offset)*Math.cos(a)-radius))/1000];
}
function arcBand(radius:number, low:number, high:number):Polygon {
  const side=(d:number)=>Array.from({length:97},(_,i)=>point(radius,(i/96-.5)*70,d));
  return [[...side(low),...side(high).reverse()]];
}
function strip(a:Pair,b:Pair,half:number):Polygon {
  const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy);
  const nx=-dy/length*half, ny=dx/length*half;
  return [[[a[0]+nx,a[1]+ny],[b[0]+nx,b[1]+ny],[b[0]-nx,b[1]-ny],[a[0]-nx,a[1]-ny]]];
}
// The union library returns counterclockwise exterior rings. Round only
// re-entrant corners where the branch carriageway meets the curved host.
function cornerReturns(drive:MultiPolygon, centre:Pair):MultiPolygon {
  return drive.map(([outline,...holes])=>{
    const ring=outline.slice(0,-1), distances=[0];
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      distances.push(distances[i]+Math.hypot(b[0]-a[0],b[1]-a[1]));
    }
    const length=distances[ring.length];
    const wrap=(d:number)=>(d%length+length)%length;
    function at(d:number):Pair{
      const station=wrap(d);
      const i=distances.findIndex((end,j)=>j>0 && end>station)-1;
      const j=(i+1)%ring.length,t=(station-distances[i])/(distances[i+1]-distances[i]);
      return [ring[i][0]+t*(ring[j][0]-ring[i][0]),ring[i][1]+t*(ring[j][1]-ring[i][1])];
    }
    const corners=ring.flatMap((p,i)=>{
      if(Math.hypot(p[0]-centre[0],p[1]-centre[1])>7)return [];
      const a=ring[(i-1+ring.length)%ring.length],b=ring[(i+1)%ring.length];
      const ax=a[0]-p[0],ay=a[1]-p[1],bx=b[0]-p[0],by=b[1]-p[1];
      return ax*by-ay*bx>0.75*Math.hypot(ax,ay)*Math.hypot(bx,by)?[i]:[];
    });
    const samples=ring.map((p,i)=>({d:distances[i],p})).filter(({d})=>
      !corners.some(i=>Math.min(wrap(d-distances[i]),wrap(distances[i]-d))<=1.8));
    for(const i of corners){
      const d=distances[i], start=at(d-1.8),end=at(d+1.8),p=ring[i];
      for(let j=0;j<=12;j++){
        const t=j/12,u=1-t;
        samples.push({d:wrap(d-1.8+3.6*t),p:[u*u*start[0]+2*u*t*p[0]+t*t*end[0],u*u*start[1]+2*u*t*p[1]+t*t*end[1]]});
      }
    }
    return [samples.sort((a,b)=>a.d-b.d).map(s=>s.p),...holes];
  });
}
export interface Layer {name:string; color:string; z:number; depth:number; polygons:MultiPolygon}
export function build(s:Trial):Layer[] {
  if (!valid(s)) throw Error('Invalid junction trial');
  const road=arcBand(s.radius,-3.2,3.2), cycle=arcBand(s.radius,3.2,5.2);
  const envelope=arcBand(s.radius,-6.2,5.2+s.sidewalk);
  const junction=point(s.radius,s.station,0);
  const side=s.scene==='station' || !s.inside ? 1 : -1;
  const end=s.scene==='station'?entrance:point(s.radius,s.station,side*29);
  const layers:Layer[]=[];
  function add(name:string,color:string,z:number,depth:number,polygons:MultiPolygon){
    if(polygons.length)layers.push({name,color,z,depth,polygons});
  }
  let drive:MultiPolygon=[road], walks:MultiPolygon;
  if(s.scene==='collector'){
    const branch=strip(junction,end,3);
    drive=cornerReturns(clipping.union(road,branch),junction);
    // Use both actual carriageway boundaries. The inside and outside corners
    // have different trim points even when the branch has the same width.
    walks=clipping.difference(clipping.union(envelope,strip(junction,end,5)),drive,cycle);
  } else {
    const attachment=point(s.radius,s.station,5.2+s.sidewalk/2);
    const outerWalk=arcBand(s.radius,5.2,5.2+s.sidewalk);
    const innerWalk=arcBand(s.radius,-6.2,-3.2);
    const stationForecourt:Polygon=[[[14,40],[22,40],[22,46],[14,46]]];
    const connected=clipping.difference(clipping.union(outerWalk,strip(attachment,end,1.5)),stationForecourt);
    walks=[innerWalk,...connected];
  }
  add('Roadway','#4d5558',0,.10,clipping.difference(drive,cycle));
  add('Cycle track','#558571',0,.10,[cycle]);
  add('Walking surfaces','#d3c9b6',0,.23,walks);
  for(const st of [-26,24])for(const offset of [-1.6,1.6]){
    const sign=(offset<0 || s.reversed)?1:-1;
    const tip=point(s.radius,st+1.1*sign,offset);
    add('Lane arrow','#f7ecd1',.101,.007,[[[tip,point(s.radius,st-sign*.55,offset+.45),point(s.radius,st-sign*.55,offset-.45)]]]);
  }
  if(s.scene==='station'){
    add('Station entrance','#bb966b',0,.23,[[[[14,40],[22,40],[22,46],[14,46]]]]);
    add('Elevated rail deck','#687882',6,.6,[[[[-40,26],[40,26],[40,30],[-40,30]]]]);
    for(const x of [-30,-9,31])add('Rail pier','#819092',0,6,[[[[x-0.6,27],[x+.6,27],[x+.6,29],[x-.6,29]]]]);
    for(const y of [27,29])add('Rail','#37434b',6.6,.12,[[[[-40,y-.09],[40,y-.09],[40,y+.09],[-40,y+.09]]]]);
  }
  return layers;
}
