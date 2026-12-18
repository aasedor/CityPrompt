import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, authApi, getApiErrorMessage } from '@/services/api';
import { useAuthStore } from '@/store';
import type { SiteZone, Building } from '@/types';
import type { ExploreSession } from './Explore360';
import {
  designKey,
  fingerprint,
  PROJECT_VIEWS,
  submit360,
  type Attempt360,
  type RenderStatus,
  type Job360,
  type Saved360,
  type Pin,
} from './viewRecords';

function active(attempt?: Attempt360 | null) {
  return attempt?.status === 'queued' || attempt?.status === 'running';
}

export function useViews360(
  id: string | undefined,
  zones: SiteZone[],
  buildings: Building[],
  detailsRevision: number | undefined,
) {
  const queryClient = useQueryClient();
  const [captureJob, setJob] = useState<Job360>();
  const [dismissed, setDismissed] = useState<string>();
  const watching = useRef<{ key: string; pin?: Pin }>();
  const [ready, setReady] = useState<string>();
  const [selected, setSelected] = useState<Saved360>();
  const [live, setLive] = useState(false);
  const [design, setDesign] = useState('');
  const [noCrypto, setNoCrypto] = useState(false);
  const [notice, setNotice] = useState<Saved360>();
  const uploading = useRef(false);
  const controller = useRef<AbortController>();
  const key = useMemo(
    () => designKey(zones, buildings, detailsRevision),
    [zones, buildings, detailsRevision],
  );
  const scope = useMemo(() => ['project-views360', id], [id]);
  const statusKey = useMemo(() => ['project-360-render', id], [id]);
  const status = useQuery({
    queryKey: statusKey,
    enabled: !!id,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<RenderStatus>(PROJECT_VIEWS(id!) + '/render-status', { signal });
      if (
        !Number.isSafeInteger(data?.credits) ||
        data.credits <= 0 ||
        (data.context !== undefined && data.context !== 'wide-overhead-1' && data.context !== 'wide-tiles-1') ||
        data.edits !== (data.context === 'wide-tiles-1' ? 12 : 6)
      )
        throw Error('Could not verify the 360° price.');
      return data;
    },
    refetchInterval: (q) => (active(q.state.data?.latest) ? 4000 : false),
    retry: 1,
  });
  const latest = status.data?.latest;
  const inQueue = active(latest);
  const query = useQuery({
    queryKey: scope,
    enabled: !!id,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<Saved360[]>(PROJECT_VIEWS(id!), { signal });
      // A fallback page or malformed response must not take down the project editor.
      if (!Array.isArray(data) || data.some((view) => !view || typeof view.id !== 'string')) {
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
    watching.current = undefined;
    uploading.current = false;
    setDismissed(undefined);
    setReady(undefined);
    setLive(false);
    return () => {
      controller.current?.abort();
      controller.current = undefined;
    };
  }, [id]);
  useEffect(() => {
    // Once submission starts the server owns the paid job. Only local
    // camera capture is cancellable or invalidated by a new design.
    if (!uploading.current) controller.current?.abort('changed');
  }, [key]);
  useEffect(() => {
    if (!latest) return;
    if (active(latest)) {
      if (watching.current?.key !== latest.idempotency_key)
        watching.current = { key: latest.idempotency_key };
      return;
    }
    if (watching.current?.key !== latest.idempotency_key) return;
    watching.current = undefined;
    setJob(undefined);
    if (latest.status === 'completed') {
      setReady(latest.id);
      void queryClient.invalidateQueries({ queryKey: scope });
    }
    const account = useAuthStore.getState().user?.id;
    if (account)
      void authApi
        .me()
        .then((user) => {
          if (useAuthStore.getState().user?.id === account) useAuthStore.getState().setUser(user);
        })
        .catch(() => {});
  }, [latest, scope, queryClient]);
  useEffect(() => {
    if (!ready) return;
    const saved = query.data?.find((v) => v.id === ready);
    if (saved) {
      setNotice(saved);
      setReady(undefined);
    }
  }, [query.data, ready]);
  const queueJob: Job360 | undefined =
    latest && inQueue
      ? {
          pin: watching.current?.pin,
          message: status.isError
            ? 'Reconnecting to the 360° render…'
            : latest.status === 'queued'
              ? 'Queued for Documentary rendering'
              : 'Rendering Documentary 360°',
        }
      : undefined;
  const failure: Job360 | undefined =
    latest && latest.id !== dismissed && (latest.status === 'failed' || latest.status === 'unknown')
      ? {
          error: true,
          message:
            latest.error?.message ?? 'The 360° render stopped. Check Project Renders before trying again.',
        }
      : undefined;
  const job = queueJob ?? captureJob ?? failure;
  const busy = !!job && !job.error;
  const open = (item: Saved360) => {
    setSelected(item);
    setNotice(undefined);
  };
  async function generate(
    source: ExploreSession,
    pin: Pin & { elevation?: number },
    altitude: number,
    span: number,
    bearing: number,
  ) {
    const quote = status.data;
    if (!id || busy || !quote?.enabled || status.isError || controller.current || !design) return;
    const abort = new AbortController();
    controller.current = abort;
    const signal = abort.signal;
    const requestKey = crypto.randomUUID();
    const start: Job360 = { pin, progress: 0, message: 'Preparing camera', canCancel: true };
    setDismissed(latest?.id);
    setJob(start);
    setNotice(undefined);
    try {
      const { capture360 } = await import('./panoramaCapture');
      const result = await capture360(
        source,
        {
          version: 3,
          source_fov: 104,
          context: quote.context,
          accepted_credits: quote.credits,
          longitude: pin.longitude,
          latitude: pin.latitude,
          altitude,
          bearing,
          span,
          style: 'documentary',
          design,
          // A saved camera keeps its ground datum even if the tiles refine.
          elevation: pin.elevation ?? source.height,
        },
        signal,
        (fraction, message) => {
          if (!signal.aborted) setJob({ ...start, progress: Math.round(fraction * 100), message });
        },
      );
      signal.throwIfAborted();
      uploading.current = true;
      watching.current = { key: requestKey, pin };
      setJob({ pin, message: 'Submitting Documentary 360°' });
      const attempt = await submit360(id, requestKey, result.capture, result.frames, signal);
      signal.throwIfAborted();
      if (!attempt?.id || attempt.idempotency_key !== requestKey) throw Error('Unconfirmed 360° submission.');
      await queryClient.cancelQueries({ queryKey: statusKey });
      signal.throwIfAborted();
      queryClient.setQueryData<RenderStatus>(statusKey, { ...quote, latest: attempt });
      setJob(undefined);
    } catch (e) {
      if (controller.current !== abort) return;
      if (signal.aborted && signal.reason !== 'changed') setJob(undefined);
      else {
        const uncertain = uploading.current && !(e as { response?: unknown })?.response;
        setJob({
          pin,
          error: true,
          message:
            signal.reason === 'changed'
              ? 'Design changed during capture. Please try again.'
              : uncertain
                ? 'Submission unconfirmed. Check Project Renders before trying again.'
                : getApiErrorMessage(e, 'Could not generate this 360° view.'),
        });
        void queryClient.invalidateQueries({ queryKey: statusKey });
      }
    } finally {
      if (controller.current === abort) {
        controller.current = undefined;
        uploading.current = false;
      }
    }
  }
  return {
    noCrypto,
    quote: status.isError ? undefined : status.data,
    priceError: status.isError,
    checkPrice: status.refetch,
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
    cancel: () => {
      if (controller.current && !uploading.current) controller.current.abort();
      else if (job?.error) {
        setDismissed(latest?.id);
        setJob(undefined);
      }
    },
  };
}
export type Views360 = ReturnType<typeof useViews360>;
