import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import { EastNorthUpFrame } from '3d-tiles-renderer/r3f';
import type { SiteZone } from '@/types';
import { detectConnectedStreetIntersections } from '@/components/viewer/globe/streetGraphIntersections';
import { resolveStreetJunctionLayout } from '@/components/viewer/globe/streetJunctionGeometry';
import { extractZoneCenterline } from '@/utils/roadGeometry';
import { metersPerDegLon, METERS_PER_DEG_LAT } from '@/components/viewer/mapEngine/geoUtils';

export function StreetJunctionPreview({zone,zones,height}:{zone:SiteZone;zones:SiteZone[];height:number}){
  const preview=useMemo(()=>{
    const route=extractZoneCenterline(zone);
    const end=route[route.length-1];
    if(!end)return;
    const lonM=metersPerDegLon(end[1]);
    // Only evaluate nearby street pairs while the pointer moves.
    const nearby=zones.filter(z=>z.zone_type==='road' && z.id!==zone.id && !z.properties?._imported_from &&
      z.coordinates.length && [0,1].every(axis=>{
        const delta=2/(axis===0?lonM:METERS_PER_DEG_LAT);
        return z.coordinates.some(p=>p[axis]<=end[axis]+delta) && z.coordinates.some(p=>p[axis]>=end[axis]-delta);
      }));
    const network=[...nearby,{...zone,properties:{...zone.properties,junction_preview_candidate:true}}];
    if(network.length<2)return;
    for(const node of detectConnectedStreetIntersections(network,true)){
      if(!node.zoneIds.includes(zone.id) || Math.hypot((node.longitude-end[0])*lonM,(node.latitude-end[1])*METERS_PER_DEG_LAT)>2)continue;
      const layout=resolveStreetJunctionLayout(node,network);
      if(layout)return {node,layout,host:nearby.find(z=>node.zoneIds.includes(z.id))};
    }
  },[zone,zones]);
  if(!preview)return null;
  const {node,layout,host}=preview, c=Math.cos(layout.bearing),s=Math.sin(layout.bearing);
  return <EastNorthUpFrame lat={node.latitude*Math.PI/180} lon={node.longitude*Math.PI/180} height={height}>
    {layout.bounds.map((rect,index)=>{
      const points=[[rect.minX,rect.minY],[rect.maxX,rect.minY],[rect.maxX,rect.maxY],[rect.minX,rect.maxY],[rect.minX,rect.minY]]
        .map(([u,y]):[number,number,number]=>{const x=u+(layout.shear??0)*y;return [c*x-s*y,s*x+c*y,.4];});
      return <Line key={index} points={points} lineWidth={2} color="#e6a331" depthTest={false} raycast={()=>null}/>;
    })}
    <Html center position={[0,0,4]} style={{pointerEvents:'none',whiteSpace:'nowrap'}}>
      <span className="rounded bg-slate-950 px-2 py-1 text-xs text-white">Connect to {host?.name || 'street'}</span>
    </Html>
  </EastNorthUpFrame>;
}
