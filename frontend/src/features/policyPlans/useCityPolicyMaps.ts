import { useCallback, useMemo, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import {
  readBrowserPreference,
  writeBrowserPreference,
} from "@/utils/browserPreferences";
import {
  CITY_PLAN_ASSETS,
  CITY_PLAN_MAPS,
  CITY_MAP_LAYERS,
  readCityPlanPreferences,
  type MapPreference,
  type PlanRaster,
} from "./citywidePlans";
import { transportNetworkForMap, type TransportSnapshot } from './transportVectors';
import { fetchPolicyTransport, policyTransportBounds, type PolicyTransportRequest, type PolicyTransportResult } from './policyTransportWindow';
import { policyMapTextures } from './policyMapTextures';

async function loadPolicyTransport(request: PolicyTransportRequest, signal: AbortSignal): Promise<TransportSnapshot> {
  if (typeof Worker === 'undefined') return fetchPolicyTransport(request, signal);
  signal.throwIfAborted();
  const worker = new Worker(new URL('./policyTransport.worker.ts', import.meta.url), { type: 'module' });
  let abort: () => void = () => {};
  try {
    return await new Promise<TransportSnapshot>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<PolicyTransportResult>) =>
        'snapshot' in data ? resolve(data.snapshot) : reject(new Error(data.error));
      worker.onerror = () => reject(new Error('Transport map unavailable'));
      worker.postMessage(request);
    });
  } finally {
    signal.removeEventListener('abort', abort);
    worker.terminate();
  }
}

async function fetchPlanRaster(id: string, signal?: AbortSignal): Promise<PlanRaster> {
  const response = await fetch(`${CITY_PLAN_ASSETS}/${id}/map.json`, { signal });
  if (!response.ok) throw new Error("Map unavailable");
  const data = (await response.json()) as PlanRaster;
  if (data.id !== id || !Array.isArray(data.tiles) || data.gridSize !== 4) throw new Error("Invalid map");
  return data;
}

async function warmOverview(url: string) {
  const lease = policyMapTextures.acquire(url);
  try { await lease.texture; } finally { lease.release(); }
}

const overviewUrl = (id: string) => `${CITY_PLAN_ASSETS}/${id}/overview.webp`;

/** Each published raster has a fixed overview path. Warm one map at a time. */
export async function prefetchPolicyMaps(
  prefetch: (id: string) => Promise<PlanRaster | undefined>,
  overview = warmOverview,
) {
  for (const map of CITY_PLAN_MAPS) {
    await Promise.allSettled([prefetch(map.id), overview(overviewUrl(map.id))]);
  }
}

