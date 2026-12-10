import { Html, Line } from '@react-three/drei';
import { StreetCornerEditor } from './StreetCornerEditor';
import { cornersFor, sweptPreview, type CornerSetting } from './streetCornerReturn';
import type { ThreeEvent } from '@react-three/fiber';
import { AuthoredBlock } from './AuthoredBlock';
import { readCustomSection } from '@/features/pickPlace/customStreetSection';
import { GlobeTreeWells } from './GlobeTreeWells';
import { registerSafetySurface } from '@/features/parks/safetySupport';
/**
 * GlobeStreetDetailLayer — subtle procedural 3D for road zones: raised curb
 * bands along both edges, a dashed centerline, and a parametric roundabout
 * for roundabout-archetype zones. Pure-vector geometry (streetMesh3D.ts),
 * never AI image→3D (proven to mangle plan diagrams, 2026-07-10 pilot).
 *
 * Terrain: each zone gets one EastNorthUpFrame at its resolved elevation;
 * stations are then drape-sampled in per-frame batches (drape-and-freeze,
 * same budget pattern as GlobeBuildingModelsLayer) so curbs follow slopes.
 *
 * Render order: road fill 120 < ring/apron 123 < dashes 124 < curbs/island
 * 130 (depth-tested) < placed GLBs 150 < prisms 200.
 */

import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { EastNorthUpFrame, TilesRendererContext } from '3d-tiles-renderer/r3f';
import type { SiteZone } from '@/types';
import {
  getCommunity3DMeta,
  resolveCommunity3DKind,
  shouldRenderCommunityGround,
} from '@/features/community3d/community3d';
import { extractRenderableStreetCenterline, effectiveRoadWidth } from '@/utils/roadGeometry';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';
import { raycastTerrainHeightAtLatLng } from './GlobeZoneLayer';
import { resolvePreparedSiteTerrainForZone } from './sitePreparationSurface';
import { bridgeGroundApproachMesh } from './bridgeGroundApproachMesh';
import { proposedRoadDeckHeight } from './roadBridgeAccess';
import {
  getObjectFilteredTerrainHeight,
  isPlausibleTerrainAnchor,
  resolvePublicRealmGroundAnchor,
  resolveZoneTerrainHeight,
} from './globeTerrainUtils';
import { computeFootprintFrame } from './buildingPlacement';
import {
  buildCurbBandGeometry,
  applyTerrainPlaneToStreetGeometry,
  buildAccessibleFourWayIntersectionGeometry,
  buildDashGeometry,
  buildOffsetCurbGeometry,
  buildParkingStallMarkingGeometry,
  buildRibbonBandGeometry,
  buildRoundaboutGeometry,
  buildSharrowGeometry,
  densifyPolyline,
  stationNormals,
  type LocalPt,
  type StreetStationTerrain,
} from './streetMesh3D';
import {
  fitTerrainContactPlane,
  resolveTerrainContactElevation,
  samplePlaneOffset,
  type TerrainContactSample,
} from './terrainContactProfile';
import { ROUNDABOUT_PARAMS, STREET_DETAIL_3D } from '@/data/streetGeometryParams';
import {
  resolvePilotStreetSectionProfile,
  type StreetSectionProfile,
} from './streetSectionProfiles';
import {
  selectDetailedStreetZones,
  selectFurnishedStreetIds,
  selectTreeStreetIds,
  streetTerrainSampleOffset,
} from './streetDetailLod';
import {
  PUBLIC_REALM_DECAL_DEPTH,
  PUBLIC_REALM_DETAIL_DEPTH,
  PUBLIC_REALM_STREET_MARKING_LIFT_METERS,
  PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS,
  PUBLIC_REALM_STREET_SIDEWALK_SURFACE_LIFT_METERS,
} from './publicRealmDepthPolicy';
import {
  GlobeLandscapeBenchStand,
  GlobeLandscapeTreeStand,
} from './GlobeLandscapeKit';
import {
  detectConnectedStreetIntersections,
  type ConnectedStreetIntersection,
  type FourWayStreetIntersection,
} from './streetGraphIntersections';
import { buildSectionJunctionGeometry, buildStreetJunctionSurface, clipStreetGeometryOutsideJunction, resolveStreetJunctionLayout, streetJunctionContainsPoint, streetJunctionOverlapsFootprint, type StreetJunctionLayout } from './streetJunctionGeometry';
import { STREET_APPEARANCE_KITS } from './streetFamilyCatalog';
import {
  direct3DInstanceUserData,
  direct3DStreetJunctionInstanceDescriptor,
  direct3DZoneInstanceDescriptor,
} from './direct3dCapture';
import { validateStreetRecipeProperties } from './streetLegoContract';
import { nativeStreetLocalRouteProblem, nativeStreetPilotForZone, nativeStreetRouteProblem, placeNativeStreetModules } from './nativeStreetPilot';
import { StreetRenderBoundary, StreetRenderProblem } from './StreetRenderBoundary';
import { publicRealmTrialAsset } from './publicRealmTrial';
import { GlobeNativeStreetPilotModules } from './GlobeNativeStreetPilotModules';
import { clearBridgeOverhead, bridgeClearanceKey } from './bridgeStreetClearance';
import { buildNativeStreetProgram, nativeStreetHasPreparedGround } from './nativeStreetProgram';
import { readCrossings, crossingStation } from '@/features/pickPlace/pedestrianConnections';
import {
  buildStreetFamilyFixturePlacements,
  buildWoonerfPlanterPlacements,
  buildWoonerfPlayPlacements,
  buildYieldStreetEntrySignPlacements,
} from './streetFamilyFurniture';
import { GlobeStreetLightInstances } from './GlobeStreetLightInstances';
import { GlobeStreetMicrodetailInstances } from './GlobeStreetMicrodetailInstances';
import { GlobeIntersectionSignalInstances } from './GlobeIntersectionSignalInstances';
import { GlobeStreetVehicleInstances } from './GlobeStreetVehicleInstances';
import { GlobeStreetTransitShelterInstances } from './GlobeStreetTransitShelterInstances';
import { resolveFourWayIntersectionControl } from './streetIntersectionControlPolicy';
import {
  createStreetSurfaceMaterialResources,
  resolveStreetBandMaterial,
  type StreetSurfaceMaterialResources,
} from './streetSurfaceMaterials';
import { retainResourceForDeferredDisposal } from './strictModeResourceDisposal';
import { getStreetNetworkGroundMeta } from './streetNetworkGroundTexture';
import { SharedSiteGroundProvider, useSharedSiteGround, useSharedSiteGroundVerification } from './SharedSiteGroundProvider';
import { createSharedGroundTriangulation } from './sharedGroundGeometry';
import { applySharedStreetGround, createStreetGroundOffset, seatStreetFamilyFixtures, seatStreetFixture, sharedStreetStationTerrain } from './streetSharedGround';
import { getActiveSiteBoundary } from '@/utils/siteBoundary';
import { completeStreetStation, preparedStreetElevation, preparedStreetPreview, type PreparedStreetSite } from './preparedStreetTransition';
import { sharedSiteGroundContains } from './sharedSiteGround';
import { waitForCaptureTileReadiness } from './tileLoadReadiness';
import { createPreparedStreetEdges } from './preparedStreetEdges';
import { createStreetGroundRetry } from './streetGroundRetry';

type RenderStreetIntersection = ConnectedStreetIntersection & { surfaceLayout: StreetJunctionLayout | null };

const DEG_TO_RAD = Math.PI / 180;
const TERRAIN_SAMPLE_FRAME_INTERVAL = 30;
const TERRAIN_SAMPLE_MAX_ATTEMPTS = 20;
// Three cross-section rays (left/centre/right) per station. Four stations keep
// the previous 12-ray frame budget while adding real cross-slope contact.
const STATIONS_PER_BATCH = 4;
// Re-sample stations that missed (tile not yet streamed) up to this many
// passes before freezing — early rays against coarse LOD tiles miss a lot.
const MAX_SAMPLE_PASSES = 3;

const CURB_COLOR = '#9aa0a6';
const DASH_COLOR = '#e0e2e4';
// Paint does not write depth: draw it AFTER the opaque asphalt bands.
const RENDER_ORDER_DASHES = 124;
const RENDER_ORDER_FLATWORK = 123;
const RENDER_ORDER_RAISED = 130;
const RENDER_ORDER_FURNITURE = 135;
function isRoundaboutZone(zone: SiteZone): boolean {
  const props = zone.properties as Record<string, unknown> | undefined;
  const validation = validateStreetRecipeProperties(props);
  if (validation.valid) return validation.recipe.familyId === 'street_compact_roundabout';
  return [props?.road_archetype_id, props?.street_role]
    .some((value) => String(value ?? '').toLowerCase().replace(/-/g, '_').includes('roundabout'));
}

function zoneStoredTerrain(zone: SiteZone): number | null {
  const props = zone.properties as Record<string, unknown> | undefined;
  const raw = Number(props?.terrain_elevation_m ?? props?.terrain_height);
  return Number.isFinite(raw) ? raw : null;
}

function useStreetGround(longitude?: number, latitude?: number) {
  const shared = useSharedSiteGround();
  const candidateHeight = shared.status === 'ready' && longitude !== undefined && latitude !== undefined
    && shared.contains(longitude, latitude) ? shared.heightAt(longitude, latitude) : null;
  // Partial site-ground snapshots intentionally exclude cells where Google
  // photogrammetry is discontinuous. A street whose anchor falls in one of
  // those holes must use its existing local terrain sampler; treating the
  // whole site snapshot as active leaves the section with no geometry while
  // the tile mask exposes a blank ribbon.
  const offsetAt = useMemo(() => candidateHeight !== null && longitude !== undefined && latitude !== undefined
    ? createStreetGroundOffset(longitude, latitude, candidateHeight, shared.heightAt) : null,
  [candidateHeight, longitude, latitude, shared.heightAt]);
  const active = offsetAt !== null;
  const height = active ? candidateHeight : null;
  const grid = useMemo(() => active && shared.snapshot && longitude !== undefined && latitude !== undefined
    ? createSharedGroundTriangulation(shared.snapshot, longitude, latitude) : undefined,
  [active, shared.snapshot, longitude, latitude]);
  return { active, height, offsetAt, grid, revision: shared.revision, blocked: false };
}

/** A road can meet a public street beyond the parcel without changing the
 * parcel itself. Its small extra ground field shares every existing vertex. */
function StreetGroundCoverage({ zone, children }: { zone: SiteZone; children: ReactNode }) {
  const shared = useSharedSiteGround();
  const boundary = useMemo(() => ({ ...zone, zone_type: 'site_boundary', is_active_boundary: true,
    properties: { terrain_elevation_m: zone.properties?.terrain_elevation_m,
      terrain_strategy: null, community_3d_mask_existing_tiles: false } }) as SiteZone, [zone]);
  const extendsSite = shared.status !== 'inactive' && zone.coordinates.some(([lng, lat]) => !shared.contains(lng, lat));
  if (!extendsSite) return children;
  if (!shared.snapshot || shared.status !== 'ready') return null;
  return <SharedSiteGroundProvider zones={[boundary]} anchorSnapshot={shared.snapshot} publishDiagnostics={false}>
    <StreetGroundReadiness>{children}</StreetGroundReadiness>
  </SharedSiteGroundProvider>;
}

function StreetGroundReadiness({children}: {children: ReactNode}) {
  const ground = useSharedSiteGroundVerification();
  return <group userData={{streetGroundStatus: ground.status}}>{children}</group>;
}

