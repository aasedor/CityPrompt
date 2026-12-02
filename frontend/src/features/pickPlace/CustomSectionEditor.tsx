import { useState } from 'react';
import { Bike, Bus, Car, Footprints, ParkingSquare, Trees, Shrub, Fence, Route } from 'lucide-react';
import { StudioDialog } from '@/features/projects/StudioControls';
import { partTypes, sectionParts, sectionWidth, type CustomSection, type Part } from './customStreetSection';

const icons = { setback: Fence, sidewalk: Footprints, boulevard: Trees, travel_lane: Car, cycle_track: Bike,
  parking: ParkingSquare, buffer: Fence, median: Shrub, transit_lane: Bus, multi_use_pathway: Route };
const control = 'min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:border-slate-700';
export function CustomSectionEditor({ initial, presets = [], onClose, onApply, editing = false }: {
  initial?: CustomSection; presets?: CustomSection[]; onClose: () => void;
  onApply: (section: CustomSection) => void; editing?: boolean;
}) {
  const [section, setSection] = useState<CustomSection>(initial ?? { version: 1, name: 'My street', rightOfWay: 20, bands: [] });
  const [active, select] = useState(0);
  const { bands } = section;
  const total = sectionWidth(bands);
  const room = Math.round((section.rightOfWay - total) * 100) / 100;
  const band = bands[active];
  const valid = bands.length > 0 && bands.every(b => b.width >= .1 && b.width <= 100 && Math.abs(b.width * 100 - Math.round(b.width * 100)) < 1e-7)
    && section.name.trim() && section.rightOfWay > 0 && section.rightOfWay <= 120 && room === 0;
  function append(type: Part) {
    if (bands.length >= 40) return;
    setSection({ ...section, bands: [...bands, { type, width: sectionParts[type].width }] });
    select(bands.length);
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
          const index = Number(e.target.value);
          if (e.target.value !== '' && presets[index]) { setSection({ ...presets[index], name: presets[index].name.slice(0, 75) + ' copy' }); select(0); }
        }}><option value="">Choose a starting section…</option>
          {presets.map((p, i) => <option key={i} value={i}>{p.name} · {p.rightOfWay} m</option>)}
        </select></label>}
      <div className="flex flex-wrap items-end gap-4">
        <label className="grid gap-1 text-sm">Street name<input className={control} maxLength={80} value={section.name}
          onChange={e => setSection({ ...section, name: e.target.value })}/></label>
        <label className="grid gap-1 text-sm">Right-of-way (m)<input type="number" min=".1" max="120" step=".01" className={control + ' w-28'}
          value={section.rightOfWay || ''} onChange={e => setSection({ ...section, rightOfWay: Number(e.target.value) })}/></label>
      </div>
      <div className="rounded-xl border border-slate-300 bg-slate-50 p-4">
        <div className="mb-4 flex flex-wrap justify-between gap-2 text-sm font-semibold">
          <span>Section · {total} m</span><span aria-live="polite" className={room < 0 ? 'text-red-700' : 'text-slate-700'}>
            {room === 0 ? 'Right-of-way filled' : Math.abs(room) + ' m ' + (room > 0 ? 'remaining' : 'over width')}</span>
        </div>
        {bands.length ? <div className="flex h-24 items-stretch" aria-label="Street bands">
          {bands.map((b, i) => {
            const Icon = icons[b.type];
            return <button key={i} type="button" draggable aria-pressed={i === active}
              aria-label={sectionParts[b.type].label + ' ' + (i + 1) + ', ' + b.width + ' m'}
              title={sectionParts[b.type].label + ' · ' + b.width + ' m'}
              onClick={() => select(i)} onDragStart={e => e.dataTransfer.setData('application/x-cityprompt-band', String(i))}
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const from = e.dataTransfer.getData('application/x-cityprompt-band'); if (from) move(Number(from), i); }}
              style={{ flex: Math.max(.05, b.width) + ' 1 0%', backgroundColor: sectionParts[b.type].color }}
              className={'flex min-w-0 flex-col items-center justify-center overflow-hidden border-r border-white text-white ' + (active === i ? 'outline outline-2 outline-offset-2 outline-slate-800 z-10' : '')}>
              <Icon size={22} aria-hidden="true"/><span className="text-xs font-semibold">{b.width}</span>
            </button>;
          })}
        </div> : <p className="rounded-lg border border-dashed border-slate-400 p-5 text-sm">Add the first component to your cross-section.</p>}
      </div>
      <p className="text-xs text-slate-600">Viewed toward the first route point. Allocate the full right-of-way to draw the section.</p>
      <div className="flex flex-wrap gap-2" aria-label="Add components">{partTypes.map(type => <button key={type} className={control}
        disabled={bands.length >= 40} onClick={() => append(type)}>+ {sectionParts[type].label}</button>)}</div>
      {band && <fieldset className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-300 p-3">
        <legend className="px-1 text-sm font-semibold">Selected component</legend>
        <label className="grid gap-1 text-xs">Component<select className={control} value={active} onChange={e => select(Number(e.target.value))}>
          {bands.map((b, i) => <option key={i} value={i}>{i + 1}. {sectionParts[b.type].label} · {b.width} m</option>)}
        </select></label>
        <label className="grid gap-1 text-xs">Component width (m)<input type="number" min=".1" max="100" step=".01"
          className={control + ' w-24'} value={band.width || ''} onChange={e => setSection({ ...section,
            bands: bands.map((b, i) => i === active ? { ...b, width: Number(e.target.value) } : b) })}/></label>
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
