import { useState } from 'react';
import { Bike, Bus, Car, Footprints, ParkingSquare, Trees, Shrub, Fence, Route } from 'lucide-react';
import { sectionFrame, type AspenStage } from './calgaryPlanting';
import { streetWidthAdvice } from './streetWidthAdvice';
import { StreetSectionDrawing } from './StreetSectionDrawing';
import { StudioDialog } from '@/features/projects/StudioControls';
import { partTypes, sectionParts, sectionWidth, type CustomSection, type Part } from './customStreetSection';

const icons = { setback: Fence, sidewalk: Footprints, boulevard: Trees, travel_lane: Car, cycle_track: Bike,
  parking: ParkingSquare, buffer: Fence, median: Shrub, transit_lane: Bus, multi_use_pathway: Route };
const control = 'min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:border-slate-700';
const blankSection: CustomSection = {version: 1, name: 'My street', rightOfWay: 20, bands: []};
export function CustomSectionEditor({ initial, presets = [], onClose, onApply, editing = false }: {
  initial?: CustomSection; presets?: CustomSection[]; onClose: () => void;
  onApply: (section: CustomSection) => void; editing?: boolean;
}) {
  const [section, updateSection] = useState<CustomSection>(() => {
    const starter = presets.find(p => p.name === 'Calgary Collector');
    return initial ?? (starter ? { ...starter, name: 'My collector street' } : blankSection);
  });
  const [active, select] = useState(0);
  const [history, setHistory] = useState<Array<{section: CustomSection; active: number}>>([]);
  function setSection(next: CustomSection) {
    setHistory(previous => [...previous.slice(-49), { section, active }]);
    updateSection(next);
  }
  function undo() {
    const last = history[history.length - 1];
    if (!last) return;
    updateSection(last.section);
    select(last.active);
    setHistory(history.slice(0, -1));
  }
  const { bands } = section;
  const total = sectionWidth(bands);
  const [stage, setStage] = useState<AspenStage>('young');
  const frame = sectionFrame(bands, section.rightOfWay, stage);
  const {span} = frame;
  const margin = <span aria-hidden="true" style={{flex: '0 0 '+(-100*frame.left/span)+'%'}}/>;
  const room = Math.round((section.rightOfWay - total) * 100) / 100;
  const band = bands[active];
  const advice = bands.map(streetWidthAdvice);
  const valid = bands.length > 0 && bands.every(b => b.width >= .1 && b.width <= 100 && Math.abs(b.width * 100 - Math.round(b.width * 100)) < 1e-7)
    && section.name.trim() && section.rightOfWay > 0 && section.rightOfWay <= 120 && section.rightOfWay === total;
  function append(type: Part, at = bands.length) {
    if (bands.length >= 40) return;
    const next = bands.slice();
    next.splice(at, 0, {type, width: sectionParts[type].width});
    setSection({ ...section, bands: next });
    select(at);
  }
  function changeWidth(width: number) {
    setSection({ ...section, bands: bands.map((b, i) => i === active ? { ...b, width } : b) });
  }
  function move(from: number, to: number) {
    if (!Number.isInteger(from) || from < 0 || from >= bands.length || to < 0 || to >= bands.length) return;
    const next = bands.slice();
    next.splice(to, 0, next.splice(from, 1)[0]);
    setSection({ ...section, bands: next }); select(to);
  }
  return <StudioDialog title="Custom cross-section" onClose={onClose}>
    <div className="space-y-5 p-4 text-slate-900 sm:p-6">
      {!editing && presets.length > 0 && <label className="block text-sm">Start from a street
        <select className={control + ' ml-2'} value="" onChange={e => {
          if (e.target.value === 'blank') { setSection(blankSection); select(0); return; }
          const index = Number(e.target.value);
          if (e.target.value !== '' && presets[index]) { setSection({ ...presets[index], name: presets[index].name.slice(0, 75) + ' copy' }); select(0); }
        }}><option value="">Choose a starting section…</option><option value="blank">Empty right-of-way</option>
          {presets.map((p, i) => <option key={i} value={i}>{p.name} · {p.rightOfWay} m</option>)}
        </select></label>}
      <div className="flex flex-wrap items-end gap-4">
        <label className="grid gap-1 text-sm">Street name<input className={control} maxLength={80} value={section.name}
          onChange={e => setSection({ ...section, name: e.target.value })}/></label>
        <label className="grid gap-1 text-sm">Right-of-way (m)<input type="number" min=".1" max="120" step=".01" className={control + ' w-28'}
          value={section.rightOfWay || ''} onChange={e => setSection({ ...section, rightOfWay: Number(e.target.value) })}/></label>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 text-sm">
          <strong>{total} m used of {section.rightOfWay} m</strong>
          <span aria-live="polite" className={room < 0 ? 'font-semibold text-red-700' : 'text-slate-700'}>
            {room === 0 ? 'Right-of-way filled' : Math.abs(room) + ' m ' + (room > 0 ? 'remaining' : 'over width')}</span>
          <button className={control + ' disabled:opacity-40'} disabled={!history.length} onClick={undo}>Undo</button>
        </div>
        {bands.some(b => b.type === 'boulevard') && <label className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-stone-50 px-3 py-2 text-sm">
          <span className="font-semibold">Trembling aspen <i className="font-normal text-slate-600">Populus tremuloides</i></span>
          <select aria-label="Canopy preview" className={control} value={stage} onChange={e => setStage(e.target.value as AspenStage)}>
            <option value="young">Young specimen · 5 m tall × 2 m spread</option>
            <option value="mature">Mature canopy · 15 m tall × 9 m spread</option>
          </select>
        </label>}
        <div className="overflow-x-auto">
          <div style={{minWidth: Math.max(300, Math.max(total, section.rightOfWay) * 20)}}>
            <div className="relative bg-gradient-to-b from-sky-100 to-orange-50"
              style={{aspectRatio: span / frame.height}}>
              <StreetSectionDrawing bands={bands} active={active} frame={frame} stage={stage} rightOfWay={section.rightOfWay}/>
              <div className="absolute inset-0 flex" aria-label="Street bands" onDragOver={e => e.preventDefault()}
                onDrop={e => { const type = e.dataTransfer.getData('application/x-cityprompt-part') as Part;
                  if (partTypes.includes(type)) { e.preventDefault(); append(type); } }}>
                {margin}{bands.map((b, i) => <button key={i} type="button" draggable aria-pressed={i === active}
                  aria-label={sectionParts[b.type].label + ' ' + (i + 1) + ', ' + b.width + ' m' + (advice[i] ? ', ' + advice[i]?.label : '')}
                  title={sectionParts[b.type].label + ' · ' + b.width + ' m'}
                  onClick={() => select(i)} onDragStart={e => e.dataTransfer.setData('application/x-cityprompt-band', String(i))}
                  onDragOver={e => e.preventDefault()} onDrop={e => {
                    e.preventDefault(); e.stopPropagation();
                    const type = e.dataTransfer.getData('application/x-cityprompt-part') as Part;
                    const from = e.dataTransfer.getData('application/x-cityprompt-band');
                    if (partTypes.includes(type)) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      append(type, i + Number(e.clientX > rect.left + rect.width / 2));
                    } else if (from !== '') move(Number(from), i);
                  }}
                  style={{width: (100 * b.width / span) + '%'}}
                  className={'min-w-0 border-x border-dashed hover:bg-sky-900/10 focus-visible:outline-offset-[-3px] ' +
                    (active === i ? 'border-slate-600 bg-sky-900/5' : 'border-transparent')}/>)}
              </div>
              {!bands.length && <p className="pointer-events-none absolute inset-x-4 top-1/3 text-center text-sm text-slate-700">Choose a component below or drag it into the street.</p>}
            </div>
            <div className="flex bg-slate-50" aria-hidden="true">{margin}{bands.map((b,i) =>
              <span key={i} title={sectionParts[b.type].label} style={{width: (100*b.width/span)+'%'}}
                className={'overflow-hidden truncate border-r border-slate-200 py-1 text-center text-xs font-semibold ' +
                  (advice[i] ? 'bg-amber-100 text-amber-950' : 'text-slate-700')}>
                {b.width >= 1 ? b.width+' m' : ''}{advice[i] ? ' ⚠' : ''}
              </span>)}</div>
          </div>
        </div>
        {(bands.some(b => b.type === 'median' || b.type === 'setback')) && <p className="px-3 pt-2 text-xs text-slate-700">
          {[
            bands.some(b => b.type === 'median') && 'Median · Blue grama grass',
            bands.some(b => b.type === 'setback') && 'Setback · Common bearberry',
          ].filter(Boolean).join('　/　')}
        </p>}
        {advice.some(Boolean) && <ul aria-label="Component width feedback" aria-live="polite" className="space-y-1 border-t border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {advice.map((item,i) => item && <li key={i}><button className="text-left underline decoration-amber-400 underline-offset-2" onClick={() => select(i)}>
            {item.label} · {sectionParts[bands[i].type].label} {i+1} ({bands[i].width} m) is {item.detail}.
          </button></li>)}
        </ul>}
        <p className="px-3 py-2 text-xs text-slate-600">Select part of the street to edit it. Drag to rearrange.</p>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Add components">{partTypes.map(type => {
        const Icon = icons[type];
        return <button key={type} className={control + ' inline-flex items-center gap-1.5'} draggable
          aria-label={'+ ' + sectionParts[type].label}
          onDragStart={e => e.dataTransfer.setData('application/x-cityprompt-part', type)}
          disabled={bands.length >= 40} onClick={() => append(type)}><Icon size={16}/>{sectionParts[type].label}</button>;
      })}</div>
      {band && <fieldset className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-300 p-3">
        <legend className="px-1 text-sm font-semibold">Selected component</legend>
        <label className="grid gap-1 text-xs">Component<select className={control} value={active} onChange={e => select(Number(e.target.value))}>
          {bands.map((b, i) => <option key={i} value={i}>{i + 1}. {sectionParts[b.type].label} · {b.width} m</option>)}
        </select></label>
        <label className="grid gap-1 text-xs">Component width (m)<input type="number" min=".1" max="100" step=".01"
          className={control + ' w-24'} value={band.width || ''} onChange={e => changeWidth(Number(e.target.value))}/></label>
        <button className={control} aria-label="Narrow by 0.25 metres" disabled={band.width < .35} onClick={() => changeWidth(Math.round((band.width - .25) * 100) / 100)}>− 0.25 m</button>
        <button className={control} aria-label="Widen by 0.25 metres" disabled={band.width > 99.75} onClick={() => changeWidth(Math.round((band.width + .25) * 100) / 100)}>+ 0.25 m</button>
        <button className={control} disabled={!active} onClick={() => move(active, active - 1)}>Move left</button>
        <button className={control} disabled={active === bands.length - 1} onClick={() => move(active, active + 1)}>Move right</button>
        <button className={control} onClick={() => { setSection({ ...section, bands: bands.filter((_, i) => active !== i) }); select(Math.max(0, active - 1)); }}>Remove</button>
      </fieldset>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className={control} disabled={bands.length < 2} onClick={() => {
          setSection({ ...section, bands: [...bands].reverse() }); select(bands.length - 1 - active);
        }}>Flip section</button>
        <button className="min-h-11 rounded-lg border border-slate-900 bg-lime-300 px-5 font-bold disabled:opacity-40"
          disabled={!valid} onClick={() => onApply({ ...section, name: section.name.trim() })}>{editing ? 'Apply to street' : 'Draw this street'}</button>
      </div>
    </div>
  </StudioDialog>;
}
