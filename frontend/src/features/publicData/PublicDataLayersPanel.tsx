import { useId } from 'react';
import { ReferenceLayersPanel } from '../referenceLayers/ReferenceLayersPanel';
import { PUBLIC_DATASETS, PUBLIC_REFERENCES, PUBLIC_DATA_TERMS } from './publicDatasets';
import { PUBLIC_DATA_LIMITS } from './publicData';
import type { PublicDataLayersState } from './usePublicDataLayers';
import { communitySummaries } from './communityProfile';
import { PERMIT_STATUS_GROUPS, STATUS_COLOURED_DATASETS } from './permitStatus';

const NO_HIDDEN_LAYERS = new Set<string>();
const sourceLinkClass = 'font-medium text-blue-700 underline';

/** Site Context groups (S1, S5, S6). Order here is the order students see. */
export const DEMOGRAPHIC_DATASET_IDS = ['community'] as const;
export const DEMOGRAPHIC_REFERENCE_IDS = ['rental-context'] as const;
export const CITY_DATASET_IDS = ['building-permits', 'development-permits', 'assessments', 'heritage', 'trees', 'canopy',
  'services', 'schools', 'water-mains'] as const;
export const CITY_REFERENCE_IDS = ['levies'] as const;

function ordered<T extends { id: string }>(items: readonly T[], ids?: readonly string[]): T[] {
  if (!ids) return [...items];
  return ids.map(id => items.find(item => item.id === id)).filter((item): item is T => Boolean(item));
}

