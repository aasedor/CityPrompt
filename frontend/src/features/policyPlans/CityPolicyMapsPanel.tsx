import type { CityPolicyMapsState } from "./useCityPolicyMaps";
import { CITY_PLAN_EDITION, type CityPlanGroup } from "./citywidePlans";
import { transportNetworkForMap, TRANSPORT_STYLES, type TransportCategory } from './transportVectors';

export const POLICY_MAP_GROUPS: readonly CityPlanGroup[] = ['MDP', 'CTP', 'Calgary Plan'];
export const TRANSIT_MAP_GROUPS: readonly CityPlanGroup[] = ['TRANSIT'];
const ALL_GROUPS: readonly CityPlanGroup[] = ['MDP', 'CTP', 'Calgary Plan', 'TRANSIT'];

export function CityPolicyMapsPanel({ state, groups = ALL_GROUPS, title = 'City-wide policy maps', intro = 'Compare the plans behind your site.' }: {
  state: CityPolicyMapsState; groups?: readonly CityPlanGroup[]; title?: string; intro?: string;
}) {
  const shown = state.layers.filter((layer) => groups.includes(layer.map.group));
  const enabled = shown.filter((layer) => layer.enabled);
  const count = enabled.length;
  const hideShown = () => {
    if (shown.length === state.layers.length) state.hideAll();
    else enabled.forEach((layer) => state.setEnabled(layer.map.id, false));
  };
  const policyMaps = groups.some((group) => group !== 'TRANSIT');
  return (
    <section
      aria-label={title}
      className="max-w-sm space-y-3 rounded-2xl border border-[#151515]/20 bg-[#fffdf6]/95 p-3 text-[#151515] shadow-lg"
    >
      <header>
        <h3 className="text-sm font-bold">{title}</h3>
        <p className="mt-1 text-xs text-[#5c554d]">
          {intro}
        </p>
      </header>
      {policyMaps && <p className="text-[10px] text-[#5c554d]">{CITY_PLAN_EDITION}</p>}
      {groups.map((group) => (
        <details
          key={group}
          open={group === groups[0]}
          className="rounded-xl border border-[#151515]/15 bg-white/80"
        >
          <summary className="cursor-pointer px-3 py-3 text-xs font-semibold">
            {group === "MDP"
              ? "Municipal Development Plan"
              : group === 'CTP' ? "Calgary Transportation Plan" : group === 'Calgary Plan' ? "Calgary Plan · proposed May 2026" : 'Calgary Transit · service routes & stops'}
          </summary>
          {group === 'Calgary Plan' && <p className="px-3 pb-2 text-[11px] text-[#5c554d]">Additional proposed maps · 21 May 2026 edition. Current MDP/CTP maps are above.</p>}
          <ul className="divide-y divide-[#151515]/10 border-t border-[#151515]/10">
            {state.layers
              .filter((layer) => layer.map.group === group)
              .map((layer) => (
                <li key={layer.map.id} className="p-2">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label={`Show ${group === 'TRANSIT' ? layer.map.title : `${group} Map ${layer.map.number}: ${layer.map.title}`}`}
                      checked={layer.enabled}
                      onChange={(event) =>
                        state.setEnabled(layer.map.id, event.target.checked)
                      }
                      className="h-4 w-4 shrink-0 accent-[#37594b]"
                    />
                    <span>
                      {group !== 'TRANSIT' && <span className="mr-1 text-[#5c554d]">
                        {layer.map.number}.
                      </span>}
                      {layer.map.title}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => state.inspect(layer.map.id)}
                    aria-label={group === 'TRANSIT' ? `About ${layer.map.title}` : `Legend and meaning for ${group} Map ${layer.map.number}`}
                    className="min-h-11 px-1 text-[11px] font-semibold text-[#37594b] underline underline-offset-2"
                  >
                    Legend & meaning
                  </button>
                  {layer.enabled && (
                    <>
                      {transportNetworkForMap(layer.map.id) && <>
                        {group !== 'TRANSIT' && <label className="block text-[11px]">Map source
                          <select aria-label={`${group} Map ${layer.map.number} source`} value={layer.format}
                            onChange={event => state.setFormat(layer.map.id, event.target.value as 'vector' | 'pdf')}
                            className="my-1 min-h-11 w-full rounded-lg border bg-white px-2">
                            <option value="pdf">Official map sheet</option><option value="vector">City vector network</option>
                          </select>
                        </label>}
                        {layer.format==='vector' && layer.hasLocalScope && <label className="flex min-h-11 items-center gap-2 text-[11px]">
                          <input type="checkbox" checked={layer.citywide ?? false}
                            onChange={event=>state.setCitywide(layer.map.id,event.target.checked)} />
                          {layer.map.id === 'service-routes' ? 'Show all routes citywide' : 'Show citywide'}
                        </label>}
                        {layer.map.id === 'service-routes' && <label className="block text-[11px]">Choose transit route
                          <select aria-label="Choose transit route" value={layer.routeId ?? ''}
                            onChange={event => state.setRouteId(event.target.value)}
                            className="my-1 min-h-11 w-full rounded-lg border bg-white px-2">
                            <option value="">All routes</option>
                            {layer.routeId && !layer.routeOptions?.some(f => f.id === layer.routeId) &&
                              <option value={layer.routeId}>{layer.routeOptions ? 'Saved route unavailable in this snapshot' : 'Selected route'}</option>}
                            {[...(layer.routeOptions ?? [])].sort((a, b) => (a.properties.routeNumber ?? '').localeCompare(b.properties.routeNumber ?? '', undefined, { numeric: true })).map(f =>
                              <option key={f.id} value={f.id}>{f.properties.routeNumber} · {f.properties.name}</option>)}
                          </select>
                        </label>}
                        {layer.vectorData && <>
                          {layer.routeId && layer.vectorData.featureCount > 0 && <p className="text-[11px]">Showing the full published route.</p>}
                          <p className="text-[10px]">Ground elevations from Natural Resources Canada. <a href="https://open.canada.ca/en/open-government-licence-canada" target="_blank" rel="noreferrer" className="underline">Open Government Licence – Canada</a></p>
                          <p className="text-[10px]">City data snapshot · {layer.vectorData.retrieved.slice(0, 10)} UTC. {layer.vectorData.featureCount ? `Click a ${group === 'TRANSIT' ? 'route or stop' : 'route or hub'} for details.` : layer.routeId ? 'Choose another route from this snapshot.' : 'No published features near this site.'}</p>
                          <ul aria-label={group === 'TRANSIT' ? `${layer.map.title} legend` : `${group} Map ${layer.map.number} vector legend`} className="my-2 space-y-1 text-[10px]">
                            {[...new Set(layer.vectorData.features.map(f => f.properties.category))].map((category: TransportCategory) => {
                              const style = TRANSPORT_STYLES[category];
                              const point = category === 'hub' || category === 'transit-centre' || category === 'regional-hub' || category === 'service-stop';
                              return <li key={category} className="flex items-center gap-2"><span aria-hidden="true" className={point ? 'inline-block h-3 w-3 shrink-0 rounded-full' : 'inline-block w-6 shrink-0 border-t-[3px]'} style={point ? { backgroundColor: style.color } : { borderColor: style.color, borderStyle: style.dashed ? 'dashed' : 'solid' }} />{style.label}</li>;
                            })}
                          </ul>
                          <p className="text-[10px]">{group === 'TRANSIT' ? 'Published service snapshot. Check Calgary Transit for schedules, detours and arrivals.' : layer.vectorData.network === 'transit'
                            ? 'City network categories, not named LRT lines. Regional rail corridors and the PDF land-use background are not included.'
                            : 'Routes only. The PDF also shows crossing recommendations, transit, schools and recreation symbols.'}</p>
                        </>}
                      </>}
                      <label className="block text-[11px]">
                        <span className="flex justify-between">
                          <span>Opacity</span>
                          <span>{Math.round(layer.opacity * 100)}%</span>
                        </span>
                        <input
                          aria-label={group === 'TRANSIT' ? `${layer.map.title} opacity` : `${group} Map ${layer.map.number} opacity`}
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          value={Math.round(layer.opacity * 100)}
                          onChange={(event) =>
                            state.setOpacity(
                              layer.map.id,
                              Number(event.target.value) / 100,
                            )
                          }
                          className="h-9 w-full accent-[#37594b]"
                        />
                      </label>
                      {layer.loading && (
                        <p role="status" className="text-xs">
                          Loading map…
                        </p>
                      )}
                      {layer.error && (
                        <div role="alert" className="text-xs text-amber-900">
                          This map could not load.{" "}
                          <button
                            type="button"
                            className="min-h-11 underline"
                            onClick={() => state.retry(layer.map.id)}
                          >
                            Retry
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
          </ul>
          {group === "CTP" && (
            <p className="border-t p-2 text-[10px] text-[#5c554d]">
              Map 4, the former regional transit plan, was removed from the
              published CTP.
            </p>
          )}
        </details>
      ))}
      {policyMaps && <p className="text-[10px] leading-relaxed text-[#5c554d]">
        Geographically aligned plan maps. Use Top View to compare locations.
        Vector transportation layers use City data; PDF layers retain the published artwork. These
        city-wide maps are conceptual rather than parcel boundaries.
      </p>}
      {count > 0 && (
        <button
          type="button"
          onClick={hideShown}
          className="min-h-11 w-full rounded-lg border border-[#151515]/20 text-xs font-semibold"
        >
          {policyMaps ? `Hide all city-wide maps (${count})` : `Hide transit maps (${count})`}
        </button>
      )}
    </section>
  );
}