export function useCityPolicyMaps(projectId: string | undefined, boundary?: number[][]) {
  const queryClient = useQueryClient();
  const key = `cityprompt:city-policy:v1:${projectId}`;
  const saved = useMemo(
    () => readCityPlanPreferences(readBrowserPreference(key)),
    [key],
  );
  const [choices, setChoices] = useState<
    Record<string, Record<string, MapPreference>>
  >({});
  const [selection, setSelection] = useState<{
    key: string;
    id: string;
    featureId?: string;
  } | null>(null);
  const preferences = choices[key] ?? saved;
  const usesVectors = (map: (typeof CITY_MAP_LAYERS)[number]) =>
    Boolean(transportNetworkForMap(map.id)) && (map.group === 'TRANSIT' || preferences[map.id].format === 'vector');
  const bounds = useMemo(() => {
    const policy = policyTransportBounds(boundary ?? []);
    const service = policyTransportBounds(boundary ?? [], 1000);
    return { transit: policy, '5a': policy, 'service-routes': service, 'service-stops': service };
  }, [boundary]);
  const scopeFor = (id: string) => {
    const network = transportNetworkForMap(id);
    return network && !preferences[id].citywide ? bounds[network] : null;
  };
  const queries = useQueries({
    queries: CITY_PLAN_MAPS.map((map) => ({
      queryKey: ["city-policy-2026-v1", map.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => {
        void warmOverview(overviewUrl(map.id)).catch(() => undefined);
        return fetchPlanRaster(map.id, signal);
      },
      enabled: Boolean(
        projectId &&
        !usesVectors(map) &&
        preferences[map.id].enabled &&
        preferences[map.id].opacity > 0,
      ),
      staleTime: Infinity,
      gcTime: 30 * 60_000,
      retry: false,
    })),
  });
  const networks = ['transit', '5a', 'service-routes', 'service-stops'] as const;
  const transportRequests = networks.flatMap(network => bounds[network]
    ? [{ network, bounds: bounds[network] }, { network, bounds: null }]
    : [{ network, bounds: null }]);
  const vectorQueries = useQueries({ queries: transportRequests.map(request => ({
    queryKey: ['transport-vectors-v1', request.network, request.bounds],
    queryFn: ({ signal }: { signal: AbortSignal }) => loadPolicyTransport(request, signal),
    enabled: Boolean(projectId && CITY_MAP_LAYERS.some(map => transportNetworkForMap(map.id) === request.network
      && scopeFor(map.id) === request.bounds && preferences[map.id].enabled && preferences[map.id].opacity > 0 && usesVectors(map))),
    staleTime: Infinity, gcTime: 30 * 60_000, retry: false,
  })) });
  const vectorQueryFor = (id: string) => vectorQueries[transportRequests.findIndex(request =>
    request.network === transportNetworkForMap(id) && request.bounds === scopeFor(id))];
  const serviceRoutes = vectorQueryFor('service-routes')?.data;
  const routeId = preferences['service-routes'].routeId;
  const filteredRoutes = useMemo(() => {
    if (!serviceRoutes || !routeId) return serviceRoutes;
    const features = serviceRoutes.features.filter(f => f.id === routeId);
    return { ...serviceRoutes, features, featureCount: features.length };
  }, [serviceRoutes, routeId]);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [retryVersion, setRetryVersion] = useState<Record<string, number>>({});
  const layers = CITY_MAP_LAYERS.map((map, i) => {
    const network = transportNetworkForMap(map.id);
    const vector = usesVectors(map);
    const query = network ? vectorQueryFor(map.id) : undefined;
    return ({
    map,
    ...preferences[map.id],
    format: vector ? 'vector' as const : 'pdf' as const,
    hasLocalScope: Boolean(network && bounds[network]),
    data: vector ? undefined : queries[i]?.data,
    vectorData: network === 'service-routes' ? filteredRoutes : vector ? query?.data : undefined,
    routeOptions: network === 'service-routes' ? serviceRoutes?.features : undefined,
    loading: vector ? Boolean(query?.isFetching) : Boolean(queries[i]?.isFetching),
    error: Boolean((vector ? query?.error : queries[i]?.error) || imageErrors[map.id]),
  }); });
  const update = (id: string, patch: Partial<MapPreference>) => {
    if (!preferences[id]) return;
    const next = { ...preferences, [id]: { ...preferences[id], ...patch } };
    writeBrowserPreference(key, JSON.stringify(next));
    setChoices((current) => ({ ...current, [key]: next }));
    if (patch.enabled === false || patch.opacity === 0)
      setSelection((current) => (current?.id === id ? null : current));
  };
  const prefetch = useCallback(() => queryClient.fetchQuery({
    queryKey: ['policy-map-overview-prefetch'],
    queryFn: async () => {
      await prefetchPolicyMaps(id => queryClient.fetchQuery({
    queryKey: ["city-policy-2026-v1", id], queryFn: ({ signal }) => fetchPlanRaster(id, signal), staleTime: Infinity,
      }));
      return true;
    },
    staleTime: 5 * 60_000,
  }), [queryClient]);
  return {
    prefetch,
    layers,
    retryVersion,
    selectedFeature: selection?.key === key && selection.featureId
      ? layers.find(layer => layer.map.id === selection.id)?.vectorData?.features.find(f => f.id === selection.featureId) : undefined,
    selectedSnapshot: selection?.key === key ? layers.find(layer => layer.map.id === selection.id)?.vectorData : undefined,
    selected:
      selection?.key === key
        ? (CITY_MAP_LAYERS.find((map) => map.id === selection.id) ?? null)
        : null,
    setEnabled: (id: string, enabled: boolean) => update(id, { enabled }),
    setFormat: (id: string, format: 'vector' | 'pdf') => {
      if (CITY_MAP_LAYERS.find(map => map.id === id)?.group === 'TRANSIT') return;
      update(id, { format }); setSelection(null);
    },
    setRouteId: (routeId: string) => { update('service-routes', { routeId }); setSelection(null); },
    setCitywide: (id: string, citywide: boolean) => { update(id, { citywide }); setSelection(null); },
    setOpacity: (id: string, opacity: number) => {
      if (Number.isFinite(opacity))
        update(id, { opacity: Math.max(0, Math.min(1, opacity)) });
    },
    inspect: (token: string) => {
      const [id, featureId] = token.split('::');
      if (CITY_MAP_LAYERS.some((map) => map.id === id))
        setSelection({ key, id, featureId });
    },
    clearSelection: useCallback(() => setSelection(null), []),
    imageFailed: useCallback(
      (id: string) =>
        setImageErrors((current) =>
          current[id] ? current : { ...current, [id]: true },
        ),
      [],
    ),
    retry: (id: string) => {
      setImageErrors((current) => ({ ...current, [id]: false }));
      setRetryVersion((current) => ({
        ...current,
        [id]: (current[id] ?? 0) + 1,
      }));
      const map = CITY_MAP_LAYERS.find(candidate => candidate.id === id);
      if (map && usesVectors(map)) void vectorQueryFor(id)?.refetch();
      else void queries[CITY_PLAN_MAPS.findIndex((map) => map.id === id)]?.refetch();
    },
    hideAll: () => {
      const next = Object.fromEntries(
        Object.entries(preferences).map(([id, preference]) => [
          id,
          { ...preference, enabled: false },
        ]),
      );
      writeBrowserPreference(key, JSON.stringify(next));
      setChoices((current) => ({ ...current, [key]: next }));
      setSelection(null);
    },
  };
}
export type CityPolicyMapsState = ReturnType<typeof useCityPolicyMaps>;
