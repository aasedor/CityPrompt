import type { CornerSetting, CornerSettings } from '@/components/viewer/globe/streetCornerReturn';
import { cleanupHidesMore, readMapCleanupBoxes, type MapCleanupBox } from '@/components/viewer/globe/mapCleanup';
import { hasNativePark, nativeParkEditProperties, nativeParkFitProblem } from '@/features/parks/nativeParkRegistry';
import { isDrawnParking } from '@/features/parks/drawnParking';
import { runProjectWrite } from '@/utils/projectWriteQueue';
import { mergeSavedSiteLandscape } from '@/features/siteLandscape/automaticSiteTrees';
import {boundaryEditProblem} from '@/features/pickPlace/boundaryEdit';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type QueryClient, hashKey, useQuery, useMutation, useQueryClient, useIsMutating } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { getApiErrorMessage, siteZonesApi, versionsApi } from '@/services/api';
import { streetCoordinateUpdate } from '@/features/pickPlace/streetPlacement';
import { isPersistedZoneId } from '@/utils/zoneIdentity';
import type { PlanMapLabelEdit, SiteZone, SiteZoneType, SiteZoneProperties } from '@/types';
import { ZONE_TYPE_CONFIG } from '@/types';
import { useViewerStore, useAuthStore } from '@/store';
import { draftToZone, isDiscardableDraft, useZoneDrafts, type ZoneDraft } from './zoneDrafts';
import { useUndoRedoStore } from '@/store/undoRedo';
import {
  advanceDerivedZoneRevision,
  createZoneCreateAction,
  createZoneDeleteAction,
  createZoneUpdateAction,
  createZoneCoordinatesAction,
} from '@/store/undoActions';

function apiStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | undefined)?.response?.status;
}

type ZoneChanges = Omit<Parameters<typeof siteZonesApi.update>[1], 'expected_updated_at'>;

async function confirmDrawingWrite(
  client: QueryClient,
  projectId: string,
  write: () => Promise<SiteZone>,
  matches: (zone: SiteZone) => boolean,
) {
  try {
    return { zone: await write(), confirmedByRead: false };
  } catch (error) {
    const networkError = error as { code?: string; response?: unknown } | null;
    if (networkError?.response || !['ECONNABORTED', 'ETIMEDOUT', 'ERR_NETWORK'].includes(networkError?.code ?? '')) throw error;
    // A response can be lost after the transaction commits. Read once under the
    // same project permissions before offering a retry. Never replay an edit.
    const zones = await siteZonesApi.list(projectId).catch(() => undefined);
    if (zones) client.setQueryData(['site-zones', projectId], zones);
    const saved = zones?.find(zone => zone.project_id === projectId && matches(zone));
    if (saved) return { zone: saved, confirmedByRead: true };
    throw new Error('Could not confirm the save. Reload drawings to check the saved version before trying again.');
  }
}

function saveDrawingEdit(client: QueryClient, projectId: string, zoneId: string, changes: ZoneChanges, previous?: SiteZone, revision = previous?.updated_at) {
  const fields = (Object.keys(changes) as (keyof ZoneChanges)[]).filter(key => changes[key] !== undefined);
  return confirmDrawingWrite(client, projectId,
    () => siteZonesApi.update(zoneId, { ...changes, ...(revision ? { expected_updated_at: revision } : {}) }),
    zone => !!revision && zone.id === zoneId && zone.updated_at !== revision && fields.length > 0 && fields.every(key => {
      if (key === 'properties' && previous && changes.properties &&
          hashKey([previous.properties?.community_3d]) === hashKey([changes.properties.community_3d])) {
        // A geometry edit invalidates the compiled recipe in this transaction.
        // Compare all authored properties, including explicit recipe edits.
        return hashKey([{ ...zone.properties, community_3d: changes.properties.community_3d }]) === hashKey([changes.properties]);
      }
      return hashKey([zone[key]]) === hashKey([changes[key]]);
    }),
  );
}