/** One road zone's curbs + dashes, draped station-by-station. */
function StreetRibbonDetail({
  zone,
  sceneZones,
  fallbackTerrainHeight,
  preparedTerrain = null,
  preparedSite,
  intersectionNodes,
  renderFamilyFurniture,
  renderFamilyTrees,
  preview = false,
  previewProfile,
}: {
  zone: SiteZone;
  sceneZones: SiteZone[];
  fallbackTerrainHeight: number;
  intersectionNodes: RenderStreetIntersection[];
  renderFamilyFurniture: boolean;
  renderFamilyTrees: boolean;
  preview?: boolean;
  previewProfile?: StreetSectionProfile | null;
  preparedTerrain?: number | null;
  preparedSite?: PreparedStreetSite;
}) {
  const tiles = useContext(TilesRendererContext);
  const raycasterRef = useRef(new THREE.Raycaster());
  // Across a district plan, distribute terrain rays over the full sampling
  // interval instead of making every street probe the tiles on one frame.
  const frameCountRef = useRef(streetTerrainSampleOffset(zone.id, TERRAIN_SAMPLE_FRAME_INTERVAL));
  const attemptsRef = useRef(0);
  const nextStationRef = useRef(0);
  const rawTerrainRef = useRef<Array<{
    center: number | null;
    left: number | null;
    right: number | null;
  }> | null>(null);
  const frozenRef = useRef(false);
  const [stationTerrain, setStationTerrain] = useState<StreetStationTerrain[] | null>(null);
  const [measuredTerrain, setMeasuredTerrain] = useState<StreetStationTerrain[] | null>(null);
  const [alignmentUnavailable, setAlignmentUnavailable] = useState(false);
  const [preparedTilesReady, setPreparedTilesReady] = useState(false);
  const groundRetryRef = useRef(createStreetGroundRetry());
  const [alignmentRetry, setAlignmentRetry] = useState(0);
  const sectionProfile = useMemo(
    () => previewProfile !== undefined ? previewProfile : resolvePilotStreetSectionProfile(zone),
    [zone, previewProfile],
  );
  const hasAuthoredNetworkGround = Boolean(getStreetNetworkGroundMeta(zone));
  const bandMaterials = useMemo(() => {
    if (!sectionProfile) return [];
    const resourcesByKey = new Map<string, StreetSurfaceMaterialResources>();
    return sectionProfile.bands
      .filter((band) => band.sourceType !== 'setback')
      .map((band) => {
      const recipe = resolveStreetBandMaterial(sectionProfile, band);
      const existing = resourcesByKey.get(recipe.cacheKey);
      if (existing) return existing;
      const resources = createStreetSurfaceMaterialResources(recipe.kind, recipe.options);
      Object.assign(resources.material, {
        depthTest: PUBLIC_REALM_DETAIL_DEPTH.depthTest,
        depthWrite: PUBLIC_REALM_DETAIL_DEPTH.depthWrite,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
      });
      resourcesByKey.set(recipe.cacheKey, resources);
      return resources;
    });
  }, [sectionProfile]);
  useEffect(
    () => retainResourceForDeferredDisposal(bandMaterials, (ownedMaterials) => {
      new Set(ownedMaterials).forEach((resources) => resources.dispose());
    }),
    [bandMaterials],
  );

  // Centerline in lng/lat, densified so stations follow terrain.
  const { centerLngLat, centroid, halfWidth, sectionScale } = useMemo(() => {
    const center = extractRenderableStreetCenterline(zone);
    if (center.length < 2) return {
      centerLngLat: null, centroid: null, halfWidth: 0, sectionScale: 1,
    };
    let lng = 0;
    let lat = 0;
    for (const c of center) {
      lng += c[0];
      lat += c[1];
    }
    lng /= center.length;
    lat /= center.length;
    const mPerLon = metersPerDegLon(lat);
    const localPts: LocalPt[] = center.map((c) => ({
      x: (c[0] - lng) * mPerLon,
      y: (c[1] - lat) * METERS_PER_DEG_LAT,
    }));
    const densified = densifyPolyline(localPts, STREET_DETAIL_3D.stationStep_m);
    const normals = stationNormals(densified);
    const back = densified.map((p) => [
      lng + p.x / mPerLon,
      lat + p.y / METERS_PER_DEG_LAT,
    ]);
    const resolvedHalfWidth = sectionProfile?.metricWidthLocked
      ? (sectionProfile.targetRowM ?? sectionProfile.rowM) / 2
      : effectiveRoadWidth(zone.properties) / 2;
    return {
      centerLngLat: { local: densified, lngLat: back, normals },
      centroid: { lng, lat },
      halfWidth: resolvedHalfWidth,
      sectionScale: sectionProfile?.metricWidthLocked
        ? (sectionProfile.targetRowM ?? sectionProfile.rowM) / sectionProfile.rowM
        : (sectionProfile ? (resolvedHalfWidth * 2) / sectionProfile.rowM : 1),
    };
    // zone.updated_at covers property edits that re-buffer the polygon
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zone.coordinates, zone.updated_at, zone.properties, sectionProfile]);

  const storedTerrain = zoneStoredTerrain(zone);
  const [sampledTerrain, setSampledTerrain] = useState<number | null>(null);
  const hitFlagsRef = useRef<boolean[] | null>(null);
  const passRef = useRef(0);
  const sharedGround = useStreetGround(centroid?.lng, centroid?.lat);
  const frameElevation = sharedGround.height ?? preparedTerrain ?? preparedSite?.elevation ?? resolveZoneTerrainHeight(sampledTerrain, storedTerrain, fallbackTerrainHeight);
  const sharedStations = useMemo(() => centerLngLat && sharedGround.offsetAt
    ? sharedStreetStationTerrain(centerLngLat.local, centerLngLat.normals, halfWidth, sharedGround.offsetAt) : null,
  [centerLngLat, halfWidth, sharedGround.offsetAt]);
  const sharedBlocked = sharedGround.blocked || (sharedGround.active && sharedStations === null);
  const preparedPreview = useMemo(() => preparedSite && centerLngLat && centroid
    ? preparedStreetPreview(preparedSite, centerLngLat.local, centerLngLat.normals, centroid, halfWidth, frameElevation) : null,
  [preparedSite, centerLngLat, centroid, halfWidth, frameElevation]);
  const placementTerrain = sharedGround.active ? undefined : stationTerrain ?? preparedPreview;
  const nativePilot = nativeStreetPilotForZone(zone, preview);
  const sourceDeck = nativePilot?.program?.bridge?.deckHeightM ?? 0;
  const bridgeSeat = proposedRoadDeckHeight(zone.properties, sourceDeck) - sourceDeck;
  const nativeProblem = nativePilot && centerLngLat
    ? nativeStreetLocalRouteProblem(nativePilot, centerLngLat.local, zone.properties?.road_native_stops) : null;
  const bridgeApproach = useMemo(() => nativePilot && centroid && !nativeProblem && preparedTerrain !== null
    ? bridgeGroundApproachMesh(zone, centroid) : null, [nativePilot, centroid, nativeProblem, preparedTerrain, zone]);
  useEffect(() => () => bridgeApproach?.dispose(), [bridgeApproach]);
  const requiresPreparedAlignment = Boolean(preparedSite) && preparedTerrain === null && !sharedGround.active;
  const alignmentStatus = !requiresPreparedAlignment ? 'ready' : alignmentUnavailable ? 'unavailable' : stationTerrain ? 'ready' : 'sampling';
  const alignmentData = {streetGroundStatus: alignmentStatus, streetGroundZoneId: zone.id,
    streetGroundDiagnostics: requiresPreparedAlignment ? {
      tilesReady: preparedTilesReady, passes: passRef.current,
      retries: alignmentRetry,
      missingStations: rawTerrainRef.current?.filter(sample => !completeStreetStation(sample)).length ?? 0,
    } : undefined};

  // Geometry edits (vertex drag commits, re-buffering) change coordinates
  // under the SAME zone id — the frozen drape state must restart or curbs
  // keep the old location's elevations.
  useEffect(() => {
    frozenRef.current = false;
    attemptsRef.current = 0;
    nextStationRef.current = 0;
    passRef.current = 0;
    rawTerrainRef.current = null;
    hitFlagsRef.current = null;
    setStationTerrain(null);
    setMeasuredTerrain(null);
    setSampledTerrain(null);
    setAlignmentUnavailable(false);
    groundRetryRef.current = createStreetGroundRetry();
    setAlignmentRetry(0);
  }, [centerLngLat, sharedGround.revision, preparedSite]);

  useEffect(() => {
    if (!requiresPreparedAlignment) return;
    let canceled = false;
    setPreparedTilesReady(false);
    // Do not spend all measurement attempts against coarse startup tiles.
    // The editable inside preview is already seated on the prepared level.
    void waitForCaptureTileReadiness(tiles, {timeoutMs: 45000}).then(ready => {
      if (canceled) return;
      setPreparedTilesReady(ready);
      if (!ready) {
        groundRetryRef.current.failed(tiles?.visibleTiles);
        setAlignmentUnavailable(true);
      }
    });
    return () => { canceled = true; };
  }, [tiles, requiresPreparedAlignment, centerLngLat, preparedSite, alignmentRetry]);

  // Drape-and-freeze: first resolve the frame anchor, then batch-sample
  // per-station elevations relative to it. Batches are interval-gated too —
  // consecutive-frame sampling right after mount rays against coarse LOD
  // tiles and bakes garbage; missed stations get re-sampled across passes.
  useFrame(() => {
    if (requiresPreparedAlignment && alignmentUnavailable
      && groundRetryRef.current.shouldRetry(tiles?.visibleTiles, performance.now())) {
      frozenRef.current = false;
      rawTerrainRef.current = null;
      hitFlagsRef.current = null;
      nextStationRef.current = 0;
      passRef.current = 0;
      setAlignmentUnavailable(false);
      setPreparedTilesReady(false);
      setAlignmentRetry(value => value + 1);
      return;
    }
    if (sharedGround.active || preparedTerrain !== null || frozenRef.current || !centerLngLat || !centroid) return;
    if (preparedSite && !preparedTilesReady) return;
    frameCountRef.current += 1;
    if (frameCountRef.current % TERRAIN_SAMPLE_FRAME_INTERVAL !== 0) return;
    const tilesGroup = tiles?.group;
    if (!tilesGroup || tilesGroup.children.length === 0) return;

    const anchored = preparedSite !== undefined || sampledTerrain !== null;
    if (!anchored) {
      if (attemptsRef.current >= TERRAIN_SAMPLE_MAX_ATTEMPTS) {
        frozenRef.current = true;
        return;
      }
      attemptsRef.current += 1;
      const mid = centerLngLat.lngLat[Math.floor(centerLngLat.lngLat.length / 2)];
      const samples = [centerLngLat.lngLat[0], mid, centerLngLat.lngLat[centerLngLat.lngLat.length - 1]]
        .map(([lng, lat]) => raycastTerrainHeightAtLatLng(lng, lat, tilesGroup, raycasterRef.current));
      const filtered = getObjectFilteredTerrainHeight(samples, storedTerrain);
      const groundCandidate = resolvePublicRealmGroundAnchor(
        filtered,
        storedTerrain,
        fallbackTerrainHeight,
        4,
      );
      if (
        groundCandidate !== null
        && isPlausibleTerrainAnchor(groundCandidate, storedTerrain ?? fallbackTerrainHeight)
      ) setSampledTerrain(groundCandidate);
      return;
    }

    // Anchor known — drape stations in gated batches, accumulated in refs
    // (state is set ONCE at freeze so geometry rebuilds once).
    const anchor = preparedSite?.elevation ?? resolveZoneTerrainHeight(sampledTerrain, storedTerrain, fallbackTerrainHeight);
    const n = centerLngLat.lngLat.length;
    if (!rawTerrainRef.current || rawTerrainRef.current.length !== n) {
      rawTerrainRef.current = Array.from({ length: n }, () => ({
        center: null,
        left: null,
        right: null,
      }));
      hitFlagsRef.current = new Array<boolean>(n).fill(false);
      nextStationRef.current = 0;
      passRef.current = 0;
    }
    const rawTerrain = rawTerrainRef.current;
    const hits = hitFlagsRef.current!;
    const mPerLon = metersPerDegLon(centroid.lat);
    let i = nextStationRef.current;
    let processed = 0;
    while (i < n && processed < STATIONS_PER_BATCH) {
      if (!hits[i]) {
        const point = centerLngLat.local[i];
        const normal = centerLngLat.normals[i];
        let measuredStation = false;
        const probeAt = (offsetM: number): number | null => {
          const lng = centroid.lng + (point.x + normal.x * offsetM) / mPerLon;
          const lat = centroid.lat + (point.y + normal.y * offsetM) / METERS_PER_DEG_LAT;
          if (preparedSite && sharedSiteGroundContains(preparedSite.ring, lng, lat)) return preparedSite.elevation;
          measuredStation = true;
          const sampled = raycastTerrainHeightAtLatLng(
            lng,
            lat,
            tilesGroup,
            raycasterRef.current,
          );
          return isPlausibleTerrainAnchor(sampled, anchor) ? sampled : null;
        };
        rawTerrain[i] = {
          center: probeAt(0),
          left: probeAt(halfWidth),
          right: probeAt(-halfWidth),
        };
        hits[i] = preparedSite ? completeStreetStation(rawTerrain[i]) : Object.values(rawTerrain[i]).some(Number.isFinite);
        if (measuredStation) processed++;
      }
      i++;
    }
    nextStationRef.current = i;
    if (i >= n) {
      const misses = hits.filter((x) => !x).length;
      if (misses > (preparedSite ? 0 : n * 0.2) && passRef.current < MAX_SAMPLE_PASSES) {
        passRef.current += 1;
        nextStationRef.current = 0;
        return;
      }
      if (preparedSite && misses > 0) {
        frozenRef.current = true;
        groundRetryRef.current.failed(tiles?.visibleTiles);
        setAlignmentUnavailable(true);
        return;
      }
      const fitSamples: TerrainContactSample[] = [];
      rawTerrain.forEach((sample, stationIndex) => {
        const point = centerLngLat.local[stationIndex];
        const normal = centerLngLat.normals[stationIndex];
        ([
          [0, sample.center],
          [halfWidth, sample.left],
          [-halfWidth, sample.right],
        ] as const).forEach(([offsetM, elevation]) => {
          if (!Number.isFinite(elevation)) return;
          fitSamples.push({
            x: point.x + normal.x * offsetM,
            y: point.y + normal.y * offsetM,
            z: elevation as number,
          });
        });
      });
      const plane = fitTerrainContactPlane(fitSamples, {
        fallbackElevationMeters: anchor,
        outlierToleranceMeters: 1.5,
      });
      const profile = rawTerrain.map((sample, stationIndex): StreetStationTerrain => {
        const point = centerLngLat.local[stationIndex];
        const normal = centerLngLat.normals[stationIndex];
        const elevationAt = (offsetM: number, sampled: number | null): number => {
          const x = point.x + normal.x * offsetM;
          const y = point.y + normal.y * offsetM;
          // Prepared public connections require all three real hits. Preserve
          // their endpoint elevations instead of replacing them with a fitted
          // interior plane that can leave the road floating above its junction.
          const measured = preparedSite ? sampled! : resolveTerrainContactElevation(plane, sampled, x, y) ?? anchor;
          return preparedStreetElevation(preparedSite, centroid.lng + x / mPerLon,
            centroid.lat + y / METERS_PER_DEG_LAT, measured) - anchor;
        };
        return {
          centerZ: elevationAt(0, sample.center),
          leftZ: elevationAt(halfWidth, sample.left),
          rightZ: elevationAt(-halfWidth, sample.right),
          halfWidthM: halfWidth,
        };
      });
      frozenRef.current = true;
      setMeasuredTerrain(preparedSite ? rawTerrain.map(sample => ({centerZ:sample.center!-anchor,
        leftZ:sample.left!-anchor,rightZ:sample.right!-anchor,halfWidthM:halfWidth})) : null);
      setStationTerrain(profile);
    }
  });

  const preparedEdgeGeometry = useMemo(() => {
    if (!preparedSite || !centerLngLat || !stationTerrain || !measuredTerrain || sharedGround.active || !sectionProfile) return null;
    const bands = sectionProfile.bands.filter(band => band.sourceType !== 'setback');
    if (!bands.length) return null;
    return createPreparedStreetEdges(centerLngLat.local,stationTerrain,measuredTerrain,
      Math.min(...bands.map(band=>band.startM))*sectionScale,Math.max(...bands.map(band=>band.endM))*sectionScale);
  }, [preparedSite,centerLngLat,stationTerrain,measuredTerrain,sharedGround.active,sectionProfile,sectionScale]);
  useEffect(() => preparedEdgeGeometry
    ? retainResourceForDeferredDisposal(preparedEdgeGeometry, geometry => geometry.dispose()) : undefined, [preparedEdgeGeometry]);

  const geometries = useMemo(() => {
    if (!centerLngLat || sharedBlocked || nativeProblem) return null;
    const zs = placementTerrain ?? undefined;
    const mPerLon = centroid ? metersPerDegLon(centroid.lat) : 1;
    const connectedIntersectionNodes = intersectionNodes.filter((node) => node.zoneIds.includes(zone.id));
    const curbRampClearanceMask = centerLngLat.local.map((point) => (
      Boolean(centroid) && connectedIntersectionNodes.filter((node) => !node.surfaceLayout).some((node) => {
        const localX = (node.longitude - centroid!.lng) * mPerLon;
        const localY = (node.latitude - centroid!.lat) * METERS_PER_DEG_LAT;
        const clearanceM = Math.max(node.axisAHalfWidthM, node.axisBHalfWidthM) + 4;
        return Math.hypot(point.x - localX, point.y - localY) <= clearanceM;
      })
    ));
    const bands = sectionProfile
      ? sectionProfile.bands
        .filter((band) => band.sourceType !== 'setback')
        .map((band) => ({
          band,
          geometry: buildRibbonBandGeometry(
            centerLngLat.local,
            band.startM * sectionScale,
            band.endM * sectionScale,
            band.liftM,
            zs,
          ),
        }))
        .filter((item): item is typeof item & { geometry: THREE.BufferGeometry } => Boolean(item.geometry))
      : [];
    const markings = sectionProfile
      ? sectionProfile.markings
        .map((marking) => ({
          marking,
          geometry: marking.dashed
            ? buildDashGeometry(
              centerLngLat.local,
              {
                ...STREET_DETAIL_3D,
                dashLength_m: 3,
                dashGap_m: 5,
                dashWidth_m: marking.widthM * sectionScale,
                dashLift_m: PUBLIC_REALM_STREET_MARKING_LIFT_METERS,
              },
              zs,
              marking.offsetM * sectionScale,
            )
            : buildRibbonBandGeometry(
              centerLngLat.local,
              (marking.offsetM - marking.widthM / 2) * sectionScale,
              (marking.offsetM + marking.widthM / 2) * sectionScale,
              PUBLIC_REALM_STREET_MARKING_LIFT_METERS,
              zs,
            ),
        }))
        .filter((item): item is typeof item & { geometry: THREE.BufferGeometry } => Boolean(item.geometry))
      : [];
    const isCompleteMainStreet = sectionProfile?.archetypeId === 'main_street_complete';
    const parkingMarkings = sectionProfile && (sectionProfile.manualSection || isCompleteMainStreet || nativePilot?.id === 'student_main_street_v1')
      ? sectionProfile.bands
        .filter((band) => band.kind === 'parking')
        .map((band) => buildParkingStallMarkingGeometry(
          centerLngLat.local,
          band.startM * sectionScale,
          band.endM * sectionScale,
          zs,
          6,
          13,
          curbRampClearanceMask,
        ))
        .filter((geometry): geometry is THREE.BufferGeometry => Boolean(geometry))
      : [];
    const sharrows = isCompleteMainStreet
      ? buildSharrowGeometry(
        centerLngLat.local,
        sectionProfile.bands
          .filter((band) => band.kind === 'motor')
          .map((band) => band.centerM * sectionScale),
        zs,
        28,
        18,
        curbRampClearanceMask,
      )
      : null;
    const result = {
      nativeProgram: nativePilot?.program ? buildNativeStreetProgram(nativePilot.program,nativePilot.widthM,nativePilot.fixtureLengthM,centerLngLat.local,zone.properties?.road_native_stops) : [],
      curbs: sectionProfile
        ? (sectionProfile.renderCurbs
          ? buildOffsetCurbGeometry(
            centerLngLat.local,
            sectionProfile.curbOffsetsM.map((offset) => offset * sectionScale),
            STREET_DETAIL_3D,
            zs,
            curbRampClearanceMask,
          )
          : null)
        : buildCurbBandGeometry(centerLngLat.local, halfWidth, STREET_DETAIL_3D, zs),
      dashes: sectionProfile ? null : buildDashGeometry(centerLngLat.local, STREET_DETAIL_3D, zs),
      bands,
      markings,
      parkingMarkings,
      sharrows,
    };
    // The node owns its junction footprint once. Clip all overlapping flatwork,
    // markings and curb walls exactly, including long sparsely sampled segments.
    if (centroid) {
      const trim = (source: THREE.BufferGeometry | null) => {
        let geometry = source;
        for (const node of connectedIntersectionNodes) {
          if (!geometry || !node.surfaceLayout) continue;
          const next = clipStreetGeometryOutsideJunction(geometry, node.surfaceLayout,
            (node.longitude - centroid.lng) * mPerLon,
            (node.latitude - centroid.lat) * METERS_PER_DEG_LAT);
          geometry.dispose(); geometry = next;
        }
        return geometry;
      };
      result.curbs = trim(result.curbs); result.dashes = trim(result.dashes);
      result.sharrows = trim(result.sharrows);
      result.bands.forEach((item) => { item.geometry = trim(item.geometry)!; });
      result.nativeProgram.forEach((item) => { item.geometry = trim(item.geometry)!; });
      result.markings.forEach((item) => { item.geometry = trim(item.geometry)!; });
      result.parkingMarkings = result.parkingMarkings.map((item) => trim(item)!);
    }
    if (sharedGround.offsetAt) {
      const items = [result.curbs, result.dashes, result.sharrows, ...result.bands.map((item) => item.geometry), ...result.nativeProgram.map(item=>item.geometry),
        ...result.markings.map((item) => item.geometry), ...result.parkingMarkings].filter((item): item is THREE.BufferGeometry => item !== null);
      if (items.some((item) => !applySharedStreetGround(item, sharedGround.offsetAt!, 0, 0, sharedGround.grid))) {
        items.forEach((item) => item.dispose()); return null;
      }
    }
    return result;
  }, [centerLngLat, centroid, halfWidth, intersectionNodes, sectionProfile, sectionScale, placementTerrain, zone.id, zone.properties?.road_native_stops, nativePilot, sharedGround.offsetAt, sharedGround.grid, sharedBlocked, nativeProblem]);

  useEffect(() => {
    if(preview || !centroid || !geometries || sharedBlocked || nativeProblem || hasAuthoredNetworkGround
      || (nativePilot?.program?.preparedLevelOnly && !nativeStreetHasPreparedGround(preparedTerrain,Boolean(preparedSite),sharedGround.active)))return;
    const surfaces=nativePilot?.program
      ? geometries.nativeProgram.filter(item=>/^(asphalt|road|roadbrick|paving|concrete|sidewalk|cycle)$/.test(item.material)).map(item=>item.geometry)
      : geometries.bands.filter(item=>!['planting','median','buffer','other'].includes(item.band.kind)).map(item=>item.geometry);
    if(!surfaces.length)return;
    return registerSafetySurface({id:zone.id,lng:centroid.lng,lat:centroid.lat,height:frameElevation,geometries:surfaces});
  },[preview,centroid,geometries,sharedBlocked,nativeProblem,hasAuthoredNetworkGround,nativePilot,preparedTerrain,preparedSite,sharedGround.active,zone.id,frameElevation]);

  const clearOfJunction = useMemo(() => (point: {x: number; y: number}) => !centroid || !intersectionNodes.some(node =>
    node.zoneIds.includes(zone.id) && node.surfaceLayout && streetJunctionContainsPoint(node.surfaceLayout,
      point.x - (node.longitude - centroid.lng) * metersPerDegLon(centroid.lat),
      point.y - (node.latitude - centroid.lat) * METERS_PER_DEG_LAT, 2)), [centroid, intersectionNodes, zone.id]);
  const authoredOptions=useMemo(()=>({
    fixtureAllowed:clearOfJunction,
    trim(source:THREE.BufferGeometry){
      let result:THREE.BufferGeometry|null=source;
      if(!centroid)return result;
      for(const node of intersectionNodes){
        if(!result || !node.surfaceLayout || !node.zoneIds.includes(zone.id))continue;
        const next=clipStreetGeometryOutsideJunction(result,node.surfaceLayout,
          (node.longitude-centroid.lng)*metersPerDegLon(centroid.lat),(node.latitude-centroid.lat)*METERS_PER_DEG_LAT);
        if(result!==source && result!==next)result.dispose();result=next;
      }
      return result;
    }
  }),[clearOfJunction,centroid,intersectionNodes,zone.id]);
  const woonerfPlanters = useMemo(() => {
    if (
      !centerLngLat
      || !sectionProfile
      || !['woonerf_shared_street', 'yield_street'].includes(sectionProfile.archetypeId)
    ) return [];
    return buildWoonerfPlanterPlacements(centerLngLat.local, halfWidth, placementTerrain).filter(clearOfJunction);
  }, [centerLngLat, halfWidth, sectionProfile, placementTerrain, clearOfJunction]);

  const woonerfTrees = useMemo(
    () => woonerfPlanters.map((placement, index) => ({
      x: placement.x,
      y: placement.y,
      z: placement.z + 0.54,
      yawRad: placement.rotation + index * 0.73,
      scale: 0.68 + (index % 3) * 0.07,
    })),
    [woonerfPlanters],
  );

  const woonerfPlayNodes = useMemo(
    () => sectionProfile?.archetypeId === 'woonerf_shared_street'
      ? buildWoonerfPlayPlacements(woonerfPlanters)
      : [],
    [sectionProfile?.archetypeId, woonerfPlanters],
  );

  const yieldStreetSigns = useMemo(() => (
    centerLngLat && sectionProfile?.archetypeId === 'yield_street'
      ? buildYieldStreetEntrySignPlacements(centerLngLat.local, halfWidth, placementTerrain).filter(clearOfJunction)
      : []
  ), [centerLngLat, halfWidth, sectionProfile?.archetypeId, placementTerrain, clearOfJunction]);

  const woonerfBenches = useMemo(
    () => woonerfPlanters
      .filter((_, index) => index % 2 === 1)
      .map((placement) => {
        const offset = -1.52;
        return {
          x: placement.x - Math.sin(placement.rotation) * offset,
          y: placement.y + Math.cos(placement.rotation) * offset,
          z: placement.z,
          yawRad: placement.rotation,
          scale: 0.92,
        };
      }),
    [woonerfPlanters],
  );

  const familyFixtures = useMemo(() => {
    const mPerLon = centroid ? metersPerDegLon(centroid.lat) : 1;
    const fixtures = buildStreetFamilyFixturePlacements({
      points: centerLngLat?.local ?? [],
      stationZ: placementTerrain,
      profile: sectionProfile,
      sectionScale,
      enabled: renderFamilyFurniture,
      clearancePoints: centroid
        ? [...intersectionNodes
          .filter((node) => node.zoneIds.includes(zone.id))
          .map((node) => ({
            x: (node.longitude - centroid.lng) * mPerLon,
            y: (node.latitude - centroid.lat) * METERS_PER_DEG_LAT,
          })), ...readCrossings(zone).flatMap(crossing=>{
            const station=crossingStation(zone,crossing.position);
            return station ? [{x:(station.point[0]-centroid.lng)*mPerLon,y:(station.point[1]-centroid.lat)*METERS_PER_DEG_LAT}] : [];
          })]
        : [],
    });
    const cleared = Object.fromEntries(Object.entries(fixtures).map(([key, value]) => [key,
      Array.isArray(value) ? value.filter(pose => !pose || typeof pose.x !== 'number' || typeof pose.y !== 'number' || clearOfJunction(pose)) : value,
    ])) as typeof fixtures;
    if (!sharedGround.offsetAt) return cleared;
    return seatStreetFamilyFixtures(cleared, sharedGround.offsetAt);
  }, [
    centerLngLat,
    centroid,
    intersectionNodes,
    clearOfJunction,
    renderFamilyFurniture,
    sectionProfile,
    sectionScale,
    placementTerrain,
    sharedGround.offsetAt,
    zone,
  ]);

  // r3f does not dispose geometry props — without this every drape freeze,
  // edit commit, and zone delete leaks the previous buffers.
  useEffect(() => {
    if (!geometries) return undefined;
    return retainResourceForDeferredDisposal(geometries, (ownedGeometries) => {
      ownedGeometries.curbs?.dispose();
      ownedGeometries.dashes?.dispose();
      ownedGeometries.bands.forEach((item) => item.geometry.dispose());
      ownedGeometries.nativeProgram.forEach((item) => item.geometry?.dispose());
      ownedGeometries.markings.forEach((item) => item.geometry.dispose());
      ownedGeometries.parkingMarkings.forEach((geometry) => geometry.dispose());
      ownedGeometries.sharrows?.dispose();
    });
  }, [geometries]);

  const nativePilotModules = useMemo(() => {
    if (!nativePilot || !centerLngLat || !centroid || nativeProblem) return [];
    const longitudeScale = metersPerDegLon(centroid.lat);
    return clearBridgeOverhead(placeNativeStreetModules(
      nativePilot,
      centerLngLat.local.map((point, index) => ({ ...point, z: placementTerrain?.[index]?.centerZ ?? 0 })),
      intersectionNodes.filter(node => node.zoneIds.includes(zone.id)).map(node => ({
        x: (node.longitude - centroid.lng) * longitudeScale,
        y: (node.latitude - centroid.lat) * METERS_PER_DEG_LAT,
        clearanceM: Math.max(node.axisAHalfWidthM, node.axisBHalfWidthM) + 4,
        ...(node.surfaceLayout ? { overlapsFootprint: (points:Array<{x:number;y:number}>) => streetJunctionOverlapsFootprint(node.surfaceLayout!,points,
          (node.longitude-centroid.lng)*longitudeScale,(node.latitude-centroid.lat)*METERS_PER_DEG_LAT) } : {}),
      })),
      zone.properties?.road_native_stops,
    ), centroid, sceneZones, zone.id);
  }, [nativePilot, centerLngLat, centroid, placementTerrain, intersectionNodes, zone.id, zone.properties?.road_native_stops, sceneZones, nativeProblem]);

  if (nativeProblem) return <StreetRenderProblem zone={zone} message={nativeProblem} preview={preview} />;
  if (!centerLngLat || !centroid || !geometries) return requiresPreparedAlignment
    ? <group userData={{...alignmentData, streetGroundStatus: 'unavailable'}} /> : null;
  // Interior routes use the prepared parcel's resolved elevation. preparedSite
  // is only passed for routes that continue outside to an existing public road.
  if(nativePilot?.program?.preparedLevelOnly && !nativeStreetHasPreparedGround(preparedTerrain, Boolean(preparedSite), sharedGround.active))
    return <group userData={{...alignmentData,streetGroundStatus:'unavailable',nativeStreetStatus:'error'}}/>;
  const seat = <T extends { x: number; y: number; z: number }>(poses: T[]) => sharedGround.offsetAt
    ? poses.flatMap((pose) => { const seated = seatStreetFixture(pose, sharedGround.offsetAt!); return seated ? [seated] : []; }) : poses;

  const authored=readCustomSection(zone.properties);
  if (authored) {
    return <EastNorthUpFrame lat={centroid.lat*DEG_TO_RAD} lon={centroid.lng*DEG_TO_RAD} height={frameElevation}>
      <group userData={alignmentData}><AuthoredBlock section={authored} options={authoredOptions} points={centerLngLat.local} terrain={placementTerrain??undefined}/></group>
    </EastNorthUpFrame>;
  }
  return (
    <EastNorthUpFrame
      lat={centroid.lat * DEG_TO_RAD}
      lon={centroid.lng * DEG_TO_RAD}
      height={frameElevation}
    >
      <group userData={alignmentData} />
      {!hasAuthoredNetworkGround && !nativePilot?.program && geometries.bands.map(({ band, geometry }, index) => (
        <mesh
          key={`${band.sourceType}-${band.startM}`}
          geometry={geometry}
          renderOrder={RENDER_ORDER_FLATWORK}
          frustumCulled={false}
        >
          <primitive object={bandMaterials[index].material} attach="material" />
        </mesh>
      ))}
      {geometries.nativeProgram.map(({material,geometry})=>geometry && <mesh key={`native-${material}`} geometry={geometry} receiveShadow renderOrder={RENDER_ORDER_FLATWORK}>
        <meshStandardMaterial color={new THREE.Color().setRGB(...(nativePilot!.program!.palette[material] as [number,number,number]))} roughness={.86} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-3}
          polygonOffsetUnits={nativePilot!.program!.adapter === 'narrow-pathway-v1'
            ? -6 - Array.from(nativePilot!.id).reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 1), 0) / 10000
            : -6}/>
      </mesh>)}
      {bridgeApproach && <mesh geometry={bridgeApproach} receiveShadow name="bridge-ground-approaches" renderOrder={RENDER_ORDER_FLATWORK}>
        <meshStandardMaterial vertexColors
          roughness={.86} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-6} />
      </mesh>}
      {geometries.markings.map(({ marking, geometry }, index) => (
        <mesh
          key={`${marking.offsetM}-${index}`}
          geometry={geometry}
          renderOrder={RENDER_ORDER_DASHES}
          frustumCulled={false}
        >
          <meshBasicMaterial
            color={marking.color}
            depthTest={PUBLIC_REALM_DECAL_DEPTH.depthTest}
            depthWrite={PUBLIC_REALM_DECAL_DEPTH.depthWrite}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-8}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
      {[...geometries.parkingMarkings, ...(geometries.sharrows ? [geometries.sharrows] : [])]
        .map((geometry, index) => (
          <mesh
            key={`street-signature-marking-${index}`}
            geometry={geometry}
            renderOrder={RENDER_ORDER_DASHES + 1}
            frustumCulled={false}
          >
            <meshBasicMaterial
              color={sectionProfile?.appearance?.palette.marking ?? DASH_COLOR}
              depthTest={PUBLIC_REALM_DECAL_DEPTH.depthTest}
              depthWrite={PUBLIC_REALM_DECAL_DEPTH.depthWrite}
              polygonOffset
              polygonOffsetFactor={-5}
              polygonOffsetUnits={-10}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      {geometries.curbs && (
        <mesh geometry={geometries.curbs} renderOrder={RENDER_ORDER_RAISED} frustumCulled={false}>
          <meshStandardMaterial
            color={sectionProfile?.appearance?.palette.curb ?? CURB_COLOR}
            roughness={0.94}
            metalness={0}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-4}
          />
        </mesh>
      )}
      {preparedEdgeGeometry && <mesh name="prepared-street-ground-edges" geometry={preparedEdgeGeometry} renderOrder={RENDER_ORDER_RAISED}>
        <meshStandardMaterial color="#938c80" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>}
      {geometries.dashes && (
        <mesh geometry={geometries.dashes} renderOrder={RENDER_ORDER_DASHES} frustumCulled={false}>
          <meshBasicMaterial
            color={DASH_COLOR}
            depthTest={PUBLIC_REALM_DECAL_DEPTH.depthTest}
            depthWrite={PUBLIC_REALM_DECAL_DEPTH.depthWrite}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-8}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      <GlobeLandscapeTreeStand placements={seat(woonerfTrees)} renderOrder={RENDER_ORDER_FURNITURE} />
      <GlobeLandscapeBenchStand placements={seat(woonerfBenches)} renderOrder={RENDER_ORDER_FURNITURE} />
      <GlobeLandscapeTreeStand
        placements={renderFamilyTrees ? familyFixtures.trees : []}
        renderOrder={RENDER_ORDER_FURNITURE}
      />
      <GlobeLandscapeBenchStand placements={familyFixtures.benches} renderOrder={RENDER_ORDER_FURNITURE} />
      <GlobeStreetLightInstances
        placements={familyFixtures.lights}
        metalColor={sectionProfile?.appearance?.palette.fixtureMetal ?? '#30383a'}
        renderOrder={RENDER_ORDER_FURNITURE}
      />
      <GlobeStreetMicrodetailInstances
        fixtures={familyFixtures}
        detailedPlanting={sectionProfile?.archetypeId === 'neighborhood_greenway'}
        fixtureMetalColor={sectionProfile?.appearance?.palette.fixtureMetal ?? '#30383a'}
        renderOrder={RENDER_ORDER_FURNITURE}
      />
      <GlobeStreetVehicleInstances
        placements={familyFixtures.parkedVehicles}
        renderOrder={RENDER_ORDER_FURNITURE + 2}
      />
      <GlobeStreetTransitShelterInstances
        placements={familyFixtures.transitShelters.map((placement) => ({
          ...placement,
          z: placement.z + placement.surfaceLiftM,
        }))}
        renderOrder={RENDER_ORDER_FURNITURE + 3}
      />
      {nativePilot && <group position-z={bridgeSeat}><GlobeNativeStreetPilotModules zone={zone} poses={seat(nativePilotModules)} expectedCount={nativePilotModules.length} clearanceKey={bridgeClearanceKey(sceneZones)} preview={preview} /></group>}
      {seat(yieldStreetSigns).map((placement, index) => (
        <group
          key={`yield-street-entry-sign-${index}`}
          position={[placement.x, placement.y, placement.z]}
          rotation={[0, 0, placement.yawRad]}
        >
          <mesh
            position={[0, 0, 0.82]}
            rotation={[Math.PI / 2, 0, 0]}
            renderOrder={RENDER_ORDER_FURNITURE + 1}
          >
            <cylinderGeometry args={[0.032, 0.042, 1.64, 8]} />
            <meshStandardMaterial color="#353b3c" metalness={0.55} roughness={0.42} />
          </mesh>
          <mesh
            position={[0, 0, 1.7]}
            rotation={[Math.PI / 2, 0, 0]}
            renderOrder={RENDER_ORDER_FURNITURE + 2}
          >
            <circleGeometry args={[0.36, 3, -Math.PI / 2]} />
            <meshStandardMaterial color="#c93434" roughness={0.65} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
      {seat(woonerfPlayNodes).map((placement, index) => (
        <group
          key={`woonerf-play-node-${index}`}
          position={[placement.x, placement.y, placement.z]}
          rotation={[0, 0, placement.rotation]}
          scale={placement.scale}
        >
          <mesh
            position={[0, 0, 0.045]}
            rotation={[Math.PI / 2, 0, 0]}
            renderOrder={RENDER_ORDER_FLATWORK + 1}
          >
            <cylinderGeometry args={[1.08, 1.08, 0.09, 20]} />
            <meshStandardMaterial color="#b89163" roughness={0.96} />
          </mesh>
          {[-0.62, 0, 0.62].map((localX, boulderIndex) => (
            <mesh
              key={`play-boulder-${boulderIndex}`}
              position={[localX, boulderIndex % 2 === 0 ? -0.24 : 0.2, 0.2 + boulderIndex * 0.035]}
              scale={[0.34, 0.3, 0.28 + boulderIndex * 0.03]}
              renderOrder={RENDER_ORDER_FURNITURE}
            >
              <dodecahedronGeometry args={[1, 0]} />
              <meshStandardMaterial color={boulderIndex === 1 ? '#a98f6c' : '#8c806d'} roughness={1} />
            </mesh>
          ))}
          <mesh position={[0, 0.62, 0.28]} renderOrder={RENDER_ORDER_FURNITURE + 1}>
            <boxGeometry args={[1.55, 0.16, 0.16]} />
            <meshStandardMaterial color="#72513a" roughness={0.9} />
          </mesh>
        </group>
      ))}
      {seat(woonerfPlanters).map((placement, index) => (
        <group key={`woonerf-planter-${index}`}>
          <mesh
            position={[placement.centerX, placement.centerY, placement.centerZ + (sharedGround.offsetAt?.(placement.centerX, placement.centerY) ?? 0) + 0.17]}
            rotation={[0, 0, placement.rotation]}
            renderOrder={RENDER_ORDER_FURNITURE}
          >
            <boxGeometry args={[
              sectionProfile?.archetypeId === 'woonerf_shared_street' && index % 4 === 2
                ? 3.2
                : 0.55,
              halfWidth * 1.55,
              0.06,
            ]} />
            <meshStandardMaterial color="#d2bea0" roughness={0.90} />
          </mesh>
          <group
            position={[placement.x, placement.y, placement.z]}
            rotation={[0, 0, placement.rotation]}
            renderOrder={RENDER_ORDER_FURNITURE}
          >
            <mesh position={[0, 0, 0.25]} renderOrder={RENDER_ORDER_FURNITURE}>
              <boxGeometry args={[2.4, 1.2, 0.5]} />
              <meshStandardMaterial color="#765442" roughness={0.80} metalness={0.08} />
            </mesh>
            <mesh position={[0, 0, 0.53]} renderOrder={RENDER_ORDER_FURNITURE}>
              <boxGeometry args={[2.14, 0.94, 0.08]} />
              <meshStandardMaterial color="#3c3228" roughness={1} />
            </mesh>
            {[-0.72, 0, 0.72].map((shrubX, shrubIndex) => (
              <mesh
                key={`shrub-${shrubX}`}
                position={[shrubX, shrubIndex === 1 ? -0.18 : 0.16, 0.72 + shrubIndex * 0.03]}
                scale={[0.72, 0.58, 0.62 + shrubIndex * 0.08]}
                renderOrder={RENDER_ORDER_FURNITURE}
              >
                <icosahedronGeometry args={[0.46, 2]} />
                <meshStandardMaterial
                  color={shrubIndex === 1 ? '#6f8452' : '#587447'}
                  roughness={0.96}
                />
              </mesh>
            ))}
            {[-1.45, 1.45].map((bollardX) => (
              <mesh
                key={bollardX}
                position={[bollardX, 0, 0.42]}
                rotation={[Math.PI / 2, 0, 0]}
                renderOrder={RENDER_ORDER_FURNITURE}
              >
                <cylinderGeometry args={[0.09, 0.11, 0.84, 10]} />
                <meshStandardMaterial color="#343b3b" metalness={0.48} roughness={0.5} />
              </mesh>
            ))}
          </group>
        </group>
      ))}
    </EastNorthUpFrame>
  );
}

/** Parametric roundabout for roundabout-archetype zones. */
function RoundaboutDetail({
  zone,
  fallbackTerrainHeight,
  preparedTerrain = null,
}: {
  zone: SiteZone;
  fallbackTerrainHeight: number;
  preparedTerrain?: number | null;
}) {
  const tiles = useContext(TilesRendererContext);
  const raycasterRef = useRef(new THREE.Raycaster());
  const frameCountRef = useRef(streetTerrainSampleOffset(zone.id, TERRAIN_SAMPLE_FRAME_INTERVAL));
  const attemptsRef = useRef(0);
  const frozenRef = useRef(false);
  const [sampledTerrain, setSampledTerrain] = useState<number | null>(null);
  const [terrainPlane, setTerrainPlane] = useState<ReturnType<typeof fitTerrainContactPlane>>(null);
  const sectionProfile = useMemo(
    () => resolvePilotStreetSectionProfile(zone),
    [zone],
  );
  const hasAuthoredNetworkGround = Boolean(getStreetNetworkGroundMeta(zone));
  const appearance = sectionProfile?.appearance
    ?? STREET_APPEARANCE_KITS.classic_tree_lined_v1;
  const roundaboutMaterials = useMemo(() => {
    const ring = createStreetSurfaceMaterialResources('asphalt', {
      seed: `${appearance.id}:roundabout:ring`,
      anisotropy: 8,
    });
    const concrete = createStreetSurfaceMaterialResources('concrete', {
      seed: `${appearance.id}:roundabout:apron`,
      anisotropy: 8,
    });
    const planting = createStreetSurfaceMaterialResources('planting_grass', {
      seed: `${appearance.id}:roundabout:planting`,
      anisotropy: 8,
    });
    for (const resources of [ring, concrete, planting]) {
      Object.assign(resources.material, {
        depthTest: PUBLIC_REALM_DETAIL_DEPTH.depthTest,
        depthWrite: PUBLIC_REALM_DETAIL_DEPTH.depthWrite,
      });
    }
    return { ring, concrete, planting };
  }, [appearance.id]);
  useEffect(
    () => retainResourceForDeferredDisposal(roundaboutMaterials, (ownedMaterials) => {
      ownedMaterials.ring.dispose();
      ownedMaterials.concrete.dispose();
      ownedMaterials.planting.dispose();
    }),
    [roundaboutMaterials],
  );

  const frame = useMemo(() => computeFootprintFrame(zone.coordinates), [zone.coordinates]);
  const storedTerrain = zoneStoredTerrain(zone);
  const sharedGround = useStreetGround(frame?.centroidLng, frame?.centroidLat);
  const terrain = sharedGround.height ?? preparedTerrain ?? resolveZoneTerrainHeight(sampledTerrain, storedTerrain, fallbackTerrainHeight);
  const geometry = useMemo(() => {
    if (!frame || sharedGround.blocked) return null;
    const inscribed = Math.min(frame.longDim, frame.shortDim) / 2;
    const result = buildRoundaboutGeometry(inscribed, frame.bearingRad);
    if (!result) return result;
    const items = [
      result.ring,
      result.apron,
      result.island,
      result.splitters,
      result.splitterPlanting,
      result.sidewalks,
      result.approachMarkings,
    ];
    if (sharedGround.offsetAt) {
      if (items.some((item) => !applySharedStreetGround(item, sharedGround.offsetAt!, frame.rectCenterLocal[0], frame.rectCenterLocal[1], sharedGround.grid))) {
        items.forEach((item) => item.dispose()); return null;
      }
      return result;
    }
    if (!terrainPlane) return result;
    for (const item of items) {
      applyTerrainPlaneToStreetGeometry(
        item,
        terrainPlane,
        terrain,
        frame.rectCenterLocal[0],
        frame.rectCenterLocal[1],
      );
    }
    return result;
  }, [frame, terrain, terrainPlane, sharedGround.blocked, sharedGround.offsetAt, sharedGround.grid]);

  useEffect(() => {
    if (!geometry) return undefined;
    return retainResourceForDeferredDisposal(geometry, (ownedGeometry) => {
      ownedGeometry.ring.dispose();
      ownedGeometry.apron.dispose();
      ownedGeometry.island.dispose();
      ownedGeometry.splitters.dispose();
      ownedGeometry.splitterPlanting.dispose();
      ownedGeometry.sidewalks.dispose();
      ownedGeometry.approachMarkings.dispose();
    });
  }, [geometry]);

  // Zone moved/reshaped under the same id — resample the anchor.
  useEffect(() => {
    frozenRef.current = false;
    attemptsRef.current = 0;
    setSampledTerrain(null);
    setTerrainPlane(null);
  }, [frame, sharedGround.revision]);

  useFrame(() => {
    if (sharedGround.active || preparedTerrain !== null || frozenRef.current || !frame) return;
    frameCountRef.current += 1;
    if (frameCountRef.current % TERRAIN_SAMPLE_FRAME_INTERVAL !== 0) return;
    if (attemptsRef.current >= TERRAIN_SAMPLE_MAX_ATTEMPTS) {
      frozenRef.current = true;
      return;
    }
    attemptsRef.current += 1;
    const tilesGroup = tiles?.group;
    if (!tilesGroup || tilesGroup.children.length === 0) return;
    const ring = zone.coordinates;
    const step = Math.max(1, Math.floor(ring.length / 4));
    const probes: Array<[number, number]> = [[frame.centroidLng, frame.centroidLat]];
    for (let index = 0; index < ring.length && probes.length < 5; index += step) {
      probes.push([ring[index][0], ring[index][1]]);
    }
    const samples = probes.map(([lng, lat]) => (
      raycastTerrainHeightAtLatLng(lng, lat, tilesGroup, raycasterRef.current)
    ));
    const filtered = getObjectFilteredTerrainHeight(samples, storedTerrain);
    const groundCandidate = resolvePublicRealmGroundAnchor(
      filtered,
      storedTerrain,
      fallbackTerrainHeight,
      4,
    );
    if (
      groundCandidate !== null
      && isPlausibleTerrainAnchor(groundCandidate, storedTerrain ?? fallbackTerrainHeight)
    ) {
      const mPerLon = metersPerDegLon(frame.centroidLat);
      const contactSamples: TerrainContactSample[] = probes.flatMap(([lng, lat], index) => (
        isPlausibleTerrainAnchor(samples[index], groundCandidate)
          ? [{
            x: (lng - frame.centroidLng) * mPerLon,
            y: (lat - frame.centroidLat) * METERS_PER_DEG_LAT,
            z: samples[index] as number,
          }]
          : []
      ));
      setTerrainPlane(fitTerrainContactPlane(contactSamples, {
        fallbackElevationMeters: groundCandidate,
        outlierToleranceMeters: 1.5,
      }));
      setSampledTerrain(groundCandidate);
      frozenRef.current = true;
    }
  });

  if (!frame || !geometry) return null;
  const roundaboutTerrainZ = (x: number, y: number): number => sharedGround.offsetAt
    ? sharedGround.offsetAt(x + frame.rectCenterLocal[0], y + frame.rectCenterLocal[1]) ?? Number.NaN
    : terrainPlane
    ? terrainPlane.originZ + samplePlaneOffset(
      terrainPlane,
      x + frame.rectCenterLocal[0],
      y + frame.rectCenterLocal[1],
    ) - terrain
    : 0;
  const signRadiusM = (
    ROUNDABOUT_PARAMS.ICD / 2
    + ROUNDABOUT_PARAMS.SETBK
    + ROUNDABOUT_PARAMS.CW
    + 1.4
  ) * geometry.scale;
  const approachSigns = Array.from({ length: 4 }, (_, index) => {
    const angle = frame.bearingRad + index * Math.PI / 2;
    const x = Math.cos(angle) * signRadiusM;
    const y = Math.sin(angle) * signRadiusM;
    return {
      angle,
      x,
      y,
      z: roundaboutTerrainZ(x, y),
    };
  });
  const lampRadiusM = (
    ROUNDABOUT_PARAMS.ICD / 2
    + ROUNDABOUT_PARAMS.SETBK
    + ROUNDABOUT_PARAMS.CW
    + 1.8
  ) * geometry.scale;
  const lampLateralOffsetM = (ROUNDABOUT_PARAMS.APP / 2 + 1.15) * geometry.scale;
  const approachLights = Array.from({ length: 4 }, (_, index) => {
    const angle = frame.bearingRad + index * Math.PI / 2;
    const tangentX = Math.cos(angle);
    const tangentY = Math.sin(angle);
    const normalX = -tangentY;
    const normalY = tangentX;
    return [-1, 1].map((side) => {
      const x = tangentX * lampRadiusM + normalX * lampLateralOffsetM * side;
      const y = tangentY * lampRadiusM + normalY * lampLateralOffsetM * side;
      return {
        angle,
        x,
        y,
        z: roundaboutTerrainZ(x, y),
        stationIndex: 0,
        stationM: 0,
        tangentX,
        tangentY,
        normalX,
        normalY,
        yawRad: angle + (side < 0 ? Math.PI / 2 : -Math.PI / 2),
        offsetM: lampLateralOffsetM * side,
      };
    });
  }).flat();
  const approachTreeRadiusM = (
    ROUNDABOUT_PARAMS.ICD / 2
    + ROUNDABOUT_PARAMS.SETBK
    + ROUNDABOUT_PARAMS.CW
    + 3.8
  ) * geometry.scale;
  const approachTreeLateralOffsetM = (ROUNDABOUT_PARAMS.APP / 2 + 2.35) * geometry.scale;
  const roundaboutAppearanceStyle = (() => {
    switch (appearance.id) {
      case 'modern_minimalist_v1':
        return { canopyClass: 'columnar_deciduous' as const, lightStyle: 'contemporary' as const };
      case 'european_cobblestone_v1':
        return { canopyClass: 'pollarded_deciduous' as const, lightStyle: 'traditional' as const };
      case 'tropical_boulevard_v1':
        return { canopyClass: 'tropical_palm' as const, lightStyle: 'contemporary' as const };
      default:
        return { canopyClass: 'mature_deciduous' as const, lightStyle: 'traditional' as const };
    }
  })();
  const approachTrees = Array.from({ length: 4 }, (_, index) => {
    const angle = frame.bearingRad + index * Math.PI / 2;
    const tangentX = Math.cos(angle);
    const tangentY = Math.sin(angle);
    const normalX = -tangentY;
    const normalY = tangentX;
    return [-1, 1].map((side) => {
      const x = tangentX * approachTreeRadiusM + normalX * approachTreeLateralOffsetM * side;
      const y = tangentY * approachTreeRadiusM + normalY * approachTreeLateralOffsetM * side;
      return {
        x,
        y,
        z: roundaboutTerrainZ(x, y) + PUBLIC_REALM_STREET_SIDEWALK_SURFACE_LIFT_METERS,
        yawRad: angle + side * 0.67,
        scale: Math.max(0.42, 0.58 * geometry.scale),
        canopyClass: roundaboutAppearanceStyle.canopyClass,
      };
    });
  }).flat();

  if (sharedGround.active && (!Number.isFinite(roundaboutTerrainZ(0, 0))
    || [...approachSigns, ...approachLights, ...approachTrees].some((pose) => !Number.isFinite(pose.z)))) return null;
  return (
    <EastNorthUpFrame
      lat={frame.centroidLat * DEG_TO_RAD}
      lon={frame.centroidLng * DEG_TO_RAD}
      height={terrain}
    >
      <group position={[frame.rectCenterLocal[0], frame.rectCenterLocal[1], 0]}>
        {!hasAuthoredNetworkGround && (
          <>
            <mesh geometry={geometry.ring} renderOrder={RENDER_ORDER_FLATWORK} frustumCulled={false}>
              <primitive object={roundaboutMaterials.ring.material} attach="material" />
            </mesh>
            <mesh geometry={geometry.apron} renderOrder={RENDER_ORDER_FLATWORK} frustumCulled={false}>
              <primitive object={roundaboutMaterials.concrete.material} attach="material" />
            </mesh>
            <mesh geometry={geometry.sidewalks} renderOrder={RENDER_ORDER_RAISED} frustumCulled={false}>
              <primitive object={roundaboutMaterials.concrete.material} attach="material" />
            </mesh>
          </>
        )}
        <mesh geometry={geometry.island} renderOrder={RENDER_ORDER_RAISED} frustumCulled={false}>
          <primitive object={roundaboutMaterials.planting.material} attach="material" />
        </mesh>
        <mesh geometry={geometry.splitters} renderOrder={RENDER_ORDER_RAISED} frustumCulled={false}>
          <primitive object={roundaboutMaterials.concrete.material} attach="material" />
        </mesh>
        <mesh geometry={geometry.splitterPlanting} renderOrder={RENDER_ORDER_RAISED + 1} frustumCulled={false}>
          <primitive object={roundaboutMaterials.planting.material} attach="material" />
        </mesh>
        <mesh geometry={geometry.approachMarkings} renderOrder={RENDER_ORDER_DASHES + 1} frustumCulled={false}>
          <meshBasicMaterial
            color={appearance.palette.marking}
            depthTest={PUBLIC_REALM_DECAL_DEPTH.depthTest}
            depthWrite={PUBLIC_REALM_DECAL_DEPTH.depthWrite}
            side={THREE.DoubleSide}
          />
        </mesh>
        <GlobeTreeWells placements={approachTrees.map((tree, index) => ({ ...tree,
          yawRad: frame.bearingRad + Math.floor(index / 2) * Math.PI / 2,
          widthM: 1.6 * geometry.scale, lengthM: 1.8 * geometry.scale,
        }))} renderOrder={RENDER_ORDER_FURNITURE} />
        <GlobeLandscapeTreeStand
          placements={[
            { x: 0, y: 0, z: roundaboutTerrainZ(0, 0) + PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS + STREET_DETAIL_3D.islandHeight_m, yawRad: 0.37, scale: 0.72 * geometry.scale, canopyClass: roundaboutAppearanceStyle.canopyClass },
            ...approachTrees,
          ]}
          renderOrder={RENDER_ORDER_FURNITURE}
        />
        <GlobeStreetLightInstances
          placements={approachLights.map((placement) => ({
            ...placement,
            fixtureStyle: roundaboutAppearanceStyle.lightStyle,
          }))}
          metalColor={appearance.palette.fixtureMetal}
          renderOrder={RENDER_ORDER_FURNITURE}
        />
        {approachSigns.map((placement, index) => (
          <group
            key={`roundabout-yield-sign-${index}`}
            position={[placement.x, placement.y, placement.z]}
            rotation={[0, 0, placement.angle + Math.PI / 2]}
          >
            <mesh
              position={[0, 0, 0.9]}
              rotation={[Math.PI / 2, 0, 0]}
              renderOrder={RENDER_ORDER_FURNITURE + 1}
            >
              <cylinderGeometry args={[0.035, 0.045, 1.8, 8]} />
              <meshStandardMaterial color={appearance.palette.fixtureMetal} metalness={0.5} roughness={0.45} />
            </mesh>
            <mesh
              position={[0, 0, 1.82]}
              rotation={[Math.PI / 2, 0, 0]}
              renderOrder={RENDER_ORDER_FURNITURE + 2}
            >
              <circleGeometry args={[0.43, 3, -Math.PI / 2]} />
              <meshStandardMaterial color="#c93434" roughness={0.65} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
      </group>
    </EastNorthUpFrame>
  );
}

function AccessibleFourWayIntersectionDetail({
  node,
  zones,
  fallbackTerrainHeight,
  preparedTerrain = null,
}: {
  node: RenderStreetIntersection;
  zones: SiteZone[];
  fallbackTerrainHeight: number;
  preparedTerrain?: number | null;
}) {
  const tiles = useContext(TilesRendererContext);
  const raycasterRef = useRef(new THREE.Raycaster());
  const frameCountRef = useRef(streetTerrainSampleOffset(node.id, TERRAIN_SAMPLE_FRAME_INTERVAL));
  const attemptsRef = useRef(0);
  const frozenRef = useRef(false);
  const [sampledTerrain, setSampledTerrain] = useState<number | null>(null);
  const [terrainPlane, setTerrainPlane] = useState<ReturnType<typeof fitTerrainContactPlane>>(null);
  const connectedZones = useMemo(
    () => zones.filter((zone) => node.zoneIds.includes(zone.id)),
    [node.zoneIds, zones],
  );
  const intersectionControl = useMemo(
    () => resolveFourWayIntersectionControl(connectedZones),
    [connectedZones],
  );
  const storedTerrain = useMemo(() => {
    const values = connectedZones.map(zoneStoredTerrain).filter((value): value is number => value !== null);
    return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  }, [connectedZones]);
  const { profile: surfaceProfile, nativeColors } = useMemo(() => {
    const source = connectedZones.find((zone) => zone.id === node.surfaceLayout?.surfaceZoneId);
    const vehicle = node.surfaceLayout?.pedestrianAxes?.includes(true)
      ? connectedZones.find(zone => resolvePilotStreetSectionProfile(zone)?.bands.some((band) => band.kind === 'motor'))
      : undefined;
    const owner = vehicle ?? source;
    const palette = owner && nativeStreetPilotForZone(owner, true)?.program?.palette;
    const color = (rgb: number[] | undefined) => rgb && new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2]);
    return {
      profile: owner ? resolvePilotStreetSectionProfile(owner) : null,
      nativeColors: { motor: color(palette?.asphalt), sidewalk: color(palette?.paving) },
    };
  }, [connectedZones, node.surfaceLayout?.surfaceZoneId, node.surfaceLayout?.pedestrianAxes]);
  const promenadeProfile = useMemo(() => {
    const source = connectedZones.find((zone) => nativeStreetPilotForZone(zone)?.id === 'student_market_street_v1')
      ?? connectedZones.find(zone => nativeStreetPilotForZone(zone) && node.surfaceLayout?.pedestrianAxes?.includes(true)
        && !resolvePilotStreetSectionProfile(zone)?.bands.some(band => band.kind === 'motor'));
    return source ? resolvePilotStreetSectionProfile(source) : null;
  }, [connectedZones,node.surfaceLayout?.pedestrianAxes]);
  const surfaceMaterials = useMemo(() => {
    if (!surfaceProfile) return null;
    const make = (kind: 'motor' | 'sidewalk') => {
      if (nativeColors[kind]) return null;
      const band = surfaceProfile.bands.find((item) => item.kind === kind && !/furniture/i.test(item.label))
        ?? (kind === 'motor' ? surfaceProfile.bands.find((item) => item.kind === 'path') : undefined);
      if (!band) return null;
      const recipe = resolveStreetBandMaterial(surfaceProfile, band);
      return createStreetSurfaceMaterialResources(recipe.kind, recipe.options);
    };
    const promenadeBand = promenadeProfile?.bands.find((item) => item.kind === 'path')
      ?? promenadeProfile?.bands.find((item) => item.kind === 'sidewalk');
    const promenade = promenadeBand && promenadeProfile
      ? resolveStreetBandMaterial(promenadeProfile, promenadeBand) : null;
    return { pavement: make('motor'), sidewalks: make('sidewalk'),
      promenade: promenade ? createStreetSurfaceMaterialResources(promenade.kind, promenade.options) : null };
  }, [surfaceProfile, promenadeProfile, nativeColors]);
  useEffect(() => surfaceMaterials ? retainResourceForDeferredDisposal(surfaceMaterials, (owned) => {
    owned.pavement?.dispose(); owned.sidewalks?.dispose(); owned.promenade?.dispose();
  }) : undefined, [surfaceMaterials]);
  const appearance = surfaceProfile?.appearance ?? STREET_APPEARANCE_KITS[node.appearanceKitId];
  const sharedGround = useStreetGround(node.longitude, node.latitude);
  const terrain = sharedGround.height ?? preparedTerrain ?? resolveZoneTerrainHeight(sampledTerrain, storedTerrain, fallbackTerrainHeight);
  const [edit,setEdit]=useState<{key:string;setting:CornerSetting}|null>(null);
  const layout=useMemo(()=>{
    const original=node.surfaceLayout;
    if(!original?.cornerDesign || !edit)return original;
    return {...original,cornerDesign:{...original.cornerDesign,settings:{...original.cornerDesign.settings,[edit.key]:edit.setting}}};
  },[node.surfaceLayout,edit]);
  const owner=connectedZones.find(z=>z.id===layout?.surfaceZoneId);
  function pickCorner(e:ThreeEvent<MouseEvent>){
    if(!layout || !owner || e.delta>4)return;
    const p=e.object.worldToLocal(e.point.clone());
    const y=-p.x*Math.sin(layout.bearing)+p.y*Math.cos(layout.bearing);
    const x=p.x*Math.cos(layout.bearing)+p.y*Math.sin(layout.bearing)-(layout.shear??0)*y;
    const c=cornersFor(layout).find(c=>(x-c.x)*c.sx>=-.4 && (y-c.y)*c.sy>=-.4);
    if(c){e.stopPropagation();setEdit({key:c.key,setting:{radius:c.radius,vehicle:c.vehicle}});}
  }
  const geometry = useMemo(() => {
    if (sharedGround.blocked) return null;
    const result = layout?.sections ? buildSectionJunctionGeometry(layout) : buildAccessibleFourWayIntersectionGeometry(
      node.axisABearingRad,
      node.axisBBearingRad,
      node.surfaceLayout?.roadA ?? node.axisAHalfWidthM,
      node.surfaceLayout?.roadB ?? node.axisBHalfWidthM,
      node.approachSides,
      node.surfaceLayout ? { crossingSetbackM: 2.9, rampDepthM: 1.8 } : {},
    );
    if (!result) return null;
    const surface = node.surfaceLayout && !node.surfaceLayout.sections ? buildStreetJunctionSurface(node.surfaceLayout) : null;
    const geometry = { ...result, ...surface } as {
      crosswalks: THREE.BufferGeometry; curbRamps: THREE.BufferGeometry; tactilePads: THREE.BufferGeometry;
      pavement?: THREE.BufferGeometry; sidewalks?: THREE.BufferGeometry;
      cycleCrossings?: THREE.BufferGeometry; cycleMarkings?: THREE.BufferGeometry;
      promenadePaving?: THREE.BufferGeometry; curbs?: THREE.BufferGeometry;
    };
    if (sharedGround.offsetAt) {
      const items = Object.values(geometry).filter((item): item is THREE.BufferGeometry =>
        Boolean(item?.getAttribute('position')?.count));
      if (items.some((item) => !applySharedStreetGround(item, sharedGround.offsetAt!, 0, 0, sharedGround.grid))) {
        items.forEach((item) => item.dispose()); return null;
      }
      return geometry;
    }
    if (!terrainPlane) return geometry;
    for (const item of Object.values(geometry).filter((item): item is THREE.BufferGeometry =>
      Boolean(item?.getAttribute('position')?.count))) {
      applyTerrainPlaneToStreetGeometry(item, terrainPlane, terrain);
    }
    return geometry;
  }, [node, layout, terrain, terrainPlane, sharedGround.blocked, sharedGround.offsetAt, sharedGround.grid]);

  useEffect(() => {
    frozenRef.current = false;
    attemptsRef.current = 0;
    setSampledTerrain(null);
    setTerrainPlane(null);
  }, [
    node.id,
    node.latitude,
    node.longitude,
    node.axisABearingRad,
    node.axisBBearingRad,
    node.axisAHalfWidthM,
    node.axisBHalfWidthM,
    sharedGround.revision,
  ]);

  useFrame(() => {
    if (sharedGround.active || preparedTerrain !== null || frozenRef.current) return;
    frameCountRef.current += 1;
    if (frameCountRef.current % TERRAIN_SAMPLE_FRAME_INTERVAL !== 0) return;
    if (attemptsRef.current >= TERRAIN_SAMPLE_MAX_ATTEMPTS) {
      frozenRef.current = true;
      return;
    }
    attemptsRef.current += 1;
    const tilesGroup = tiles?.group;
    if (!tilesGroup || tilesGroup.children.length === 0) return;
    const axisA = { x: Math.cos(node.axisABearingRad), y: Math.sin(node.axisABearingRad) };
    const axisB = { x: Math.cos(node.axisBBearingRad), y: Math.sin(node.axisBBearingRad) };
    const reachA = node.axisBHalfWidthM + 4;
    const reachB = node.axisAHalfWidthM + 4;
    const localProbes = [
      { x: 0, y: 0 },
      { x: axisA.x * reachA, y: axisA.y * reachA },
      { x: -axisA.x * reachA, y: -axisA.y * reachA },
      { x: axisB.x * reachB, y: axisB.y * reachB },
      { x: -axisB.x * reachB, y: -axisB.y * reachB },
    ];
    const mPerLon = metersPerDegLon(node.latitude);
    const samples = localProbes.map((probe) => raycastTerrainHeightAtLatLng(
      node.longitude + probe.x / mPerLon,
      node.latitude + probe.y / METERS_PER_DEG_LAT,
      tilesGroup,
      raycasterRef.current,
    ));
    const sampled = getObjectFilteredTerrainHeight(samples, storedTerrain);
    const groundCandidate = resolvePublicRealmGroundAnchor(
      sampled,
      storedTerrain,
      fallbackTerrainHeight,
      4,
    );
    if (
      groundCandidate !== null
      && isPlausibleTerrainAnchor(groundCandidate, storedTerrain ?? fallbackTerrainHeight)
    ) {
      const contactSamples: TerrainContactSample[] = localProbes.flatMap((probe, index) => (
        isPlausibleTerrainAnchor(samples[index], groundCandidate)
          ? [{ ...probe, z: samples[index] as number }]
          : []
      ));
      setTerrainPlane(fitTerrainContactPlane(contactSamples, {
        fallbackElevationMeters: groundCandidate,
        outlierToleranceMeters: 1.5,
      }));
      setSampledTerrain(groundCandidate);
      frozenRef.current = true;
    }
  });

  useEffect(() => {
    if (!geometry) return undefined;
    return retainResourceForDeferredDisposal(geometry, (ownedGeometry) => {
      ownedGeometry.crosswalks.dispose();
      ownedGeometry.curbRamps.dispose();
      ownedGeometry.tactilePads.dispose();
      ownedGeometry.cycleCrossings?.dispose();
      ownedGeometry.cycleMarkings?.dispose();
      ownedGeometry.pavement?.dispose();
      ownedGeometry.sidewalks?.dispose();
      ownedGeometry.promenadePaving?.dispose();
      ownedGeometry.curbs?.dispose();
    });
  }, [geometry]);

  if (!geometry) return null;
  return (
    <EastNorthUpFrame
      lat={node.latitude * DEG_TO_RAD}
      lon={node.longitude * DEG_TO_RAD}
      height={terrain}
    >
      {geometry.pavement && <mesh geometry={geometry.pavement} renderOrder={RENDER_ORDER_FLATWORK} frustumCulled={false}>
        {surfaceMaterials?.pavement ? <primitive object={surfaceMaterials.pavement.material} attach="material" />
          : <meshStandardMaterial color={nativeColors.motor ?? appearance.palette.motor} roughness={0.97} metalness={0} side={THREE.DoubleSide} />}
      </mesh>}
      {edit && layout && owner && <StreetCornerEditor layout={layout} cornerKey={edit.key} nodeId={node.settingsId ?? node.id} legacyId={node.id} owner={owner}
        close={()=>setEdit(null)} change={setting=>setEdit({...edit,setting})} lift={(x,y)=>sharedGround.offsetAt?.(x,y)??((terrainPlane?.slopeX??0)*x+(terrainPlane?.slopeY??0)*y)}/>}
      {geometry.sidewalks && <mesh onClick={pickCorner} geometry={geometry.sidewalks} renderOrder={RENDER_ORDER_FLATWORK} frustumCulled={false}>
        {surfaceMaterials?.sidewalks ? <primitive object={surfaceMaterials.sidewalks.material} attach="material" />
          : <meshStandardMaterial color={nativeColors.sidewalk ?? appearance.palette.sidewalk} roughness={0.94} metalness={0} side={THREE.DoubleSide} />}
      </mesh>}
      {Boolean(geometry.cycleCrossings?.getAttribute('position').count) && <mesh geometry={geometry.cycleCrossings} renderOrder={RENDER_ORDER_FLATWORK+1}>
        <meshStandardMaterial vertexColors roughness={.94} side={THREE.DoubleSide}/>
      </mesh>}
      {geometry.promenadePaving && <mesh geometry={geometry.promenadePaving} renderOrder={RENDER_ORDER_FLATWORK} frustumCulled={false}>
        {surfaceMaterials?.promenade ? <primitive object={surfaceMaterials.promenade.material} attach="material" />
          : <meshStandardMaterial color="#aaa69e" roughness={0.94} metalness={0} side={THREE.DoubleSide} />}
      </mesh>}
      {geometry.curbs && <mesh onClick={pickCorner} geometry={geometry.curbs} renderOrder={RENDER_ORDER_RAISED} frustumCulled={false}>
        <meshStandardMaterial color={appearance.palette.curb} roughness={0.94} metalness={0} side={THREE.DoubleSide} />
      </mesh>}
      {[geometry.crosswalks, geometry.cycleMarkings].map((marking, index) => marking?.getAttribute('position').count ?
        <mesh key={index} geometry={marking} renderOrder={RENDER_ORDER_DASHES + 2} frustumCulled={false}>
        <meshStandardMaterial
          color={appearance.palette.marking}
          roughness={0.78}
          metalness={0}
          depthTest={PUBLIC_REALM_DECAL_DEPTH.depthTest}
          depthWrite={PUBLIC_REALM_DECAL_DEPTH.depthWrite}
          polygonOffset
          polygonOffsetFactor={-5}
          polygonOffsetUnits={-10}
          side={THREE.DoubleSide}
        />
      </mesh> : null)}
      <mesh geometry={geometry.curbRamps} renderOrder={RENDER_ORDER_RAISED + 1} frustumCulled={false}>
        <meshStandardMaterial color={appearance.palette.sidewalk} roughness={0.94} metalness={0} />
      </mesh>
      <mesh geometry={geometry.tactilePads} renderOrder={RENDER_ORDER_RAISED + 2} frustumCulled={false}>
        <meshStandardMaterial color={appearance.palette.tactile} roughness={0.82} metalness={0} />
      </mesh>
      {node.armCount === 4 && intersectionControl === 'traffic_signal' ? (
        <GlobeIntersectionSignalInstances
          node={node as FourWayStreetIntersection}
          metalColor={appearance.palette.fixtureMetal}
          renderOrder={RENDER_ORDER_FURNITURE}
          terrainPlane={sharedGround.active ? null : terrainPlane}
          terrainOffsetAt={sharedGround.offsetAt ?? undefined}
          frameElevation={terrain}
        />
      ) : null}
    </EastNorthUpFrame>
  );
}

/** Editor-only draft: same surfaces/modules, without publishing saved-scene readiness. */
export function GlobeStreetDraft({ zone, zones, terrainHeight, profile }: { zone: SiteZone; zones: SiteZone[]; terrainHeight: number; profile: StreetSectionProfile | null }) {
  const junctions=useMemo(()=>{
    const network=[...zones.filter(z=>z.id!==zone.id),zone];
    return detectConnectedStreetIntersections(network,true).filter(n=>n.zoneIds.includes(zone.id))
      .map(n=>({...n,surfaceLayout:resolveStreetJunctionLayout(n,network)}));
  },[zone,zones]);
  const native = nativeStreetPilotForZone(zone, true);
  if (nativeStreetRouteProblem(zone, getActiveSiteBoundary(zones))) return null;
  const anchor = zone.properties?.connect_to_public_road === true ? getActiveSiteBoundary(zones) ?? zone : zone;
  const height = resolvePreparedSiteTerrainForZone(anchor, zones, terrainHeight) ?? terrainHeight;
  return <StreetRenderBoundary zone={zone} preview><StreetGroundCoverage zone={zone}><StreetRibbonDetail zone={zone} sceneZones={zones} fallbackTerrainHeight={height}
    preparedTerrain={height} intersectionNodes={[]} renderFamilyFurniture={!native}
    renderFamilyTrees={!native} preview previewProfile={profile} />
    {junctions.map(n=>{
      const layout=n.surfaceLayout;
      if(!layout)return null;
      return <EastNorthUpFrame key={n.id} lat={n.latitude*DEG_TO_RAD} lon={n.longitude*DEG_TO_RAD} height={height}>
        {cornersFor(layout).map(c=>{
          const warning=sweptPreview(c,layout,c.vehicle).conflict?'Turning clearance':c.landingRoom<1.5?'Ramp landing space':'';
          const pts=c.arc.map(([u,y]):[number,number,number]=>{
            const x=u+(layout.shear??0)*y,cs=Math.cos(layout.bearing),sn=Math.sin(layout.bearing);
            return [cs*x-sn*y,sn*x+cs*y,.45];
          });
          return <group key={c.key}><Line points={pts} color={warning?'#d34d30':'#277b69'} lineWidth={2}/>
            {warning&&<Html position={pts[8]} style={{pointerEvents:'none',whiteSpace:'nowrap',background:'#fff4df',color:'#723518',fontSize:12}}>{warning}</Html>}
          </group>;
        })}
      </EastNorthUpFrame>;
    })}
    </StreetGroundCoverage></StreetRenderBoundary>;
}

export function GlobeStreetDetailLayer({
  zones,
  terrainHeight,
}: {
  zones: SiteZone[];
  terrainHeight: number;
}) {
  const boundary = getActiveSiteBoundary(zones);
  const preparedElevation = boundary?.properties?.terrain_strategy === 'landscape' ? null
    : resolvePreparedSiteTerrainForZone(boundary ?? undefined, zones, terrainHeight);
  const boundaryRing = boundary?.coordinates;
  const preparedSite = useMemo<PreparedStreetSite | undefined>(() =>
    boundaryRing && preparedElevation !== null
      ? { ring: boundaryRing as [number, number][], elevation: preparedElevation } : undefined,
  [boundaryRing, preparedElevation]);
  const roadZones = useMemo(
    () => zones.filter((z) =>
      resolveCommunity3DKind(z) === 'street'
      && z.coordinates.length >= 4
      && shouldRenderCommunityGround(z)),
    [zones],
  );
  const detailedRoadZones = useMemo(
    () => selectDetailedStreetZones(roadZones),
    [roadZones],
  );
  const intersectionNodes = useMemo(
    () => detectConnectedStreetIntersections(detailedRoadZones)
      .map((node) => ({ ...node, surfaceLayout: resolveStreetJunctionLayout(node, detailedRoadZones) }))
      .filter((node) => node.surfaceLayout !== null || (node.armCount === 4 && node.orthogonal
        && node.zoneIds.every(id => publicRealmTrialAsset(detailedRoadZones.find(zone => zone.id === id)!)?.kind === 'street'))),
    [detailedRoadZones],
  );
  const furnitureStreetIds = useMemo(
    () => selectFurnishedStreetIds(detailedRoadZones),
    [detailedRoadZones],
  );
  const treeStreetIds = useMemo(
    () => selectTreeStreetIds(detailedRoadZones),
    [detailedRoadZones],
  );
  return (
    <>
      {detailedRoadZones.map((zone) => (
        <group
          key={zone.id}
          name={`siteforge-direct3d-street-${zone.id}`}
          userData={direct3DInstanceUserData(direct3DZoneInstanceDescriptor(zone.id, 'street'))}
        >
          <StreetRenderBoundary zone={zone}>{isRoundaboutZone(zone) ? (
            <RoundaboutDetail key={`${zone.id}:${resolvePreparedSiteTerrainForZone(zone, zones, terrainHeight)}`} zone={zone} fallbackTerrainHeight={terrainHeight} preparedTerrain={resolvePreparedSiteTerrainForZone(zone, zones, terrainHeight)} />
          ) : (
            <StreetGroundCoverage zone={zone}><StreetRibbonDetail
              key={JSON.stringify([zone.id, zone.updated_at, zone.coordinates, resolvePreparedSiteTerrainForZone(zone, zones, terrainHeight), preparedSite])}
              zone={zone}
              sceneZones={roadZones}
              fallbackTerrainHeight={terrainHeight}
              preparedTerrain={resolvePreparedSiteTerrainForZone(zone, zones, terrainHeight)}
              preparedSite={zone.properties?.connect_to_public_road === true ? preparedSite : undefined}
              intersectionNodes={intersectionNodes}
              renderFamilyFurniture={!nativeStreetPilotForZone(zone) && furnitureStreetIds.has(zone.id)}
              renderFamilyTrees={!nativeStreetPilotForZone(zone) && treeStreetIds.has(zone.id)}
            /></StreetGroundCoverage>
          )}</StreetRenderBoundary>
        </group>
      ))}
      {intersectionNodes.map((node) => (
        <group
          key={node.id}
          name={`siteforge-direct3d-junction-${node.id}`}
          userData={direct3DInstanceUserData(
            direct3DStreetJunctionInstanceDescriptor(node.zoneIds, node.armCount === 3 ? {
              version: 1, arm_count: 3, longitude: node.longitude, latitude: node.latitude,
              source_fingerprint: `sj1|${node.zoneIds.map((id) => {
                const zone = zones.find((item) => item.id === id);
                const meta = zone ? getCommunity3DMeta(zone) : null;
                return `${id}:${meta?.source_hash?.toLowerCase() ?? ''}:${meta?.representation_hash?.toLowerCase() ?? ''}`;
              }).join('|')}`,
            } : undefined),
          )}
        >
          <AccessibleFourWayIntersectionDetail
            key={`${node.id}:${node.zoneIds.map((id) => resolvePreparedSiteTerrainForZone(zones.find((zone) => zone.id === id), zones, terrainHeight)).join(':')}`}
            node={node}
            zones={detailedRoadZones}
            fallbackTerrainHeight={terrainHeight}
            preparedTerrain={preparedSite && sharedSiteGroundContains(preparedSite.ring, node.longitude, node.latitude)
              ? preparedSite.elevation : node.zoneIds.every((id) => resolvePreparedSiteTerrainForZone(zones.find((zone) => zone.id === id), zones, terrainHeight) !== null)
              ? resolvePreparedSiteTerrainForZone(zones.find((zone) => zone.id === node.zoneIds[0]), zones, terrainHeight)
              : null}
          />
        </group>
      ))}
    </>
  );
}
