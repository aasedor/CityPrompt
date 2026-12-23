import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ExternalLink, Maximize, Minimize, Minus, Plus, RotateCcw } from 'lucide-react';
import { file, limit, plans, start, type Pose } from './corridor';
import { Divider } from './Divider';
import type { StreetPack } from './streetGeometry';
import type { liveRise } from './liveRise';

type Props = { pack: StreetPack; examples:boolean; pose:Pose; set:Dispatch<SetStateAction<Pose>>;
  full:boolean; expand():void; plan():void };

export function Viewer({pack,examples,pose,set,full,expand,plan}:Props) {
  const { mode, stop, split } = pose;
  const air=mode==='render', sheet=mode==='plan';
  const ref=useRef<HTMLCanvasElement>(null);
  const engine=useRef<ReturnType<typeof liveRise>>();
  const latest=useRef({pose,examples});
  const [credit,ready]=useState('');
  const [error,failed]=useState(false);
  const drag=useRef<{x:number;y:number}>();
  const [pan,place]=useState({x:0,y:0,k:1});
  useEffect(()=>{
    latest.current={pose,examples};
    engine.current?.update(pose,examples);
  },[pose,examples]);
  useEffect(()=>{
    if (!air) return;
    let cancelled=false;
    const fail=()=>{ if (!cancelled) failed(true); };
    import('./liveRise').then(({liveRise})=>{
      if (cancelled) return;
      const p=latest.current;
      engine.current=liveRise(ref.current!,pack,p.pose,ready,fail);
      engine.current.update(p.pose,p.examples);
    }).catch(fail);
    return ()=>{cancelled=true;engine.current?.dispose();engine.current=undefined;};
  },[air,pack]);
  const source = plans+'#page='+stop;
  const drawing = <a href={source} target="_blank" rel="noreferrer" className="hv-float">
    City drawing C-10{stop}<ExternalLink/></a>;
  if (sheet) return <div className="hv-scene hv-sheet" data-mode="plan">
    <a href={source} target="_blank" rel="noreferrer">
      <img src={file('plan'+stop+'.jpg')} alt={'Detail from Calgary drawing C-10'+stop}/>
    </a>
    <div className="hv-planbar">{drawing}</div>
  </div>;
  function zoom(dir:number) {
    if (air) set(p=>({...p,fov:limit(p.fov-dir*10,24,104)}));
    else place(p=>{const k=limit(p.k*2**(dir/2),1,6);return {k,x:k===1?0:p.x,y:k===1?0:p.y};});
  }
  function reset() {
    if (air) set(p=>({...p,yaw:start.yaw,pitch:start.pitch,fov:start.fov}));
    else place({x:0,y:0,k:1});
  }
  const transform='translate('+pan.x+'px,'+pan.y+'px) scale('+pan.k+')';
  return <div className="hv-scene" data-mode={mode} data-ready={error?'error':credit?'yes':'no'}>
    <div className="hs-drag" onPointerDown={e=>{
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={x:e.clientX,y:e.clientY};
    }} onPointerMove={e=>{
      const d=drag.current, el=e.currentTarget;
      if(!d||!el.hasPointerCapture(e.pointerId)) return;
      const dx=e.clientX-d.x,dy=e.clientY-d.y;
      drag.current={x:e.clientX,y:e.clientY};
      if (air) {
        const k=pose.fov/el.clientWidth;
        set(p=>({...p,yaw:(p.yaw-dx*k+360)%360,pitch:limit(p.pitch+dy*k,-87,12)}));
      } else {
        const w=el.clientWidth*(pan.k-1)/2, h=el.clientHeight*(pan.k-1)/2;
        place(p=>({...p,x:limit(p.x+dx,-w,w),y:limit(p.y+dy,-h,h)}));
      }
    }} onLostPointerCapture={()=>{drag.current=undefined;}} onWheel={e=>zoom(e.deltaY<0?1:-1)} onDoubleClick={reset}>
      {air ? <canvas ref={ref} aria-label="Pantego Rise aerial panorama"/> :
        ['base','plan'].map((id,i)=><div key={id} style={{clipPath:i?'inset(0 0 0 '+split+'%)':'none'}}>
          <img src={file(stop+'-'+id+'.webp')} style={{transform}} draggable={false}
            alt={i?'Temporary works from the May 2024 plan':'Base of the May 2024 plan'}
            onLoad={e=>{
              const pair = [...e.currentTarget.closest('.hs-drag')!.querySelectorAll('img')];
              if (pair.every(p=>p.complete&&p.naturalWidth>0)) {
                if (pair[0].naturalWidth===pair[1].naturalWidth&&pair[0].naturalHeight===pair[1].naturalHeight) ready('plan');
                else failed(true);
              }
            }} onError={()=>failed(true)}/>
        </div>)}
    </div>
    {error ? <div className="hv-loading" role="alert">
      <p>{air?'The live aerial could not load on this device.':'The comparison could not load.'}</p>
      {air&&<button onClick={plan}>Open plan comparison</button>}{drawing}
    </div> : !credit ? <div className="hv-loading" role="status"><span />{air?'Loading live aerial…':'Loading drawing…'}
      {air&&<button onClick={plan}>Open plan comparison</button>}</div> : <>
      <Divider split={split} slide={v=>set(p=>({...p,split:v}))} before={air?'Before':'Base aerial'}
        label={air?'Temporary curbs':'City proposal'}/>
      <div className="hv-viewtools">
        <button onClick={expand} aria-label={full?'Exit expanded view':'Expand view'}>{full?<Minimize/>:<Maximize/>}</button>
        <button onClick={reset} aria-label="Reset camera"><RotateCcw/></button>
        <button onClick={()=>zoom(1)} aria-label="Zoom view in"><Plus/></button>
        <button onClick={()=>zoom(-1)} aria-label="Zoom view out"><Minus/></button>
      </div>
      {air && <div className="hv-attrib"><strong>Google Maps</strong><small>{credit}</small></div>}
    </>}
  </div>;
}