function isBoundaryRejection(error: unknown): boolean {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return apiStatus(error) === 409 && typeof detail === 'string'
    && (detail.includes('must stay completely inside the active site boundary')
      || detail.startsWith('The site boundary must contain every authored zone.'));
}

function createRejection(error: unknown): Pick<ZoneDraft, 'rejectionStatus' | 'rejectionReason'> {
  const status = apiStatus(error);
  if (status === 400 || status === 422) return { rejectionStatus: status };
  const detail = (error as { response?: { data?: { detail?: unknown } } } | undefined)?.response?.data?.detail;
  // This exact create guard runs before insertion and after request-ID lookup.
  // Other 409s can refer to already-saved work and must remain protected.
  if (status === 409 && detail === 'The new zone must stay completely inside the active site boundary.') {
    return { rejectionStatus: 409, rejectionReason: 'outside_site_boundary' };
  }
  if (status === 409 && typeof detail === 'string'
      && detail.startsWith('The site boundary must contain every authored zone. Outside the proposed boundary: ')) {
    return { rejectionStatus: 409, rejectionReason: 'boundary_excludes_zones' };
  }
  return {};
}

export function useSiteZones(projectId: string | undefined) {
  const queryClient = useQueryClient();
  const { selectZone } = useViewerStore();
  const userId = useAuthStore((state) => state.user?.id);
  const currentProject = useRef(projectId);
  const editOrder = useRef(0);
  const latestEdits = useRef(new Map<string, number>());
  const [failedEdits, setFailedEdits] = useState<Record<string, string>>({});
  const beginEdit = useCallback((zoneId: string) => {
    const attempt = ++editOrder.current;
    latestEdits.current.set(zoneId, attempt);
    return attempt;
  }, []);
  const recordFailedEdit = useCallback((zoneId: string, error: unknown, attempt?: number) => {
    if (currentProject.current !== projectId
        || (attempt !== undefined && latestEdits.current.get(zoneId) !== attempt)) return;
    setFailedEdits((previous) => ({ ...previous, [zoneId]: getApiErrorMessage(error) }));
  }, [projectId]);
  const clearFailedEdit = useCallback((zoneId?: string, attempt?: number) => {
    if (currentProject.current !== projectId
        || (zoneId && attempt !== undefined && latestEdits.current.get(zoneId) !== attempt)) return;
    setFailedEdits((previous) => zoneId
      ? Object.fromEntries(Object.entries(previous).filter(([id]) => id !== zoneId)) : {});
  }, [projectId]);
  const { drafts, upsertDraft, removeDraft, discardRejectedDraft, draftsPersistOnDevice } = useZoneDrafts(projectId, userId);
  const failedMessages = [...Object.values(failedEdits), ...drafts.flatMap(draft => draft.error ? [draft.error] : [])];
  const saveError = failedMessages.length
    ? `${failedMessages.length === 1 ? 'One drawing save needs' : `${failedMessages.length} drawing saves need`} attention. ${failedMessages[0]}`
    : null;
  const discardableDrafts = useMemo(() => drafts.filter(isDiscardableDraft), [drafts]);
  const discardDraft = useCallback((draft: ZoneDraft): boolean => {
    const discarded = discardRejectedDraft(draft.requestId);
    if (discarded && useViewerStore.getState().selectedZoneId === `temp-${draft.requestId}`
        && useUndoRedoStore.getState().projectId === projectId) selectZone(null);
    return discarded;
  }, [discardRejectedDraft, projectId, selectZone]);
  useLayoutEffect(() => {
    currentProject.current = projectId;
    latestEdits.current.clear();
    setFailedEdits({});
    useUndoRedoStore.getState().setProjectScope(projectId ?? null);
    selectZone(null);
  }, [projectId, selectZone]);
  const isSaving = useIsMutating({ mutationKey: ['save-zone', projectId] }) > 0;

  const { data: savedZones = [], isLoading: siteZonesLoading, error: siteZonesError, refetch: refetchZones } = useQuery({
    queryKey: ['site-zones', projectId],
    queryFn: () => siteZonesApi.list(projectId!),
    enabled: !!projectId,
  });
  const reloadZones = useCallback(async () => {
    const result = await refetchZones();
    if (!result.error && result.status === 'success') clearFailedEdit();
    return result;
  }, [refetchZones, clearFailedEdit]);

  const siteZones = useMemo(() => {
    const savedRequests = new Set(savedZones.map((zone) => zone.properties?._client_request_id));
    return [...savedZones, ...drafts.filter((draft) => !savedRequests.has(draft.requestId))
      .map((draft) => draftToZone(draft, projectId ?? ''))];
  }, [savedZones, drafts, projectId]);

  const createZone = useMutation({
    mutationKey: ['save-zone', projectId],
    mutationFn: (vars: { coordinates: number[][]; zone_type: SiteZoneType; properties?: SiteZoneProperties; requestId?: string; createdAt?: string }) =>
      runProjectWrite(queryClient, projectId!, async () => (await confirmDrawingWrite(queryClient, projectId!, () => siteZonesApi.create(projectId!, {
        client_request_id: vars.requestId,
        zone_type: vars.zone_type,
        ...(vars.properties?.studio_design?.kind==='park'?{name:vars.properties.studio_design.name}:{}),
        coordinates: vars.coordinates,
        color: ZONE_TYPE_CONFIG[vars.zone_type].color,
        properties: vars.properties ?? ZONE_TYPE_CONFIG[vars.zone_type].defaultProperties,
        is_active_boundary: vars.zone_type === 'site_boundary' && vars.properties?.site_boundary_role !== 'additional',
      }), zone => !!vars.requestId && zone.properties?._client_request_id === vars.requestId)).zone),
    onMutate: (vars) => {
      // Assign once before the first network request. A lost response and its
      // retry carry the same ID, so the server cannot create two drawings.
      vars.requestId ??= crypto.randomUUID();
      vars.createdAt ??= new Date().toISOString();
      const draft: ZoneDraft = {
        requestId: vars.requestId, createdAt: vars.createdAt,
        coordinates: vars.coordinates, zoneType: vars.zone_type,
        properties: vars.properties,
      };
      upsertDraft(draft);
      const viewer = useViewerStore.getState();
      if (isDrawnParking(vars) && viewer.activeSitePlannerTool === 'parking' && useUndoRedoStore.getState().projectId === projectId) {
        viewer.setActiveSitePlannerTool(null);
        viewer.selectZone(`temp-${vars.requestId}`);
      }
      return { draft, optimisticId: `temp-${vars.requestId}` };
    },
    onSuccess: (createdZone, _vars, context) => {
      if (createdZone.building_id) void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      if (context?.draft) removeDraft(context.draft.requestId);
      // Replace the exact optimistic polygon with the authoritative response
      // before refetching. This removes the temp-id gap so selection-dependent
      // panels can open as soon as the create request succeeds.
      queryClient.setQueryData<SiteZone[]>(['site-zones', projectId], (old) => {
        const withoutOptimistic = (old ?? []).filter((zone) => zone.id !== context?.optimisticId);
        return [...withoutOptimistic.filter((zone) => zone.id !== createdZone.id), createdZone];
      });
      void queryClient.invalidateQueries({ queryKey: ['site-zones', projectId] });
      if (useUndoRedoStore.getState().projectId !== projectId) return;
      toast.success('Drawing saved');
      // Undo/redo calls the API directly. Every successful authored mutation
      // in this hook retains its own undo action, even during another undo.
      if (projectId) {
        useUndoRedoStore.getState().pushAction(
          createZoneCreateAction(projectId, createdZone, queryClient),
        );
      }
      if (isDrawnParking(createdZone)) {
        const viewer = useViewerStore.getState();
        if (viewer.activeSitePlannerTool === null && viewer.selectedZoneId === context?.optimisticId) {
          viewer.selectZone(createdZone.id);
        }
      }
      if (createdZone.zone_type === 'site_boundary') {
        // Leave drawing mode and open the boundary just added to the project.
        const viewer = useViewerStore.getState();
        viewer.setActiveSitePlannerTool(null);
        viewer.selectZone(createdZone.id);
        if (createdZone.properties?.site_boundary_role === 'additional') return;
        const ctx = createdZone.properties?._osm_context;
        if (ctx) {
          viewer.setOSMContext(ctx);
          const total = ctx.buildings.length + ctx.roads.length + ctx.water.length + ctx.parks.length;
          toast.success(`Site ready with ${total} nearby context features`);
          return;
        }

        // The boundary is authoritative as soon as create returns. Enrich it
        // independently so a slow or unavailable Overpass service cannot leave
        // the user waiting or tempt them to submit a duplicate boundary.
        toast.success('Site boundary saved. Loading surrounding context…');
        void siteZonesApi.fetchContext(createdZone.id).then((context) => {
          if (useUndoRedoStore.getState().projectId !== projectId) return;
          if (context.zone_id === createdZone.id && context.source_updated_at && context.updated_at) {
            advanceDerivedZoneRevision(queryClient, projectId, createdZone.id, context.source_updated_at, context.updated_at);
            queryClient.setQueryData<SiteZone[]>(['site-zones', projectId], old => old?.map(zone =>
              zone.id === createdZone.id && zone.updated_at === context.source_updated_at
                ? { ...zone, updated_at: context.updated_at!, properties: { ...zone.properties, _osm_context: context } } : zone));
          }
          const { setOSMContext } = useViewerStore.getState();
          setOSMContext(context);
          void queryClient.invalidateQueries({ queryKey: ['site-zones', projectId] });
          const total = context.buildings.length + context.roads.length + context.water.length + context.parks.length;
          toast.success(`Site ready with ${total} nearby context features`);
        }).catch(() => {
          toast('Site boundary saved. Nearby map context is unavailable. You can keep designing.', {
            icon: 'ℹ️', duration: 8000,
          });
        });
      }
    },
    onError: (error: unknown, _vars, context) => {
      const message = getApiErrorMessage(error);
      const persisted = context?.draft && upsertDraft({ ...context.draft, error: message,
        ...createRejection(error),
      });
      toast.error(persisted ? `Drawing kept on this device. Save again when ready: ${message}`
        : `Drawing kept in this tab. Keep it open and save again: ${message}`);
    },
  });

  const updateZone = useMutation({
    mutationKey: ['save-zone', projectId],
    onMutate: (vars) => beginEdit(vars.zoneId),
    mutationFn: (vars: {
      zoneId: string;
      data: { name?: string; color?: string; coordinates?: number[][]; properties?: SiteZoneProperties };
      previousData?: { name?: string; color?: string; coordinates?: number[][]; properties?: SiteZoneProperties };
      cornerEdit?: { node: string; legacyId?: string; key: string; setting: CornerSetting };
      mapLabelEdit?: PlanMapLabelEdit;
      mapCleanupBoxes?: MapCleanupBox[];
    }) =>
      runProjectWrite(queryClient, projectId!, async () => {
        const latest = queryClient.getQueryData<SiteZone[]>(['site-zones', projectId])
          ?.find(zone => zone.id === vars.zoneId);
        if (vars.mapCleanupBoxes) {
          if (!latest || latest.zone_type !== 'site_boundary') throw new Error('Reload the site boundary before applying cleanup.');
          if (cleanupHidesMore(readMapCleanupBoxes([latest]), vars.mapCleanupBoxes)) {
            try { await versionsApi.create(projectId!, 'Before map cleanup', undefined, 'auto'); }
            catch { throw new Error('The automatic project version could not be saved. The map is unchanged. Try again.'); }
          }
          const properties = latest.properties ?? {};
          vars.previousData = { properties };
          vars.data = { properties: { ...properties, map_cleanup: { version: 1, boxes: vars.mapCleanupBoxes } } };
        }
        if (vars.cornerEdit) {
          if (!latest) throw new Error('Reload this street before editing its corner.');
          const {node,key,setting,legacyId}=vars.cornerEdit;
          const props=latest.properties ?? {};
          const stored=props.junction_corner_settings as Record<string, CornerSettings> | undefined;
          vars.previousData={properties:props};
          vars.data={properties:{...props,junction_corner_settings:{...stored,[node]:{...stored?.[legacyId??node],...stored?.[node],[key]:setting}}}};
        }
        if (vars.mapLabelEdit) {
          if (!latest) throw new Error('Reload this object before editing its map label.');
          const properties = latest.properties ?? {};
          vars.previousData = { properties };
          vars.data = { properties: { ...properties, ...vars.mapLabelEdit } };
        }
        if (latest?.zone_type === 'site_boundary' && vars.data.coordinates) {
          const problem=boundaryEditProblem(vars.data.coordinates,queryClient.getQueryData<SiteZone[]>(['site-zones',projectId])??[],vars.zoneId);
          if(problem)throw new Error(problem);
        }
        if (latest?.zone_type === 'site_boundary' && vars.data.properties) {
          // Compilation may have finished while this form save was queued.
          // Landscape controls save independently; retain their current state
          // in both the submission and its Undo/Redo snapshots.
          vars.data = {...vars.data, properties: mergeSavedSiteLandscape(vars.data.properties, latest.properties ?? {})};
          if (vars.previousData?.properties) vars.previousData = {...vars.previousData,
            properties: mergeSavedSiteLandscape(vars.previousData.properties, latest.properties ?? {})};
        }
        const { zone: result, confirmedByRead } = await saveDrawingEdit(queryClient, projectId!, vars.zoneId, vars.data, latest);
        // The matching revision might have been authored by another editor.
        if (confirmedByRead) vars.previousData = undefined;
        queryClient.setQueryData<SiteZone[]>(['site-zones', projectId], old => old?.map(z => z.id === result.id ? result : z));
        return result;
    }),
    onSuccess: async (result, vars, attempt) => {
      clearFailedEdit(vars.zoneId, attempt);
      // Await refetch so the cache is fresh before the user can click away
      await queryClient.refetchQueries({ queryKey: ['site-zones', projectId] });
      toast.success('Zone updated');
      // Push undo action
      if (projectId && currentProject.current === projectId && vars.previousData) {
        useUndoRedoStore.getState().pushAction(
          createZoneUpdateAction(projectId, vars.zoneId, vars.previousData, vars.data, queryClient, result.updated_at),
        );
      }
    },
    onError: async (err: unknown, vars, attempt) => {
      recordFailedEdit(vars.zoneId, err, attempt);
      if (isBoundaryRejection(err)) {
        await queryClient.refetchQueries({queryKey:['site-zones',projectId]});
        toast.error(getApiErrorMessage(err));
        return;
      }
      if (apiStatus(err) === 409) {
        await queryClient.refetchQueries({ queryKey: ['site-zones', projectId] });
        toast.error('This drawing has a newer saved version. Review the latest version before applying your change again.');
        return;
      }
      if (apiStatus(err) === 404) {
        // A backend restart or another tab can invalidate a cached polygon.
        // Reconcile immediately instead of leaving a selectable ghost zone
        // that will block Generate to 3D forever.
        await queryClient.refetchQueries({ queryKey: ['site-zones', projectId] });
        selectZone(null);
        toast.error('This zone no longer exists on the server. The plan was refreshed; draw it again.');
        return;
      }
      toast.error(`Failed to update zone: ${getApiErrorMessage(err)}`);
    },
  });

  const deleteZone = useMutation({
    mutationKey: ['save-zone', projectId],
    // Keep an unsaved drawing until its in-flight request has been reconciled.
    // Silently removing it could make a successful delayed save reappear.
    mutationFn: (zoneId: string) => runProjectWrite(queryClient, projectId!, async () => {
      if (isPersistedZoneId(zoneId)) {
        try {
          await siteZonesApi.delete(zoneId, queryClient.getQueryData<SiteZone[]>(['site-zones', projectId])?.find(zone => zone.id === zoneId)?.updated_at);
        } catch (error) {
          if (apiStatus(error) !== 404) throw error;
          // Confirm absence through the authorized project list, not an arbitrary 404.
          const latest = await siteZonesApi.list(projectId!);
          if (latest.some(zone => zone.id === zoneId)) throw error;
          queryClient.setQueryData(['site-zones', projectId], latest);
          return 'already-deleted';
        }
        queryClient.setQueryData<SiteZone[]>(['site-zones', projectId], old => old?.filter(zone => zone.id !== zoneId));
        return 'deleted';
      }
      const draft = drafts.find((item) => `temp-${item.requestId}` === zoneId);
      if (draft && discardDraft(draft)) return 'discarded';
      throw new Error('Save this drawing before deleting it. Your draft is kept on this device.');
    }),
    onMutate: (zoneId) => {
      // Capture zone snapshot before deletion for undo
      const zones = queryClient.getQueryData<SiteZone[]>(['site-zones', projectId]);
      const deletedZone = zones?.find((z) => z.id === zoneId);
      return { deletedZone };
    },
    onSuccess: (outcome, zoneId, context) => {
      clearFailedEdit(zoneId);
      queryClient.invalidateQueries({ queryKey: ['site-zones', projectId] });
      if (useUndoRedoStore.getState().projectId === projectId) selectZone(null);
      toast.success(outcome === 'discarded' ? 'Rejected drawing discarded' : 'Zone deleted');
      // Push undo action
      if (outcome === 'deleted' && projectId && currentProject.current === projectId && context?.deletedZone) {
        useUndoRedoStore.getState().pushAction(
          createZoneDeleteAction(projectId, context.deletedZone, queryClient),
        );
      }
    },
    onError: async (err: Error) => {
      if (apiStatus(err) === 409) {
        await queryClient.refetchQueries({ queryKey: ['site-zones', projectId] });
        toast.error('This drawing has a newer saved version. Review it before deleting.');
        return;
      }
      toast.error(`Failed to delete zone: ${getApiErrorMessage(err)}`);
    },
  });

  const handleZoneCreated = useCallback((coordinates: number[][], zoneType: SiteZoneType, properties?: SiteZoneProperties) => {
    const toolProps = properties ?? useViewerStore.getState().activeToolProperties;
    createZone.mutate({ coordinates, zone_type: zoneType, properties: toolProps ?? undefined });
  }, [createZone]);

  const coordinateUpdate = useMutation({
    mutationKey: ['save-zone', projectId],
    onMutate: (vars) => beginEdit(vars.zoneId),
    mutationFn: (vars: { zoneId: string; coordinates: number[][]; revision?: string }) =>
      runProjectWrite(queryClient, projectId!, async () => {
        const current = queryClient.getQueryData<SiteZone[]>(['site-zones', projectId])?.find(zone => zone.id === vars.zoneId);
        const nativeProperties = current && hasNativePark(current) ? nativeParkEditProperties(current,vars.coordinates) : undefined;
        if (current && nativeProperties) {
          const problem = nativeParkFitProblem({...current,coordinates:vars.coordinates,properties:nativeProperties});
          if (problem) throw new Error(problem);
        }
        const result = await saveDrawingEdit(queryClient, projectId!, vars.zoneId, {
          ...(nativeProperties ? { properties: nativeProperties } : {}),
          ...streetCoordinateUpdate(current, vars.coordinates),
        }, current, current?.updated_at ?? vars.revision);
        queryClient.setQueryData<SiteZone[]>(['site-zones', projectId], old => old?.map(z => z.id === result.zone.id ? result.zone : z));
        return result;
    }),
    onSuccess: (_result, vars, attempt) => clearFailedEdit(vars.zoneId, attempt),
    onError: (error, vars, attempt) => recordFailedEdit(vars.zoneId, error, attempt),
  });
  const updateCoordinates = coordinateUpdate.mutateAsync;
  const handleZoneUpdated = useCallback((zoneId: string, coordinates: number[][]) => {
    // Unsaved optimistic zones (temp- id, create still in flight) can't be
    // updated server-side — the endpoint 422s on non-UUID ids, and this used
    // to surface as an uncaught promise rejection. Update the cache only so
    // the drag doesn't visually snap back; the next refetch reconciles.
    if (!isPersistedZoneId(zoneId)) {
      if (drafts.some((draft) => `temp-${draft.requestId}` === zoneId)) {
        toast.error('Save this drawing before moving it. Your draft is kept on this device.');
        return;
      }
      queryClient.setQueryData<SiteZone[]>(['site-zones', projectId], (old) =>
        (old ?? []).map((z) => (z.id === zoneId ? { ...z, coordinates } : z)));
      return;
    }

    // Capture previous coordinates from cache before updating
    const zones = queryClient.getQueryData<SiteZone[]>(['site-zones', projectId]);
    const prevZone = zones?.find((z) => z.id === zoneId);
    const prevCoords = prevZone?.coordinates;
    if(prevZone?.zone_type==='site_boundary') {
      const problem=boundaryEditProblem(coordinates,zones??[],zoneId);
      if(problem){toast.error(problem);return false;}
    }

    updateCoordinates({ zoneId, coordinates, revision: prevZone?.updated_at }).then(({ zone: result, confirmedByRead }) => {
      queryClient.invalidateQueries({ queryKey: ['site-zones', projectId] });
      // Push undo action for coordinate change
      if (projectId && currentProject.current === projectId && prevCoords && !confirmedByRead) {
        useUndoRedoStore.getState().pushAction(
          createZoneCoordinatesAction(projectId, zoneId, prevCoords, result.coordinates, queryClient, result.updated_at, prevZone, result),
        );
      }
    }).catch(async (err: unknown) => {
      if(prevZone?.zone_type==='site_boundary') {
        // A concurrent edit can invalidate the early check. Drop the live drag
        // preview and show the authoritative saved boundary again.
        selectZone(null);
        void queryClient.refetchQueries({queryKey:['site-zones',projectId]});
      }
      if (isBoundaryRejection(err)) {
        toast.error(getApiErrorMessage(err));
        return;
      }
      if (apiStatus(err) === 409) {
        await queryClient.refetchQueries({ queryKey: ['site-zones', projectId] });
        toast.error('This drawing has a newer saved version. Review the latest shape before moving it again.');
        return;
      }
      if (apiStatus(err) === 404) {
        await queryClient.refetchQueries({ queryKey: ['site-zones', projectId] });
        selectZone(null);
        toast.error('This zone no longer exists on the server. The plan was refreshed; draw it again.');
        return;
      }
      toast.error(`Failed to update zone geometry: ${getApiErrorMessage(err)}`);
    });
  }, [queryClient, projectId, selectZone, drafts, updateCoordinates]);

  const retryDraft = (draft: ZoneDraft) => createZone.mutate({
    requestId: draft.requestId, createdAt: draft.createdAt, coordinates: draft.coordinates,
    zone_type: draft.zoneType, properties: draft.properties,
  });

  return {
    siteZones,
    siteZonesError,
    reloadZones,
    pendingDrafts: drafts,
    discardableDrafts,
    discardDraft,
    draftsPersistOnDevice,
    retryDraft,
    isSaving,
    saveError,
    siteZonesLoading,
    createZone,
    updateZone,
    deleteZone,
    handleZoneCreated,
    handleZoneUpdated,
  };
}
