import { useRef, useState, type PointerEvent } from 'react';



export function useStreetComponentDrag<Source>(onDrop: (source: Source, gap: number, fraction: number) => void, targetBand = false) {
  const surface = useRef<HTMLDivElement | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; source: Source; moving: boolean }>();
  const blockClick = useRef(false);
  const [preview, setPreview] = useState<{ source: Source; x: number; y: number; gap: number | null }>();
  function gapAt(x: number, y: number) {
    const el = surface.current;
    if (!el) return null;
    const hit=document.elementFromPoint(x,y);
    const drawing=hit?.closest('svg[data-street-drawing]');
    if (!el.contains(hit) && (!drawing || drawing.parentElement!==el.parentElement)) return null;
    const buttons = Array.from(el.querySelectorAll('button'));
    if (targetBand) return buttons.findIndex(b => {const r=b.getBoundingClientRect(); return x>=r.left && x<r.right;});
    const gap = buttons.findIndex(b => { const box=b.getBoundingClientRect();return x < box.left + box.width / 2; });
    return gap < 0 ? buttons.length : gap;
  }
  function stop() {
    gesture.current = undefined;
    setPreview(undefined);
  }
  function bind(source: Source, click: () => void) {
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (!e.isPrimary || e.button !== 0) return;
        blockClick.current = false;
        gesture.current = { id:e.pointerId, x:e.clientX, y:e.clientY, source, moving:false };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const g=gesture.current;
        if (!g || g.id!==e.pointerId) return;
        if (!g.moving && Math.hypot(e.clientX-g.x,e.clientY-g.y)<6) return;
        g.moving=true;
        const panel=e.currentTarget.closest('[role="dialog"]');
        const bounds=panel?.getBoundingClientRect();
        if(panel && bounds) {
          if(e.clientY<bounds.top+45) panel.scrollTop-=16;
          else if(e.clientY>bounds.bottom-35) panel.scrollTop+=16;
        }
        const scroll=surface.current?.closest('.overflow-x-auto');
        const edge=scroll?.getBoundingClientRect();
        if(scroll && edge && e.clientY>=edge.top && e.clientY<=edge.bottom) {
          if(e.clientX<edge.left+25)scroll.scrollLeft-=12;
          else if(e.clientX>edge.right-25)scroll.scrollLeft+=12;
        }
        setPreview({source:g.source,x:e.clientX,y:e.clientY,gap:gapAt(e.clientX,e.clientY)});
      },
      onPointerUp(e: PointerEvent<HTMLButtonElement>) {
        const g=gesture.current;
        if(!g || g.id!==e.pointerId)return;
        if(g.moving) {
          blockClick.current=true;
          const gap=gapAt(e.clientX,e.clientY);
          if(gap!==null && gap>=0){
            const box=surface.current?.querySelectorAll('button')[gap]?.getBoundingClientRect();
            onDrop(g.source,gap,box ? Math.max(0,Math.min(1,(e.clientX-box.left)/box.width)) : .5);
          }
        }
        stop();
      },
      onPointerCancel:stop,
      onLostPointerCapture:stop,
      onClick(e:{detail:number}) {
        if(!blockClick.current || e.detail===0)click();
        blockClick.current=false;
      },
    };
  }
  return {surface,preview,bind};
}
