import { blockPoints, furnishingLayout } from './furnishingLayout';
import { sectionDetails, sectionOnly, groundWidth, detailCentre, type Placement, swapFamily } from './sectionDetailCatalogue';
import { SectionDetailTray } from './SectionDetailTray';
import { useRef, useMemo, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useStreetComponentDrag } from './streetComponentDrag';
import { sectionFrame, type AspenStage } from './calgaryPlanting';
import { ProjectStreetDesigns } from './ProjectStreetDesigns';
import { BlockStationPicker } from './BlockStationPicker';
import { SectionStudy } from './SectionStudy';
import { streetWidthAdvice } from './streetWidthAdvice';
import { StreetSectionDrawing, type FigureSelection } from './StreetSectionDrawing';
import { StudioDialog } from '@/features/projects/StudioControls';
import {
  finishes, isPaver, type Finish,
  partTypes,
  sectionParts,
  sectionWidth,
  type CustomSection,
  type Part,
  type SectionBand,
  type Fixture,
  validDesign,
  fixtureSizes,
  fixtureOffset,
  clearWidth,
  directionAllowed,
  respectsLocks,
} from './customStreetSection';

const componentArt:Record<Part,string>={
  sidewalk:'pedestrian', cycle_track:'cyclist', travel_lane:'sedan', parking:'hatchback',
  transit_lane:'bus', boulevard:'aspen-young', median:'blue-grama', setback:'bearberry',
  buffer:'bollard', multi_use_pathway:'wheelchair',
};
const paletteOrder:Part[]=['sidewalk','cycle_track','travel_lane','parking','transit_lane','boulevard','median','multi_use_pathway','buffer','setback'];
const control =
  'min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:border-slate-700';
