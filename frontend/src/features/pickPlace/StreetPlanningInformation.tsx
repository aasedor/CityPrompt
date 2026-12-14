import { useState } from 'react';
import type { SiteZone, SiteZoneProperties } from '@/types';
import { PlanningInformation } from './PlanningInformation';
import { streetPlanningFacts, type TrafficEntry } from './streetPlanningFacts';

type SaveDesign = (data: { coordinates: number[][]; properties: SiteZoneProperties }) => boolean | void;
const field = 'mt-1 block min-h-10 w-full rounded border border-slate-400 bg-white px-2 text-sm font-normal text-slate-900';

function TrafficInputs({ zone, traffic, section, onSave, disabled }: {
  zone: SiteZone; traffic?: TrafficEntry; section: number; onSave: SaveDesign; disabled: boolean;
}) {
  const [kind, setKind] = useState<TrafficEntry['kind'] | ''>(traffic?.kind ?? '');
  return <form className="mt-2 border-t border-slate-200 pt-2" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const properties = { ...zone.properties };
    if (!kind) {
      delete properties.planning_traffic;
    } else {
      const entry: TrafficEntry = {
        kind, section, location: String(data.get('location')).trim(), period: String(data.get('period')).trim(),
        value: Number(data.get('value')),
        ...(kind === 'signal' ? { green: Number(data.get('green')) } : { source: String(data.get('source')).trim() }),
      };
      properties.planning_traffic = entry;
    }
    onSave({ properties, coordinates: zone.coordinates });
  }}>
    <fieldset disabled={disabled} className="min-w-0 space-y-2 text-xs font-semibold">
      <label className="block">Traffic data<select className={field} value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
        <option value="">None</option>
        <option value="signal">Signalized approach estimate</option>
        <option value="study">Capacity from a study</option>
        <option value="count">Observed hourly count</option>
        <option value="daily">Average weekday count</option>
      </select></label>
      {kind && <>
        <p className="text-[11px] font-normal text-slate-600">{kind === 'signal'
          ? 'Estimate one lane group at a signal. Use the total saturation flow for that movement and its share of effective green.'
          : 'Use a count or study for this exact location, direction and time period.'}</p>
        <label className="block">Location and direction<input className={field} name="location" required pattern=".*\S.*" maxLength={100} defaultValue={traffic?.location}/></label>
        <label className="block">Period<input className={field} name="period" required pattern=".*\S.*" maxLength={45} defaultValue={traffic?.period}/></label>
        <label className="block">{kind === 'signal' ? 'Lane group flow during green (veh/h)' : kind === 'daily' ? 'Vehicles per weekday' : 'Vehicles per hour'}
          <input key={kind} className={field} name="value" type="number" required min={kind === 'signal' ? 1 : 0}
            defaultValue={kind === traffic?.kind ? traffic.value : undefined}/></label>
        {kind === 'signal' ? <label className="block">Effective green (%)<input className={field} name="green" type="number" required min="0.1" max="100" step="0.1" defaultValue={traffic?.green}/></label>
          : <label className="block">Source and date<input className={field} name="source" required pattern=".*\S.*" maxLength={180} defaultValue={traffic?.source}/></label>}
      </>}
      {(kind || traffic) && <button type="submit" className="min-h-11 w-full rounded-lg border border-slate-700 bg-lime-200">
        {kind ? 'Save traffic data' : 'Remove traffic data'}</button>}
    </fieldset>
  </form>;
}

export function StreetPlanningInformation({ zone, onSave, disabled }: { zone: SiteZone; onSave?: SaveDesign; disabled: boolean }) {
  const { summary, roadTraffic, traffic, section } = streetPlanningFacts(zone);
  return <PlanningInformation key={zone.id} summary={summary}>
    {roadTraffic && onSave && <TrafficInputs key={JSON.stringify([section, traffic])} zone={zone} disabled={disabled}
      onSave={onSave} section={section} traffic={traffic} />}
  </PlanningInformation>;
}
