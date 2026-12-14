import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { SiteZone, Building } from '@/types';
import type { ExploreSession } from './Explore360';
import {
  designKey,
  fingerprint,
  PROJECT_VIEWS,
  save360,
  type Job360,
  type Saved360,
  type Pin,
  type ViewStyle,
} from './viewRecords';

export function useViews360(
  id: string | undefined,
  zones: SiteZone[],
  buildings: Building[],
  detailsRevision: number | undefined,
) {
  const queryClient = useQueryClient();
  const [job, setJob] = useState<Job360>();
  const [selected, setSelected] = useState<Saved360>();
  const [live, setLive] = useState(false);
  const [design, setDesign] = useState('');
  const [noCrypto, setNoCrypto] = useState(false);
  const [notice, setNotice] = useState<Saved360>();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const controller = useRef<AbortController>();
  const key = useMemo(
    () => designKey(zones, buildings, detailsRevision),
    [zones, buildings, detailsRevision],
  );
  const scope = useMemo(() => ['project-views360', id], [id]);
  const query = useQuery({
    queryKey: scope,
    enabled: !!id,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<Saved360[]>(PROJECT_VIEWS(id!), { signal });
      // A fallback page or malformed response must not take down the project editor.
      if (!Array.isArray(data) || data.some(view => !view || typeof view.id !== 'string')) {
        throw new Error('Could not read saved 360° views.');
      }
      return data;
    },
    staleTime: 10000,
    retry: 1,
  });
  useEffect(() => {
    let cancelled = false;
    setDesign('');
    void fingerprint(key)
      .then((hash) => {
        if (!cancelled) setDesign(hash);
      })
      .catch(() => {
        if (!cancelled) setNoCrypto(true);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);
  useEffect(() => {
    setSelected(undefined);
    setNotice(undefined);
    setJob(undefined);
    setBusy(false);
    setLive(false);
    return () => {
      controller.current?.abort();
      controller.current = undefined;
    };
  }, [id]);
  useEffect(() => {
    if (controller.current) controller.current.abort('changed');
  }, [key]);
  const open = (item: Saved360) => {
    setSelected(item);
    setNotice(undefined);
  };
  async function generate(
    source: ExploreSession,
    pin: Pin,
    style: ViewStyle,
    altitude: number,
    span: number,
    bearing: number,
  ) {
    if (!id || controller.current || !design) return;
    const abort = new AbortController();
    controller.current = abort;
    const signal = abort.signal;
    const start: Job360 = {
      longitude: pin.longitude,
      latitude: pin.latitude,
      id: crypto.randomUUID(),
      style,
      created_at: new Date().toISOString(),
      progress: 0,
      message: 'Preparing camera',
    };
    setBusy(true);
    setJob(start);
    setNotice(undefined);
    try {
      const { capture360 } = await import('./panoramaCapture');
      const result = await capture360(
        source,
        {
          version: 1,
          longitude: pin.longitude,
          latitude: pin.latitude,
          altitude,
          bearing,
          span,
          style,
          design,
          elevation: source.height,
        },
        signal,
        (fraction, message) => {
          if (!signal.aborted) setJob({ ...start, progress: Math.round(fraction * 95), message });
        },
      );
      signal.throwIfAborted();
      setJob({ ...start, progress: 96, message: 'Saving to Project Renders' });
      const saved = await save360(id, start.id, result.capture, result.frames, signal);
      await queryClient.cancelQueries({ queryKey: scope });
      signal.throwIfAborted();
      queryClient.setQueryData<Saved360[]>(scope, (old) => [
        saved,
        ...(old ?? []).filter((x) => x.id !== saved.id),
      ]);
      setNotice(saved);
      setJob(undefined);
    } catch (e) {
      if (controller.current !== abort) return;
      if (signal.aborted && signal.reason !== 'changed') setJob(undefined);
      else
        setJob({
          ...start,
          error: true,
          message:
            signal.reason === 'changed'
              ? 'Design changed during capture. Please try again.'
              : e instanceof Error && !('isAxiosError' in e)
                ? e.message
                : (serverDetail(e) ??
                  'Could not save this view. Check your connection and Project Renders before retrying.'),
        });
      void queryClient.invalidateQueries({ queryKey: scope });
    } finally {
      if (controller.current === abort) {
        controller.current = undefined;
        setBusy(false);
      }
    }
  }
  /** Delete a saved view for the whole project. Throws when the server refuses. */
  async function remove(item: Saved360) {
    if (!id || controller.current || removing) return false;
    setRemoving(true);
    try {
      await api.delete(PROJECT_VIEWS(id) + '/' + item.id);
      await queryClient.cancelQueries({ queryKey: scope });
      queryClient.setQueryData<Saved360[]>(scope, (old) => (old ?? []).filter((x) => x.id !== item.id));
      setSelected((open) => (open?.id === item.id ? undefined : open));
      setNotice((shown) => (shown?.id === item.id ? undefined : shown));
      return true;
    } finally {
      setRemoving(false);
    }
  }
  return {
    noCrypto,
    views: query.data ?? [],
    loading: query.isPending,
    loadError: query.isError,
    reload: query.refetch,
    job,
    selected,
    setSelected,
    open,
    live,
    setLive,
    design,
    busy,
    notice,
    setNotice,
    generate,
    remove,
    removing,
    cancel: () => {
      if (controller.current) controller.current.abort();
      else setJob(undefined);
    },
  };
}
export type Views360 = ReturnType<typeof useViews360>;

/** A short server explanation, such as the project's 360° storage limit. */
export function serverDetail(error: unknown): string | undefined {
  const detail = (error as { response?: { status?: number; data?: { detail?: unknown } } })?.response;
  return detail && [409, 413, 422].includes(detail.status ?? 0) && typeof detail.data?.detail === 'string'
    ? detail.data.detail
    : undefined;
}
