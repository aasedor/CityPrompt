import { Html, Line } from '@react-three/drei';
import { useSiteZones } from '@/hooks/useSiteZones';
import type { SiteZone } from '@/types';
import { cornerStudySource, cornersFor, sweptPreview, type CornerSetting, type CornerVehicle, type XY } from './streetCornerReturn';
import type { StreetJunctionLayout } from './streetJunctionGeometry';

export function StreetCornerEditor({layout, cornerKey, owner, nodeId, change, close, lift}: {
  layout: StreetJunctionLayout; cornerKey: string; owner: SiteZone; nodeId: string;
  change: (s:CornerSetting)=>void; close:()=>void; lift:(x:number,y:number)=>number;
}) {
  const { updateZone }=useSiteZones(owner.project_id);
  const corner=cornersFor(layout).find(c=>c.key===cornerKey);
  if(!corner)return null;
  const sweep=sweptPreview(corner,layout,corner.vehicle);
  const rotate=([x,y]:XY):[number,number,number]=>{
    const c=Math.cos(layout.bearing),s=Math.sin(layout.bearing);
    const east=c*x-s*y,north=s*x+c*y;
    return [east,north,lift(east,north)+.4];
  };
  const anchor=rotate(corner.origin);
  return <>
    {sweep.poses.filter((_,i)=>i%2===0).map((p,i)=><Line key={i} points={[...p,p[0]].map(rotate)}
      color={sweep.conflict?'#d45735':'#277c70'} lineWidth={1.2} />)}
    {sweep.hits.map((p,i)=><mesh key={'hit'+i} position={rotate(p)}><sphereGeometry args={[.12,6,4]}/><meshBasicMaterial color="#e83c24"/></mesh>)}
    <Html position={anchor} zIndexRange={[50,40]}><div onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}
      style={{background:'#fffdf6',color:'#183e34',padding:12,borderRadius:8,width:240,font:'14px system-ui'}}>
      <strong>Edit curb return</strong>
      <label style={{display:'block'}}>Radius {corner.requested.toFixed(1)} m
        <input aria-label="Corner radius" type="range" min="0" max="15" step=".25" value={corner.requested}
          onChange={e=>change({radius:+e.target.value,vehicle:corner.vehicle})}/></label>
      <label>Turning vehicle <select value={corner.vehicle} onChange={e=>change({radius:corner.requested,vehicle:e.target.value as CornerVehicle})}>
        <option value="car">Car</option><option value="delivery">Delivery truck</option><option value="bus">Bus</option>
      </select></label>
      <p role="status">{corner.requested>corner.maximum?'Radius exceeds the available corner. Maximum '+corner.maximum.toFixed(1)+' m.':
        sweep.conflict?'Vehicle envelope crosses a curb, median or opposing half of the road, or exceeds the assumed steering limit.':'Sampled rigid vehicle clears the modeled curb and median.'}</p>
      <p>{corner.landingRoom<1.5?'Check landing space. Less than the 1.5 m study allowance remains behind the ramp.':'The 1.5 m study landing allowance fits behind the ramp.'}</p>
      <small>{cornerStudySource}</small><br/>
      <button disabled={updateZone.isPending || corner.requested>corner.maximum || sweep.conflict}
        onClick={()=>updateZone.mutate({zoneId:owner.id,data:{},cornerEdit:{node:nodeId,key:corner.key,
          setting:{radius:corner.requested,vehicle:corner.vehicle,presetVersion:1}}},{onSuccess:close})}>Save corner</button>{' '}
      <button onClick={close}>Close</button>
    </div></Html>
  </>;
}
