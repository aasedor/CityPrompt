import { ArrowLeftRight } from 'lucide-react';
import { limit } from './corridor';

export function Divider({split,slide,label='Temporary curbs',before='Before'}:{
  split:number; slide:(v:number)=>void; label?:string; before?:string;
}) {
  return <>
    {split >= 18 && <span className="hv-tag hv-before">{before}</span>}
    {split < 82 && <span className="hv-tag hv-after">{label}</span>}
    <div className="hv-split" style={{left: split + '%'}}>
      <div role="slider" aria-label={before + ' and ' + label.toLowerCase()} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round(split)} aria-valuetext={Math.round(split) + '% before'} tabIndex={0}
        onPointerDown={e => { e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const r=e.currentTarget.closest('.hv-scene')!.getBoundingClientRect();
          slide(limit((e.clientX-r.left)*100/r.width,0,100));
        }} onDoubleClick={() => slide(50)} onKeyDown={e => {
          if (e.key === 'Home') slide(0);
          else if (e.key === 'End') slide(100);
          else if (['ArrowLeft','ArrowDown'].includes(e.key)) slide(Math.max(0,split-5));
          else if (['ArrowRight','ArrowUp'].includes(e.key)) slide(Math.min(100,split+5));
          else return;
          e.preventDefault();
        }}>
        <span style={{transform: 'translateX(' + (split < 4 ? 20 : split > 96 ? -20 : 0) + 'px)'}}><ArrowLeftRight /></span>
      </div>
    </div>
  </>;
}
