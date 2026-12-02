import type { StreetJunctionLayout } from './streetJunctionGeometry';

export type CornerVehicle = 'car' | 'bus' | 'delivery';
export interface CornerSetting { radius: number; vehicle: CornerVehicle; presetVersion?: 1 }
export type CornerSettings = Record<string, CornerSetting>;
export type XY = [number, number];
export interface CornerReturn {
  key: string; sx: number; sy: number; x: number; y: number;
  radius: number; maximum: number; requested: number; vehicle: CornerVehicle;
  landingRoom: number; arc: XY[]; origin: XY; tX: number; tY: number;
}
// Illustrative rigid vehicle envelopes (metres), measured from rear axle.
const vehicles = { car: [1.85, 3.7, .95], delivery: [2.5, 6.3, 1.8], bus: [2.55, 8.8, 3.2] };
export function cornersFor(layout: StreetJunctionLayout): CornerReturn[] {
  if (!layout.sections || !layout.cornerDesign || layout.pedestrianAxes?.some(Boolean)) return [];
  const [a,b] = layout.sections, shear = layout.shear ?? 0, scale = Math.hypot(1,shear);
  const corners: CornerReturn[] = [];
  for (const sx of [-1,1]) for (const sy of layout.sidesB) {
    const key = [sx,sy].join(','), x = sx<0 ? b.low : b.high, y = sy<0 ? a.low : a.high;
    const theta = Math.acos(sx*sy*shear/scale), factor = 1/Math.tan(theta/2);
    function edgeRoom(axis:number,side:number,edge:number,limit:number) {
      const track = layout.cycleBands?.[axis]?.find(b=>side<0?b.high<=edge:b.low>=edge);
      return track ? Math.min(limit,side*((side<0?track.high:track.low)-edge)-.3) : limit;
    }
    const roomX=edgeRoom(1,sx,x,layout.rowB-sx*x),roomY=edgeRoom(0,sy,y,layout.rowA-sy*y);
    const maximum = Math.max(0, Math.min(roomX,roomY*scale)/factor);
    const landingRoom=Math.min(roomX/scale,roomY)-1.8;
    const setting = layout.cornerDesign.settings?.[key];
    const target = setting?.radius;
    // Preserve the direct walking alignment for automatically generated corners.
    function available(axis:number,side:number,edge:number) {
      const band = layout.walkingBands?.[axis].filter(b=>side<0?b.high<=edge+.001:b.low>=edge-.001)
        .sort((a,b)=>side*(a.low-b.low))[0];
      return band ? Math.max(0,side*((band.low+band.high)/2-edge)-Math.min(1.5*(axis===1?scale:1),(band.high-band.low)/2)) : 1.46;
    }
    const auto = Math.min(layout.cornerDesign.preferred,maximum,available(1,sx,x)/factor,available(0,sy,y)*scale/factor);
    const requested = typeof target==='number' && Number.isFinite(target) ? Math.max(0,target) : auto;
    const radius = Math.min(maximum,requested), tX=radius*factor, tY=tX/scale;
    const vertex:XY=[x+shear*y,y], origin:XY=[vertex[0]+sx*tX,vertex[1]+sy*radius];
    const start=-sy*Math.PI/2, arc:XY[]=[];
    for(let i=0;i<=16;i++){
      const angle=start-sx*sy*(Math.PI-theta)*i/16;
      const wy=origin[1]+radius*Math.sin(angle);
      arc.push([origin[0]+radius*Math.cos(angle)-shear*wy,wy]);
    }
    arc[0]=[x+sx*tX,y]; arc[16]=[x,y+sy*tY];
    corners.push({landingRoom,key,sx,sy,x,y,radius,maximum,requested,vehicle:setting && Object.prototype.hasOwnProperty.call(vehicles,setting.vehicle)?setting.vehicle:'car',arc,origin,tX,tY});
  }
  return corners;
}
export function sweptPreview(c: CornerReturn,layout: StreetJunctionLayout,vehicle: CornerVehicle) {
  const [width,front,back]=vehicles[vehicle], shear=layout.shear??0;
  const poses=c.arc.map(([u,v],i)=>{
    const angle=c.radius>.001 ? Math.atan2(v-c.origin[1],u+shear*v-c.origin[0]) :
      -c.sy*Math.PI/2-c.sx*c.sy*(Math.PI-Math.acos(c.sx*c.sy*shear/Math.hypot(1,shear)))*i/16;
    const nx=Math.cos(angle),ny=Math.sin(angle),r=c.radius+width/2+.3;
    // A right turn rotates clockwise in the XY ground plane.
    return [[front,-width/2],[front,width/2],[-back,width/2],[-back,-width/2]].map(([l,w]):XY=>[
      c.origin[0]+(r+w)*nx+l*ny,c.origin[1]+(r+w)*ny-l*nx]);
  });
  const [a,b]=layout.sections!;
  function obstruction([x,y]:XY) {
    const u=x-shear*y;
    // Outside the shared intersection, keep the body on the turning
    // corner's half of each two-way carriageway.
    if ((u<b.low || u>b.high) && y*c.sy<0) return 'opposing lane';
    if ((y<a.low || y>a.high) && u*c.sx<0) return 'opposing lane';
    const inSpan=(s:number,axis:number)=>{const m=layout.medianBands?.[axis];return !m||s<=m.low||s>=m.high};
    if(y>=a.low&&y<=a.high && (inSpan(y,0) || u>=b.low&&u<=b.high))return undefined;
    if(layout.sidesB.includes(y>=0?1:-1) && u>=b.low&&u<=b.high && (inSpan(u,1) || y>=a.low&&y<=a.high))return undefined;
    if ((y>=a.low && y<=a.high && !inSpan(y,0)) || (u>=b.low && u<=b.high && !inSpan(u,1))) return 'median';
    return cornersForCached.some(k=> (u-k.x)*k.sx>=0 && (u-k.x)*k.sx<=k.tX &&
      (y-k.y)*k.sy>=0 && (y-k.y)*k.sy<=k.tY && Math.hypot(x-k.origin[0],y-k.origin[1])>=k.radius) ? undefined : 'curb or road edge';
  }
  const cornersForCached=cornersFor(layout);
  const steeringLimit = c.radius + width/2 + .3 < ({car:3.4, delivery:5.5, bus:7.5}[vehicle]);
  const hits:XY[]=[]; let firstObstacle:string|undefined;
  for (const poly of poses) for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length],n=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/.25);
    for(let j=0;j<n;j++){
      const point:XY=[p[0]+(q[0]-p[0])*j/n,p[1]+(q[1]-p[1])*j/n];
      const reason=obstruction(point);
      if(reason){firstObstacle??=reason;hits.push(point);break;}
    }
  }
  return {poses,hits,firstObstacle,steeringLimit,conflict:steeringLimit||hits.length>0};
}
export const cornerStudySource = 'City Prompt study presets v1 · informed by Calgary Complete Streets Guide (2014) and Toronto Curb Radii Guideline v1.1.1 (2018)';

export function turnDescription(vehicle:CornerVehicle, preview:ReturnType<typeof sweptPreview>){
  const name={car:'Car',bus:'Bus',delivery:'Delivery truck'}[vehicle];
  const details=[];
  if(preview.firstObstacle)details.push('first contact with '+preview.firstObstacle);
  if(preview.steeringLimit)details.push('turn tighter than the assumed steering limit');
  return name+' turn at this corner — '+(details.join(' and ')||'sampled envelope clears the modeled edges')+'.';
}
