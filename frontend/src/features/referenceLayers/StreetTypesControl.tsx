import { Route } from 'lucide-react';
import { useId } from 'react';
import type { StreetTypesState } from './useStreetTypes';
import { ROAD_CLASSIFICATION_URL, STREET_TYPE_DEFINITIONS, STREET_TYPE_GROUPS } from './streetTypes';

export function StreetTypesControl({ state }: { state: StreetTypesState }) {
  const description = useId();
  const shown = new Set(state.layer?.feature_collection.features.map(feature => String(feature.properties['Legend group'])) ?? []);
  return <div className="rounded-xl border border-slate-900/15 bg-[#fff9ed] px-3 py-2.5">
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold">
      <Route size={19} aria-hidden className="shrink-0 text-slate-700" />
      <span className="flex-1">Street types</span>
      <span className="relative inline-flex h-6 w-11 shrink-0">
        <input type="checkbox" role="switch" aria-describedby={description} checked={state.enabled}
          onChange={event => state.setEnabled(event.target.checked)}
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
        <span aria-hidden className="absolute inset-0 rounded-full border border-slate-900 bg-slate-200 transition-colors peer-checked:bg-[#c9ff3d] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cyan-700" />
        <span aria-hidden className="absolute left-1 top-1 h-4 w-4 rounded-full bg-slate-900 transition-transform peer-checked:translate-x-5 motion-reduce:transition-none" />
      </span>
    </label>
    <p id={description} className="mt-0.5 text-[11px] leading-relaxed text-slate-600">Calgary Transportation Plan class of nearby streets. Lines stay out of renders.</p>
    {state.enabled && <div className="mt-2 space-y-2 text-[11px] leading-relaxed text-slate-600">
      {state.problem ? <p role="status">{state.problem}</p> : state.loading ? <p role="status">Loading street types…</p>
        : state.error && !state.layer ? <p role="status">{state.error instanceof Error ? state.error.message : 'Street types could not load.'} <button type="button" onClick={state.retry} className="min-h-8 font-semibold underline">Try again</button></p>
        : <p role="status">{state.layer?.feature_count ? 'Street types · City of Calgary' : 'No built streets found nearby.'}</p>}
      {state.layer && state.layer.feature_count > 0 && <ul aria-label="Street types legend" className="space-y-1">
        {STREET_TYPE_GROUPS.filter(group => shown.has(group.label)).map(group => <li key={group.id} className="flex items-center gap-2">
          <span aria-hidden className="inline-block w-6 shrink-0 border-t-[3px]" style={{ borderColor: group.color }} />{group.label}
        </li>)}
      </ul>}
      {state.layer && state.layer.feature_count > 0 && <details>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-2">What the classes mean</summary>
        <dl className="space-y-1">{Object.entries(STREET_TYPE_DEFINITIONS).map(([name, text]) => <div key={name}><dt className="font-semibold text-slate-800">{name}</dt><dd>{text}</dd></div>)}</dl>
        <a href={ROAD_CLASSIFICATION_URL} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center font-semibold underline">City road classification</a>
      </details>}
    </div>}
  </div>;
}