const blankSection: CustomSection = { version: 1, name: 'My street', rightOfWay: 20, bands: [] };
export function CustomSectionEditor({
  initial,
  projectId,
  presets = [],
  onClose,
  onApply,
  editing = false,
  route,
}: {
  projectId?: string;
  route?: number[][];
  initial?: CustomSection;
  presets?: CustomSection[];
  onClose: () => void;
  onApply: (section: CustomSection) => void;
  editing?: boolean;
}) {
  const [design, updateSection] = useState<CustomSection>(() => {
    const starter = presets.find((p) => p.name === 'Calgary Collector');
    return initial ?? (starter ? { ...starter, name: 'My collector street' } : blankSection);
  });
  const [active, select] = useState(0);
  const [history, setHistory] = useState<Array<{ section: CustomSection; active: number; station: number }>>(
    [],
  );
  const [station, setStation] = useState(0);
  const [stationInput, setStationInput] = useState(50);
  const [notice, setNotice] = useState('');
  const current = design.stations?.find((p) => p.at === station);
  const section = current ? { ...design, bands: current.bands } : design;
  const [picked,pick]=useState<FigureSelection>();
  function commit(next: CustomSection) {
    pick(undefined);
    setHistory((previous) => [...previous.slice(-49), { section: design, active, station }]);
    updateSection(next);
    setNotice('');
  }
  const [documentKey, newDocument] = useState(0);
  function load(next: CustomSection) {
    newDocument((n) => n + 1);
    openDesign(next);
  }
  function openDesign(next: CustomSection) {
    commit(next);
    select(0);
    setStation(0);
  }
  function setSection(next: CustomSection) {
    if (!respectsLocks(next.bands, next.rightOfWay, design.locks ?? [])) {
      setNotice('This edit moves a fixed boundary. Release its lock or transfer width inside the boundary.');
      return false;
    }
    if (current && next.bands !== section.bands) {
      commit({
        ...next,
        bands: design.bands,
        stations: design.stations!.map((p) => (p.at === station ? { ...p, bands: next.bands } : p)),
      });
      return true;
    }
    commit(current ? { ...next, bands: design.bands } : next);
    return true;
  }
  function undo() {
    pick(undefined);
    const last = history[history.length - 1];
    if (!last) return;
    updateSection(last.section);
    select(last.active);
    setStation(last.station);
    setNotice('');
    setHistory(history.slice(0, -1));
  }
  const [inspecting, inspect] = useState(false);
  const [showSwaps, setShowSwaps] = useState(false);
  const resize = useRef<{ pointer: number; startX: number; startWidth: number; metresPerPixel: number }>();
  const [previewBands, previewResize] = useState<SectionBand[]>();
  const bands = previewBands ?? section.bands;
  const total = sectionWidth(bands);
  const [stage, setStage] = useState<AspenStage>('young');
  const frame = sectionFrame(bands, section.rightOfWay, stage);
  const { span } = frame;
  const margin = <span aria-hidden="true" style={{ flex: '0 0 ' + (-100 * frame.left) / span + '%' }} />;
  const room = Math.round((section.rightOfWay - total) * 100) / 100;
  const band = bands[active];
  const advice = bands.map(streetWidthAdvice);
  const valid =
    validDesign(design) &&
    bands.length > 0 &&
    bands.every(
      (b) => b.width >= 0.1 && b.width <= 100 && Math.abs(b.width * 100 - Math.round(b.width * 100)) < 1e-7,
    ) &&
    section.name.trim() &&
    section.rightOfWay > 0 &&
    section.rightOfWay <= 120 &&
    section.rightOfWay === total;
  function append(type: Part, at = bands.length) {
    if (bands.length >= 40) return;
    const next = bands.slice();
    next.splice(at, 0, { type, width: sectionParts[type].width });
    if (setSection({ ...section, bands: next })) select(at);
  }
  function changeWidth(width: number) {
    setSection({ ...section, bands: resizedBands(width) });
  }
  function resizedBands(width: number) {
    const next = section.bands.map((b, i) => (i === active ? { ...b, width } : b));
    const locks = design.locks ?? [];
    if (width > 0 && !respectsLocks(next, section.rightOfWay, locks) && active + 1 < next.length) {
      const adjusted = Math.round((next[active + 1].width + section.bands[active].width - width) * 100) / 100;
      if (adjusted >= 0.1 && adjusted <= 100) next[active + 1] = { ...next[active + 1], width: adjusted };
    }
    return next;
  }
  function widthAt(clientX: number) {
    const r = resize.current!;
    return Math.max(.1, Math.min(100, Math.round((r.startWidth + (clientX - r.startX) * r.metresPerPixel) * 10) / 10));
  }
  function endResize() {
    resize.current = undefined;
    previewResize(undefined);
  }
  function beginResize(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || !drag.surface.current) return;
    const metresPerPixel = span / drag.surface.current.getBoundingClientRect().width;
    resize.current = {pointer: e.pointerId, startX: e.clientX, startWidth: band.width, metresPerPixel};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function swap(type: Part) {
    patchBand({type, figureId:undefined, hideFigure:undefined, direction: directionAllowed(type) ? band.direction : undefined,
      turn: type === 'travel_lane' ? band.turn : undefined});
    setShowSwaps(false);
  }
  function patchBand(patch: Partial<SectionBand>) {
    setSection({ ...section, bands: bands.map((b, i) => (i === active ? { ...b, ...patch } : b)) });
  }
  function removeBand() {
    if (setSection({ ...section, bands: bands.filter((_, i) => active !== i) })) {
      select(Math.max(0, active - 1));
      inspect(false);
    }
  }
  function removeSelected() {
    if (!band) return;
    if (picked?.band === active) {
      if (picked.slot === 'figure') patchBand({ figureId: undefined, hideFigure: true });
      else if (picked.slot === 'fixture')
        patchBand({ fixture: undefined, fixtureOffset: undefined, fixturePlacement: undefined });
      else patchBand({ details: band.details?.filter((_, i) => i !== picked.slot) });
    } else if (inspecting) removeBand();
  }
  function lock(kind: 'curb' | 'centreline' | 'property') {
    const metres = kind === 'property' ? design.rightOfWay : sectionWidth(bands.slice(0, active + 1));
    if (kind === 'centreline' && Math.abs(metres - design.rightOfWay / 2) > 0.005) {
      setNotice('Select the band ending at the centreline to pin that boundary.');
      return;
    }
    const locks = [
      ...(design.locks ?? []).filter((l) => l.kind !== kind || (kind === 'curb' && l.metres !== metres)),
      { kind, metres },
    ];
    if (
      ![design.bands, ...(design.stations ?? []).map((p) => p.bands)].every((bs) =>
        respectsLocks(bs, design.rightOfWay, locks),
      )
    ) {
      setNotice('This boundary must exist at the same offset in every block section.');
      return;
    }
    commit({ ...design, locks });
  }
  function move(from: number, to: number) {
    if (!Number.isInteger(from) || from < 0 || from >= bands.length || to < 0 || to >= bands.length) return;
    const next = bands.slice();
    next.splice(to, 0, next.splice(from, 1)[0]);
    if (setSection({ ...section, bands: next })) select(to);
  }
  const [furnishing, openFurnishings]=useState(false);
  function replaceObject(id:string) {
    if(!picked || picked.band!==active || swapFamily(sectionDetails.get(id)!)!==picked.family)return;
    if(picked.slot==='figure')patchBand({figureId:id});
    else if(picked.slot==='fixture') {
      if((band.details?.length??0)>=12){setNotice('Remove a furnishing before replacing this fixture.');return;}
      patchBand({fixture:undefined,fixtureOffset:undefined,fixturePlacement:undefined,details:[...(band.details??[]),{id,position:.5+fixtureOffset(band)/band.width,placement:band.fixturePlacement}]});
    } else patchBand({details:band.details?.map((d,i)=>i===picked.slot?{...d,id}:d)});
  }
  function furnish(id:string,index:number,position:number) {
    const target=bands[index];
    if(!target)return;
    if((target.details?.length??0)>=12){setNotice('This component already has 12 details. Remove one to add another.');return;}
    const details=[...(target.details??[]),{id,position,placement:{key:crypto.randomUUID(),spacing:0}}];
    if(setSection({...section,bands:bands.map((b,i)=>i===index?{...b,details}:b)}))select(index);
  }
  const furnishings=useStreetComponentDrag<string>(furnish,true);
  const drag=useStreetComponentDrag<{type:Part;index?:number}>((source,gap)=>{
    if(source.index===undefined){append(source.type,gap);return;}
    const target=gap>source.index?gap-1:gap;
    if(target!==source.index)move(source.index,target);
  });
  const gap=drag.preview?.gap;
  const adding=drag.preview && drag.preview.source.index===undefined;
  const projectedRoom=adding ? Number((room-sectionParts[drag.preview!.source.type].width).toFixed(2)) : room;
  const points=blockPoints(route);
  const blockLength=points.reduce((sum,p,i)=>i?sum+Math.hypot(p.x-points[i-1].x,p.y-points[i-1].y):0,0);
  const placementCounts=useMemo(()=>{
    const counts=new Map<string,number>();
    for(const item of furnishingLayout(design,blockLength))counts.set(item.key,(counts.get(item.key)??0)+1);
    return counts;
  },[design,blockLength]);
  const selectedSlot=picked?.band===active ? picked.slot : undefined;
  const movingDetail=typeof selectedSlot==='number'?band?.details?.[selectedSlot]:undefined;
  const movable=!!movingDetail || (selectedSlot==='fixture' && !!band?.fixture);
  const lateral=movable ? movingDetail?detailCentre(movingDetail,band.width):band.width/2+fixtureOffset(band) : 0;
  const draggingItem=useRef<{id:number;x:number;centre:number;scale:number}>();
  function movedBands(centre:number) {
    const half=band.fixture?Math.min(fixtureSizes[band.fixture].width,band.width)/2:0;
    const position=movingDetail?detailCentre({...movingDetail,position:centre/band.width},band.width):Math.min(band.width-half,Math.max(half,centre));
    return section.bands.map((b,i)=>i!==active?b:movingDetail?
      {...b,details:b.details!.map((d,j)=>j===selectedSlot?{...d,position:Math.min(1,Math.max(0,position/b.width))}:d)}:
      {...b,fixtureOffset:position-b.width/2});
  }
  function finishMove(next:SectionBand[]) {
    if(setSection({...section,bands:next}))pick(picked);
  }
  function placementControls(layout:Placement|undefined,apply:(p:Placement)=>void) {
    const set=(spacing:number)=>apply({key:layout?.key??crypto.randomUUID(),spacing});
    const count=layout?(placementCounts.get(layout.key)??0):undefined;
    return <div className="flex flex-wrap items-center gap-2 text-xs">
      <select className={control} aria-label="Placement along block" value={!layout?'legacy':layout.spacing?'repeat':'once'}
        onChange={e=>set(e.target.value==='once'?0:18)}>
        {!layout && <option value="legacy">Existing automatic spacing</option>}
        <option value="once">Place once at midpoint</option><option value="repeat">Repeat at spacing</option>
      </select>
      {!!layout?.spacing && <label>Spacing (m) <input key={layout.key+':'+layout.spacing} type="number" min="1" max="500" step=".1" className={control+' w-20'} defaultValue={layout.spacing}
        onBlur={e=>{const n=e.target.valueAsNumber;if(n>=1 && n<=500 && n!==layout.spacing)set(n);else e.target.value=String(layout.spacing);}}
        onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>}
      {count!==undefined && <span>{count} {count===1?'placement':'placements'} on {Math.round(blockLength*10)/10} m {route?.length?'route':'sample'}</span>}
    </div>;
  }
  const laneDirections=band && directionAllowed(band.type) && (
    <div role="group" aria-label="Lane direction" className="flex gap-1">
      {(['forward','reverse'] as const).map(direction=><button key={direction} type="button"
        aria-pressed={band.direction===direction} title={direction==='forward'?'Along the drawn route':'Against the drawn route'}
        className={control+' aria-pressed:border-teal-700 aria-pressed:bg-teal-100'}
        onClick={()=>{patchBand({direction});inspect(true);}}>
        {direction==='forward'?'↑ Forward':'↓ Reverse'}
      </button>)}
    </div>
  );
  return (
    <StudioDialog title="Custom cross-section" onClose={onClose}>
      <div className="space-y-5 p-4 text-slate-900 sm:p-6" onKeyDown={event => {
        if (event.key !== 'Delete' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target as Element).closest('input, textarea, select, [contenteditable]')) return;
        event.stopPropagation();
        event.preventDefault();
        if (!event.repeat) removeSelected();
      }}>
        {projectId && (
          <ProjectStreetDesigns key={documentKey} project={projectId} design={design} onOpen={openDesign} />
        )}
        {!editing && <button type="button" className={control} onClick={() => load({...blankSection, bands: []})}>＋ New street</button>}
        {!editing && presets.length > 0 && (
          <label className="block text-sm">
            Start from a street
            <select
              className={control + ' ml-2'}
              value=""
              onChange={(e) => {
                if (e.target.value === 'blank') {
                  load(blankSection);
                  return;
                }
                const index = Number(e.target.value);
                if (e.target.value !== '' && presets[index]) {
                  load({ ...presets[index], name: presets[index].name.slice(0, 75) + ' copy' });
                  select(0);
                }
              }}
            >
              <option value="">Choose a starting section…</option>
              <option value="blank">Empty right-of-way</option>
              {presets.map((p, i) => (
                <option key={i} value={i}>
                  {p.name} · {p.rightOfWay} m
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex flex-wrap items-end gap-4">
          <label className="grid gap-1 text-sm">
            Street name
            <input
              className={control}
              maxLength={80}
              value={section.name}
              onChange={(e) => setSection({ ...section, name: e.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Right-of-way (m)
            <input
              type="number"
              min=".1"
              max="120"
              step=".01"
              className={control + ' w-28'}
              value={section.rightOfWay || ''}
              onChange={(e) => setSection({ ...section, rightOfWay: Number(e.target.value) })}
            />
          </label>
        </div>
        <details className="rounded-xl border p-3">
          <summary className="cursor-pointer font-semibold">Along the block and fixed boundaries</summary>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <label>
              Editing section{' '}
              <select
                aria-label="Editing section"
                className={control}
                value={current?.at ?? 0}
                onChange={(e) => {
                  pick(undefined);
                  setStation(Number(e.target.value));
                  select(0);
                }}
              >
                <option value={0}>Block start</option>
                {design.stations?.map((p) => (
                  <option key={p.at} value={p.at}>
                    {p.at}% along block
                  </option>
                ))}
              </select>
            </label>
            <label>
              Position (%){' '}
              <input
                className={control + ' w-20'}
                type="number"
                min="1"
                max="99"
                value={stationInput || ''}
                onChange={(e) => setStationInput(Number(e.target.value))}
              />
            </label>
            <button
              className={control}
              disabled={
                !valid ||
                !Number.isInteger(stationInput) ||
                stationInput < 1 ||
                stationInput > 99 ||
                (design.stations?.length ?? 0) >= 12 ||
                design.stations?.some((p) => p.at === stationInput)
              }
              onClick={() => {
                commit({
                  ...design,
                  stations: [
                    ...(design.stations ?? []),
                    { at: stationInput, bands: structuredClone(bands) },
                  ].sort((a, b) => a.at - b.at),
                });
                setStation(stationInput);
              }}
            >
              Add block section
            </button>
            {current && (
              <button
                className={control}
                onClick={() => {
                  commit({ ...design, stations: design.stations?.filter((p) => p.at !== station) });
                  setStation(0);
                  select(0);
                }}
              >
                Remove this station
              </button>
            )}
          </div>
          {route && <BlockStationPicker route={route} value={stationInput} onPick={setStationInput} />}
          <p className="my-2 text-xs">
            Positions follow distance along the route. Matching band counts taper between widths. Added or
            removed bands start at the new section.
          </p>
          <div className="flex flex-wrap gap-2">
            {(['property', 'curb', 'centreline'] as const).map((k) => (
              <button className={control} key={k} disabled={!bands.length} onClick={() => lock(k)}>
                {k === 'property'
                  ? 'Lock property lines'
                  : k === 'curb'
                    ? 'Pin curb at selected band end'
                    : 'Pin centreline at selected band end'}
              </button>
            ))}
            {design.locks?.map((l) => (
              <button
                className={control}
                key={l.kind + l.metres}
                onClick={() => commit({ ...design, locks: design.locks?.filter((x) => x !== l) })}
              >
                Release {l.kind} · {l.metres} m
              </button>
            ))}
          </div>
        </details>
        {notice && (
          <p role="status" className="text-amber-900">
            {notice}
          </p>
        )}
        <div className="overflow-hidden rounded-xl border border-slate-300">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 text-sm">
            <strong>
              {total} m used of {section.rightOfWay} m
            </strong>
            <span aria-live="polite" className={(gap!=null && adding ? projectedRoom : room) < 0 ? 'font-semibold text-red-700' : 'text-slate-700'}>
              {gap!=null && adding
                ? projectedRoom===0 ? 'Drop to fill the right-of-way' : 'After drop · '+Math.abs(projectedRoom)+' m '+(projectedRoom>0?'remaining':'over width')
                : room === 0
                ? 'Right-of-way filled'
                : Math.abs(room) + ' m ' + (room > 0 ? 'remaining' : 'over width')}
            </span>
            <button className={control + ' disabled:opacity-40'} disabled={!history.length} onClick={undo}>
              Undo
            </button>
          </div>
          {bands.some((b) => b.type === 'boulevard' && !b.figureId && !b.hideFigure) && (
            <label className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="font-semibold">
                Trembling aspen <i className="font-normal text-slate-600">Populus tremuloides</i>
              </span>
              <select
                aria-label="Canopy preview"
                className={control}
                value={stage}
                onChange={(e) => setStage(e.target.value as AspenStage)}
              >
                <option value="young">Young specimen · 5 m tall × 2 m spread</option>
                <option value="mature">Mature canopy · 15 m tall × 9 m spread</option>
              </select>
            </label>
          )}
          <div className="overflow-x-auto">
            <div style={{ minWidth: Math.max(300, Math.max(total, section.rightOfWay) * 20) }}>
              <div
                className="relative bg-gradient-to-b from-sky-100 to-orange-50"
                style={{ aspectRatio: span / frame.height }}
              >
                <StreetSectionDrawing
                  selected={picked}
                  bands={bands}
                  active={active}
                  frame={frame}
                  stage={stage}
                  rightOfWay={section.rightOfWay}
                  onPick={drag.preview || furnishings.preview ? undefined : target=>{select(target.band);pick(target);inspect(false);}}
                />
                <div
                  className="absolute inset-0 flex"
                  aria-label="Street bands"
                  ref={el=>{drag.surface.current=el;furnishings.surface.current=el;}}
                >
                  {margin}
                  {bands.map((b, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={i === active}
                      aria-label={
                        sectionParts[b.type].label +
                        ' ' +
                        (i + 1) +
                        ', ' +
                        b.width +
                        ' m' +
                        (advice[i] ? ', ' + advice[i]?.label : '')
                      }
                      title={sectionParts[b.type].label + ' · ' + b.width + ' m'}
                      {...drag.bind({type:b.type,index:i},()=>{pick(undefined);select(i); inspect(true); setShowSwaps(false);})}
                      style={{ width: (100 * b.width) / span + '%' }}
                      className={
                        'min-w-0 touch-none cursor-grab active:cursor-grabbing border-x border-dashed hover:bg-sky-900/10 focus-visible:outline-offset-[-3px] ' +
                        (furnishings.preview?.gap === i ? 'border-teal-800 bg-teal-500/30' : active === i ? 'border-slate-600 bg-sky-900/5' : 'border-transparent')
                      }
                    />
                  ))}
                </div>
                {movable && <button type="button" role="slider" aria-label="Move furnishing across component"
                  aria-valuemin={0} aria-valuemax={band.width} aria-valuenow={Number(lateral.toFixed(2))}
                  aria-valuetext={lateral.toFixed(2)+' metres from left edge'}
                  className="absolute bottom-1 z-10 min-h-10 -translate-x-1/2 touch-none cursor-ew-resize rounded-full border-2 border-teal-800 bg-white px-2 font-bold text-teal-900"
                  style={{left:(sectionWidth(bands.slice(0,active))+lateral-frame.left)*100/span+'%'}}
                  onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;
                    draggingItem.current={id:e.pointerId,x:e.clientX,centre:lateral,scale:span/drag.surface.current!.getBoundingClientRect().width};
                    e.currentTarget.setPointerCapture(e.pointerId);}}
                  onPointerMove={e=>{const g=draggingItem.current;if(g?.id===e.pointerId)previewResize(movedBands(g.centre+(e.clientX-g.x)*g.scale));}}
                  onPointerUp={e=>{const g=draggingItem.current;if(g?.id!==e.pointerId)return;
                    draggingItem.current=undefined;previewResize(undefined);
                    if(g.x!==e.clientX)finishMove(movedBands(g.centre+(e.clientX-g.x)*g.scale));}}
                  onLostPointerCapture={()=>{draggingItem.current=undefined;previewResize(undefined);}}
                  onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();finishMove(movedBands(lateral+(e.key==='ArrowRight'?.05:-.05)));}}}>↔</button>}
                {inspecting && band && !drag.preview && !furnishings.preview && <button type="button"
                  role="slider" aria-label="Stretch selected component" aria-valuemin={0.1} aria-valuemax={100}
                  aria-valuenow={band.width} aria-valuetext={band.width + ' metres'}
                  title="Drag to stretch, or use the arrow keys"
                  className="absolute top-1/2 z-10 grid h-11 w-9 -translate-y-1/2 touch-none cursor-ew-resize place-items-center rounded-full border-2 border-teal-800 bg-white font-bold text-teal-900 shadow"
                  style={{left: `clamp(0px, calc(${(sectionWidth(bands.slice(0,active+1))-frame.left)*100/span}% - 18px), calc(100% - 36px))`}}
                  onPointerDown={beginResize}
                  onPointerMove={e=>{
                    if(resize.current?.pointer!==e.pointerId)return;
                    const next=resizedBands(widthAt(e.clientX));
                    if(respectsLocks(next,section.rightOfWay,design.locks??[]))previewResize(next);
                  }}
                  onPointerUp={e=>{
                    if(resize.current?.pointer!==e.pointerId)return;
                    if(Math.abs(e.clientX-resize.current.startX)>1)changeWidth(widthAt(e.clientX));
                    endResize();
                  }}
                  onLostPointerCapture={endResize} onPointerCancel={endResize}
                  onKeyDown={e=>{
                    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
                      e.preventDefault();
                      changeWidth(Math.max(.1,Math.min(100,Math.round((band.width+(e.key==='ArrowLeft'?-.1:.1))*100)/100)));
                    }
                  }}>↔</button>}
                {gap!=null && <div aria-label="Insertion point" className="pointer-events-none absolute inset-y-0 z-10 border-l-[3px] border-teal-700" style={{left:(sectionWidth(bands.slice(0,gap))-frame.left)*100/span+'%'}}>
                  <span className="absolute -left-[7px] top-1 h-3 w-3 rotate-45 rounded-sm bg-teal-700"/>
                </div>}
                {!bands.length && (
                  <p className="pointer-events-none absolute inset-x-4 top-1/3 text-center text-sm text-slate-700">
                    Choose a component below or drag it into the street.
                  </p>
                )}
              </div>
              <div className="flex bg-slate-50" aria-hidden="true">
                {margin}
                {bands.map((b, i) => (
                  <span
                    key={i}
                    title={sectionParts[b.type].label}
                    style={{ width: (100 * b.width) / span + '%' }}
                    className={
                      'overflow-hidden truncate border-r border-slate-200 py-1 text-center text-xs font-semibold ' +
                      (advice[i] ? 'bg-amber-100 text-amber-950' : 'text-slate-700')
                    }
                  >
                    {b.width>=2 && <span className="block truncate text-[10px] font-medium">{sectionParts[b.type].label}</span>}{b.width >= 1 ? b.width + ' m' : ''}
                    {advice[i] ? ' ⚠' : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>
          {picked && picked.band===active && band && <section aria-label="Object replacements" className="space-y-2 border-y border-teal-200 bg-teal-50 p-3">
            <div className="flex items-center justify-between gap-2"><strong>Swap {picked.label.toLowerCase()}</strong>
              <div className="flex flex-wrap gap-2">
                {laneDirections}
                {picked.slot==='figure' && band.figureId && <button type="button" className={control} onClick={()=>patchBand({figureId:undefined})}>Restore original</button>}
                <button type="button" className={control+' text-red-800'} onClick={removeSelected}>Delete</button>
                <button type="button" className={control} onClick={()=>pick(undefined)}>Done</button>
              </div></div>
            {movable && <p className="text-sm">Drag ↔ to move · Ground-level clear strip {clearWidth(band).toFixed(2)} m</p>}
            <SectionDetailTray key={picked.band+':'+picked.slot} family={picked.family} hasBand bind={id=>({onClick:()=>replaceObject(id)})}/>
          </section>}
          {inspecting && band && <section aria-label="Component quick edit" className="border-y border-teal-200 bg-teal-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-3">
              <strong className="text-sm">{sectionParts[band.type].label} · {band.width} m</strong>
              {laneDirections}
              <button type="button" aria-expanded={showSwaps} className={control} onClick={()=>setShowSwaps(!showSwaps)}>Swap component</button>
              {band.hideFigure && <button type="button" className={control} onClick={()=>patchBand({hideFigure:undefined})}>Restore illustration</button>}
              <button type="button" className={control+' text-red-800'} onClick={removeBand}>Delete component</button>
              <button type="button" className={control} onClick={()=>{inspect(false);setShowSwaps(false);}}>Done</button>
            </div>
            {showSwaps && <div className="mt-2 flex flex-wrap gap-1.5">
              {paletteOrder.map(type=><button key={type} type="button" aria-pressed={band.type===type}
                className="grid min-w-16 justify-items-center rounded-lg border bg-white px-2 py-1 text-xs aria-pressed:border-teal-700"
                onClick={()=>swap(type)}><img alt="" className="h-8 w-12 object-contain" src={'/street-section-art/'+componentArt[type]+'.webp'}/>{sectionParts[type].label}</button>)}
            </div>}
          </section>}
          {bands.some((b) => b.type === 'median' || b.type === 'setback') && (
            <p className="px-3 pt-2 text-xs text-slate-700">
              {[
                bands.some((b) => b.type === 'median' && !b.figureId && !b.hideFigure) && 'Median · Blue grama grass',
                bands.some((b) => b.type === 'setback' && !b.figureId && !b.hideFigure) && 'Setback · Common bearberry',
              ]
                .filter(Boolean)
                .join('　/　')}
            </p>
          )}
          <p className="px-3 pt-2 text-xs text-slate-600">
            People and vehicles show scale here only. Planting and street furniture appear in 3D.
          </p>
          {advice.some(Boolean) && (
            <ul
              aria-label="Component width feedback"
              aria-live="polite"
              className="space-y-1 border-t border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
            >
              {advice.map(
                (item, i) =>
                  item && (
                    <li key={i}>
                      <button
                        className="text-left underline decoration-amber-400 underline-offset-2"
                        onClick={() => select(i)}
                      >
                        {item.label} · {sectionParts[bands[i].type].label} {i + 1} ({bands[i].width} m) is{' '}
                        {item.detail}.
                      </button>
                    </li>
                  ),
              )}
            </ul>
          )}
          <section aria-label="Add components" className="border-t border-slate-200 bg-stone-50 px-3 pb-3 pt-2">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
              <div className="flex gap-2 text-sm font-bold">
                <button type="button" aria-pressed={!furnishing} onClick={()=>openFurnishings(false)} className="min-h-10 rounded px-2 aria-pressed:bg-teal-100">Street components</button>
                <button type="button" aria-pressed={furnishing} onClick={()=>openFurnishings(true)} className="min-h-10 rounded px-2 aria-pressed:bg-teal-100">Add details</button>
              </div>
              {!furnishing && <p className="text-xs text-slate-600">Drag into place or tap to add at the end.</p>}
            </div>
            {furnishing ? <SectionDetailTray hasBand={!!band} bind={id=>furnishings.bind(id,()=>furnish(id,active,.5))}/> : <div className="grid grid-cols-5 gap-1.5 lg:grid-cols-10">
              {paletteOrder.map(type=><button type="button" key={type} aria-label={'+ '+sectionParts[type].label}
                disabled={bands.length>=40} {...drag.bind({type},()=>append(type))}
                className="group flex min-w-0 touch-none select-none flex-col items-stretch overflow-hidden rounded-md border border-stone-300 bg-white text-center cursor-grab hover:border-teal-700 focus-visible:outline-teal-700 active:cursor-grabbing disabled:opacity-40">
                <span className="relative flex h-14 items-end justify-center bg-gradient-to-b from-stone-50 to-stone-100 sm:h-16">
                  <img alt="" draggable={false} className="pointer-events-none relative z-[1] mb-[5px] h-[78%] w-[80%] object-contain object-bottom motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5" src={'/street-section-art/'+componentArt[type]+'.webp'}/>
                  <span className="absolute inset-x-0 bottom-0 h-[5px]" style={{backgroundColor:sectionParts[type].color}}/>
                </span>
                <span className="px-0.5 pt-1.5 text-[11px] font-semibold leading-tight">{sectionParts[type].label}</span>
                <span className="mb-1 mt-auto text-[10px] tabular-nums text-slate-600">{sectionParts[type].width} m</span>
              </button>)}
            </div>}
          </section>
        </div>
        {furnishings.preview && createPortal(<span aria-hidden="true" className="pointer-events-none fixed z-[10000] rounded-md bg-teal-900 px-3 py-2 text-sm text-white" style={{left:furnishings.preview.x+8,top:furnishings.preview.y-45}}>{sectionDetails.get(furnishings.preview.source)?.label}</span>,document.body)}
        {drag.preview && createPortal(<div aria-hidden="true" style={{left:drag.preview.x+10,top:drag.preview.y-55}}
          className="pointer-events-none fixed z-[10000] flex items-center gap-2 rounded-lg border border-teal-700 bg-white px-2 py-1 text-xs font-semibold text-slate-900 shadow-lg">
          <img className="h-9 w-10 object-contain" alt="" src={'/street-section-art/'+componentArt[drag.preview.source.type]+'.webp'}/>{sectionParts[drag.preview.source.type].label}
        </div>,document.body)}
        {band && (
          <fieldset className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-300 p-3">
            <legend className="px-1 text-sm font-semibold">Selected component</legend>
            {!band.fixture && !band.details?.length && band.figureId && <p className="text-xs">Widest clear strip · {clearWidth(band).toFixed(2)} m</p>}
            {!!band.details?.length && <div className="w-full space-y-1" aria-label="Placed furnishings">
              {band.details.map((d,i)=><div key={i} className="flex flex-wrap items-center gap-3 text-sm">
                <strong>{sectionDetails.get(d.id)!.label}</strong>
                {sectionOnly(d.id) ? 'Section only' : placementControls(d.placement,placement=>patchBand({details:band.details!.map((item,j)=>i===j?{...item,placement}:item)}))}
                <button type="button" className={control} aria-label={'Move '+sectionDetails.get(d.id)!.label} onClick={()=>{pick({band:active,slot:i,label:sectionDetails.get(d.id)!.label,family:swapFamily(sectionDetails.get(d.id)!)});drag.surface.current?.scrollIntoView({block:'center'});}}>Move</button>
                {groundWidth(d.id)>band.width && <span>Wider than component</span>}
                <button type="button" aria-label={'Remove '+sectionDetails.get(d.id)!.label} className="min-h-9 underline" onClick={()=>patchBand({details:band.details!.filter((_,j)=>j!==i)})}>Remove</button>
              </div>)}
              {!band.fixture && <p className="text-xs">Widest clear strip · {clearWidth(band).toFixed(2)} m</p>}
            </div>}
            <div role="group" aria-label="Surface catalogue" className="w-full">
              <p className="mb-2 text-sm font-semibold">Surface for {sectionParts[band.type].label.toLowerCase()} {active + 1}</p>
              <div className="flex flex-wrap gap-2">
                {([undefined, ...Object.keys(finishes) as Finish[]]).map(finish => (
                  <button key={finish ?? 'default'} type="button" aria-pressed={band.finish === finish}
                    onClick={() => patchBand({finish})}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-2 text-xs aria-pressed:border-teal-700 aria-pressed:bg-teal-50">
                    <span aria-hidden="true" className="h-6 w-8 rounded border border-black/10" style={{
                      backgroundColor: finish ? finishes[finish].color : sectionParts[band.type].color,
                      backgroundImage: isPaver(finish) ? 'url(/street-section-art/paver-joints.svg)' : undefined,
                      backgroundSize: '22px 14px',
                    }}/>
                    {finish ? finishes[finish].label : 'Original surface'}
                  </button>
                ))}
              </div>
            </div>
            <label className="grid gap-1 text-xs">
              Component
              <select aria-label="Component" className={control} value={active} onChange={(e) => {pick(undefined);select(Number(e.target.value));}}>
                {bands.map((b, i) => (
                  <option key={i} value={i}>
                    {i + 1}. {sectionParts[b.type].label} · {b.width} m
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs">
              Component width (m)
              <input
                type="number"
                min=".1"
                max="100"
                step=".01"
                className={control + ' w-24'}
                value={band.width || ''}
                onChange={(e) => changeWidth(Number(e.target.value))}
              />
            </label>
            <button
              className={control}
              aria-label="Narrow by 0.25 metres"
              disabled={band.width < 0.35}
              onClick={() => changeWidth(Math.round((band.width - 0.25) * 100) / 100)}
            >
              − 0.25 m
            </button>
            <button
              className={control}
              aria-label="Widen by 0.25 metres"
              disabled={band.width > 99.75}
              onClick={() => changeWidth(Math.round((band.width + 0.25) * 100) / 100)}
            >
              + 0.25 m
            </button>
            <label>
              Facility{' '}
              <select
                aria-label="Facility"
                className={control}
                value={band.type}
                onChange={(e) => swap(e.target.value as Part)}
              >
                {partTypes.map((t) => (
                  <option key={t} value={t}>
                    {sectionParts[t].label}
                  </option>
                ))}
              </select>
            </label>
            {directionAllowed(band.type) && (
              <label>
                Direction{' '}
                <select
                  aria-label="Direction"
                  className={control}
                  value={band.direction ?? ''}
                  onChange={(e) =>
                    patchBand({ direction: (e.target.value as SectionBand['direction']) || undefined })
                  }
                >
                  <option value="">Unspecified</option>
                  <option value="forward">Forward along route</option>
                  <option value="reverse">Reverse along route</option>
                  <option value="both">Two-way</option>
                </select>
              </label>
            )}
            {band.type === 'travel_lane' && (
              <label>
                <input
                  type="checkbox"
                  checked={!!band.turn}
                  onChange={(e) => patchBand({ turn: e.target.checked })}
                />{' '}
                Turn lane
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={!!band.raised}
                onChange={(e) => patchBand({ raised: e.target.checked })}
              />{' '}
              Raised 0.15 m
            </label>
            <label>
              Furniture or planting{' '}
              <select
                aria-label="Furniture or planting"
                className={control}
                value={band.fixture ?? ''}
                onChange={(e) => {
                  const fixture = (e.target.value as Fixture) || undefined;
                  const edge = fixture && (band.type==='sidewalk' || band.type==='multi_use_pathway')
                    ? Math.max(0,(band.width-fixtureSizes[fixture].width)/2) : 0;
                  patchBand({ fixture, fixtureOffset:active<bands.length/2 ? edge : -edge,
                    fixturePlacement:fixture?{key:crypto.randomUUID(),spacing:0}:undefined });
                }}
              >
                <option value="">None</option>
                {Object.entries(fixtureSizes).map(([key, f]) => (
                  <option key={key} value={key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            {band.fixture && placementControls(band.fixturePlacement,fixturePlacement=>patchBand({fixturePlacement}))}
            {band.fixture && (
              <>
                <label>
                  Offset from band centre (m){' '}
                  <input
                    type="number"
                    className={control + ' w-24'}
                    step=".05"
                    value={fixtureOffset(band)}
                    onChange={(e) => patchBand({ fixtureOffset: Number(e.target.value) })}
                  />
                </label>
                <span className="text-sm">
                  Widest clear strip · {clearWidth(band).toFixed(2)} m
                  {fixtureSizes[band.fixture].width > band.width ? ' · Fixture exceeds band width' : ''}
                </span>
              </>
            )}
            <button className={control} disabled={!active} onClick={() => move(active, active - 1)}>
              Move left
            </button>
            <button
              className={control}
              disabled={active === bands.length - 1}
              onClick={() => move(active, active + 1)}
            >
              Move right
            </button>
            <button
              className={control}
              onClick={removeBand}
            >
              Remove
            </button>
          </fieldset>
        )}
        <SectionStudy
          design={design}
          bands={bands}
          station={current?.at ?? 0}
          stage={stage}
          onLoad={load}
          onBaseline={commit}
          route={route}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            className={control}
            disabled={bands.length < 2}
            onClick={() => {
              if (setSection({ ...section, bands: [...bands].reverse() })) select(bands.length - 1 - active);
            }}
          >
            Flip section
          </button>
          <button
            className="min-h-11 rounded-lg border border-slate-900 bg-lime-300 px-5 font-bold disabled:opacity-40"
            disabled={!valid}
            onClick={() => onApply({ ...design, name: design.name.trim() })}
          >
            {editing ? 'Apply to street' : 'Draw this street'}
          </button>
        </div>
      </div>
    </StudioDialog>
  );
}