export function PublicDataLayersPanel({ state, title = 'Optional public data', datasetIds, referenceIds }: {
  state: PublicDataLayersState; title?: string; datasetIds?: readonly string[]; referenceIds?: readonly string[];
}) {
  const id = useId();
  const datasets = ordered(PUBLIC_DATASETS, datasetIds);
  const references = ordered(PUBLIC_REFERENCES, referenceIds);
  const groupIds = new Set([...datasets, ...references].map(item => item.id));
  const layers = datasetIds || referenceIds ? state.layers.filter(layer => groupIds.has(layer.id.replace('public-data:', ''))) : state.layers;
  return <details className="w-80 max-w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-900">
    <summary className="min-h-11 cursor-pointer py-2 font-semibold">{title}</summary>
    <p className="mt-1 text-xs text-slate-600">Calgary reference data near your site, including a 250 m buffer. Off by default. Up to {PUBLIC_DATA_LIMITS.layers} public-data map layers at once{datasetIds ? ', counting Demographic Data and City Data together' : ''}.</p>
    {state.problem && <p className="mt-2 text-sm text-amber-800">{state.problem} Draw a site boundary to use map overlays.</p>}
    {state.atLimit && <p role="status" className="mt-2 text-sm text-amber-800">Untick a map layer before adding another.</p>}
    <fieldset className="mt-3 space-y-1">
      <legend className="text-sm font-semibold">Map overlays</legend>
      {datasets.map(dataset => {
        const checked = state.selectedIds.has(dataset.id);
        const status = state.states.find(item => item.dataset.id === dataset.id);
        return <div key={dataset.id}>
          <label className="flex min-h-11 items-center gap-2 text-sm" htmlFor={`${id}-${dataset.id}`}>
            <input type="checkbox" id={`${id}-${dataset.id}`} checked={checked} disabled={!checked && (Boolean(state.problem) || state.atLimit)} onChange={event => state.setEnabled(dataset.id, event.target.checked)} className="h-4 w-4 accent-blue-700" />
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: dataset.color }} />
            {dataset.name}
          </label>
          {checked && <div className="mb-2 ml-6 space-y-1 text-xs text-slate-600">
            <p>{dataset.vintage}. {dataset.note}</p>
            <a href={`https://data.calgary.ca/d/${dataset.sourceId}`} target="_blank" rel="noreferrer" className={sourceLinkClass}>{dataset.name} source</a>
            {dataset.id === 'community' && <a href="https://www.calgary.ca/communities/profiles.html" target="_blank" rel="noreferrer" className={`block ${sourceLinkClass}`}>Open full community profiles</a>}
            {status?.loading && <p role="status">Loading nearby data…</p>}
            {status?.error && <p role="alert" className="text-red-800">{status.error} <button type="button" onClick={status.retry} className="min-h-11 underline">Retry {dataset.name}</button></p>}
            {status?.layer && <>
              <p>{status.layer.feature_count.toLocaleString()} loaded records · retrieved {new Date(status.layer.created_at).toLocaleDateString()}</p>
              {status.layer.warnings.map(warning => <p key={warning} className="text-amber-800">{warning}</p>)}
              {dataset.id === 'community' && <CommunitySummaryList layer={status.layer} />}
              {STATUS_COLOURED_DATASETS.has(dataset.id) && <ul aria-label={`${dataset.name} status legend`} className="mt-1 space-y-0.5">
                {PERMIT_STATUS_GROUPS.map(group => <li key={group.id} className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />{group.label}</li>)}
              </ul>}
              {dataset.id.endsWith('-permits') && <p>Permits that share an address point show as one marker; its card lists them all.</p>}
            </>}
          </div>}
        </div>;
      })}
    </fieldset>
    {references.length > 0 && <fieldset className="mt-3 space-y-1 border-t border-slate-200 pt-2">
      <legend className="text-sm font-semibold">Source reference cards (no map overlay)</legend>
      {references.map(reference => <div key={reference.id}>
        <label className="flex min-h-11 items-center gap-2 text-sm" htmlFor={`${id}-${reference.id}`}>
          <input type="checkbox" id={`${id}-${reference.id}`} checked={state.selectedIds.has(reference.id)} onChange={event => state.setEnabled(reference.id, event.target.checked)} className="h-4 w-4 accent-blue-700" />{reference.name}
        </label>
        {state.selectedIds.has(reference.id) && <div className="mb-2 ml-6 space-y-1 text-xs text-slate-600">
          <p>{reference.note}</p>
          <a href={reference.url} target="_blank" rel="noreferrer" className={sourceLinkClass}>{reference.id === 'rental-context' ? 'Open CMHC rental tables' : 'Open current levy information'}</a>
        </div>}
      </div>)}
    </fieldset>}
    {layers.length > 0 && <details className="mt-3">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Inspect selected data</summary>
      <ReferenceLayersPanel layers={layers} hiddenIds={NO_HIDDEN_LAYERS} onToggle={layerId => state.setEnabled(layerId.replace('public-data:', ''), false)} />
    </details>}
    <p className="mt-3 text-xs text-slate-500">Nearby extracts may be incomplete. Check source dates and limits before drawing conclusions. Contains information licensed under the <a href={PUBLIC_DATA_TERMS} target="_blank" rel="noreferrer" className="underline">Open Government Licence – City of Calgary</a>.</p>
  </details>;
}

function CommunitySummaryList({ layer }: { layer: Parameters<typeof communitySummaries>[0] }) {
  const communities = communitySummaries(layer);
  if (!communities.length) return null;
  return <section aria-label="Communities near your site" className="mt-2 space-y-2 text-slate-800">
    <p className="font-semibold">Communities in and around your site</p>
    {communities.map(community => <div key={community.name} className="rounded-lg border border-slate-200 p-2">
      <p className="font-semibold">{community.name}</p>
      <p>Population {community.population === null ? 'not published' : community.population.toLocaleString()}
        {community.density !== null && <> · {community.density.toLocaleString()} people/km² <span className="text-slate-500">(computed from {community.areaKm2?.toLocaleString()} km²)</span></>}</p>
      {community.ages.some(age => age.percent !== null) && <p>{community.ages.map(age => `${age.label.replace('Age ', '')}: ${age.percent ?? '?'}%`).join(' · ')}</p>}
      {community.extent && <p className="text-slate-600">{community.extent}</p>}
    </div>)}
    <p className="text-slate-500">Whole-community figures, not the part inside your site.</p>
  </section>;
}
