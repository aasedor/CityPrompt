import { rotateCoordsAroundCentroid } from './plotRotation';
import { modularBridgeProgramFor } from './modularBridgeProgram';
import {pickCommunityFeature, pickReferenceFeature, resolveReferenceSelection, type ReferenceSelection} from '@/features/referenceLayers/referenceInspection';
import {ReferenceFeatureDetails} from '@/features/referenceLayers/ReferenceFeatureDetails';
import type { StreetNamesState } from '@/features/referenceLayers/useStreetNames';
import { StudioParks } from '@/features/designCreator/StudioParks';
import { NativeParkLayer, assertNativeParksReady, waitForNativeParksReady } from '@/features/parks/NativeParkLayer';
import {GlobeProjectBenches} from '@/features/parks/GlobeProjectBenches';
import { DetailMapPreview, type DetailInteraction } from '@/features/parks/DetailMapPreview';
import { pickProjectDetail } from '@/features/parks/detailInstances';
import { GlobePavingSurfaces } from '@/features/parks/GlobePavingSurfaces';
import { GlobeParkParcelGuide } from '@/features/parks/GlobeParkParcelGuide';
import type { PavingSurface } from '@/features/parks/pavingSurfaces';
import type {ProjectBench, ProjectTree, ProjectProp} from '@/features/parks/projectBenches';
import { detailAsset } from '@/features/parks/detailCatalogue';
import { assertNativeStreetsReady, waitForNativeStreetsReady } from './nativeStreetReadiness';
import { hasNativePark } from '@/features/parks/nativeParkRegistry';
import { frameLandscapeContext } from '@/features/siteLandscape/landscapeContext';
import { assertSiteLandscapeReady } from '@/features/siteLandscape/landscapeCapture';
import { BuildingEntranceReviewPanel } from './BuildingEntranceReviewPanel';
import { updateEntranceReviews, type BuildingEntranceReview } from './buildingEntranceReview';
import { BuildingGroundProblems } from './BuildingGroundProblems';
import { pickBuildingEntrance, entrancePickOccluded, entrancePickZoneKey, type NativeEntranceHit } from '@/features/pickPlace/pickBuildingEntrance';
import { useContextPresentation } from '@/features/context/useContextPresentation';
import { ContextControls } from '@/features/context/ContextControls';
import { SurveyGroundSurface } from '@/features/context/SurveyGroundSurface';
import { GaussianContextLayer } from '@/features/context/GaussianContextLayer';
import { AlternateContextLayer, GoogleContextVisibility } from '@/features/context/ContextLayers';
import { contextPilotCaptureProblem } from '@/features/context/contextProvider';
import { MapCleanupControls } from './MapCleanupControls';
import { MapCleanupPreview } from './MapCleanupPreview';
import { readMapCleanupBoxes, type MapCleanupBox } from './mapCleanup';
import { assetForZone } from '@/features/pickPlace/catalogue';
import { isFixedNativeScene } from '@/features/pickPlace/fixedNativeScene';
import {groundSurfaceFor} from '@/features/groundSurfaces/groundSurfaces';
import { projectedFrameFraction, projectFrameRoofHeight } from './projectFrameHeight';
import { findUnobstructedProjectFrame } from './projectFrameObstruction';
import { PLAN_VIEW_FOV_DEGREES, WORKING_VIEW_FOV_DEGREES, distanceForFieldOfView, setWorkingCameraProjection, syncPlanCameraClipping, syncPlanCameraFog } from './planViewCamera';
import { initialContextCameraIsPaused, watchInitialProjectContext } from './initialProjectContextWatch';
import { buildingEditLabel } from '@/features/pickPlace/catalogueFit';
import { hasFixedBuildingFootprint } from '@/features/pickPlace/buildingFootprintProgram';
import { useWorkingViewQuality } from './useWorkingViewQuality';
import { WorkingViewPerformance, WorkingViewStatsSampler, type WorkingViewStats } from './WorkingViewPerformance';
import { GpuAdviceNotice, GpuAdviceSampler, GPU_ADVICE_DISMISSED_KEY, gpuAdviceNeeded, readGpuAdviceDismissed, type GpuCheck } from './gpuAdvice';
/**
 * GlobeSitePlannerMap.tsx â€” Google Earth-style 3D globe with SiteForge tools.
 *
 * Full-screen globe with drawing handled at the DOM level (not inside R3F).
 * GlobeControls always enabled â€” drawing uses click vs drag detection.
 */

import { useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Footprints, MapPin } from 'lucide-react';
import { PinnedView, currentBearing, pinnedCamera } from './PinnedView';
import * as THREE from 'three';
import { GlobePlacementPreview } from '@/features/pickPlace/GlobePlacementPreview';
import { GlobeStreetDrawingPreview } from '@/features/pickPlace/GlobeStreetDrawingPreview';
import { StreetPreviewGroundProvider } from '@/features/pickPlace/StreetPreviewGround';
import { GlobeBuildingPlotLandscape } from './GlobeBuildingPlotLandscape';
import { BuildingLandscapeSurfaceProvider } from './BuildingFoundationSurface';
import { nativeStreetPreparationProblem } from './nativeStreetPilot';
import { appendStreetDrawingValue, finishDoubleClickValues, streetDrawingGeometry } from '@/features/pickPlace/streetDrawingGeometry';
import { fitBridgeDrawingSpan } from '@/features/pickPlace/bridgeDrawingSpan';
import { usePublicRoadContext } from '@/features/pickPlace/usePublicRoadContext';
import { supportsPublicRoadSuggestions } from '@/features/pickPlace/publicRoadSuggestions';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  TilesRenderer,
  TilesPlugin,
  GlobeControls,
  TilesAttributionOverlay,
  EastNorthUpFrame,
  TilesRendererContext,
} from '3d-tiles-renderer/r3f';
import {
  GoogleCloudAuthPlugin,
  TileCompressionPlugin,
  UpdateOnChangePlugin,
  UnloadTilesPlugin,
  TilesFadePlugin,
} from '3d-tiles-renderer/plugins';
import { GlobeTileDecoder } from './GlobeTileDecoder';
import { Ellipsoid, WGS84_ELLIPSOID, type TilesRenderer as CoreTilesRenderer } from '3d-tiles-renderer';
import { Html } from '@react-three/drei';
import { GlobeModelEnvironment } from './GlobeModelEnvironment';
import type { Building, SiteZone, SiteZoneType, SiteZoneProperties } from '@/types';
import { ZONE_TYPE_CONFIG } from '@/types';
import { getActiveSiteBoundary } from '@/utils/siteBoundary';
import { useViewerStore } from '@/store';
import { GlobeZoningLabels, GlobeMapLabels } from '@/features/referenceLayers/GlobeZoningLabels';
import { pickZoningArea, type ZoningInspectionControls } from '@/features/zoningCatalogue/zoningInspection';
import type { StudyOutline } from '@/features/referenceLayers/useStudyMapDrawing';
import { GlobePolicyMap, type GlobePolicyMapProps, type PolicyMapHandle } from '@/features/policyPlans/GlobePolicyMap';
import { policyInspectionAllowed, pickEditableZoneBeforePolicy } from '@/features/policyPlans/policyPicking';
import { GlobeCityPolicyMaps, type GlobeCityPolicyProps, type CityPolicyMapHandle } from '@/features/policyPlans/GlobeCityPolicyMaps';
import type { ZoningLabelsState } from '@/features/referenceLayers/useZoningLabels';
import { GlobeReferenceLayer } from '@/features/referenceLayers/GlobeReferenceLayer';
import { EMPTY_TRANSPORT, type ExistingTransport } from '@/features/referenceLayers/existingTransport';
import type { ReferenceLayer } from '@/features/referenceLayers/api';
import { useRoadNetwork } from '@/hooks/useRoadNetwork';
import { roadDisplayZones } from '@/utils/proceduralRoadNetwork';
import { GlobeZoneLayer } from './GlobeZoneLayer';
import { GlobeReviewBuilding } from './GlobeReviewBuilding';
import { nativeBuildingRoutes } from '@/features/pickPlace/nativeBuildingRouting';
import { NativeBuildingRecoveryNotice } from '@/features/pickPlace/NativeBuildingRecoveryNotice';
import { updateBuildingGroundingIssues } from './buildingGroundContact';
import { assertStreetGroundReady, streetGroundCaptureStatus } from './streetGroundCapture';
import { siteTileMasks } from './siteTileMasks';
import { GroundReviewPanel } from './GroundReviewPanel';
import { preparedEntranceGround } from './preparedEntranceGround';
import { PlacementControls } from '@/features/pickPlace/PlacementControls';
import { SharedSiteGroundProvider, INACTIVE_SHARED_SITE_GROUND, type SharedSiteGroundState } from './SharedSiteGroundProvider';
import { assertSharedGroundUnchanged, captureSharedGround, groundReadinessMessage } from './sharedGroundCapture';
import { GlobeBuildingModelsLayer } from './GlobeBuildingModelsLayer';
import { GlobeLegoAssemblyLayer, type LegoGroundingIssue } from './GlobeLegoAssemblyLayer';
import { snapStreetEnds } from '@/features/pickPlace/streetSnapping';
import {
  excludeLegoStackBuildings,
  hasLegoRecipe,
  hasPlannedMassing,
  renderableLegoBuildingIds,
} from './legoGlobePlacement';
import { GlobeStreetDetailLayer } from './GlobeStreetDetailLayer';
import { useStreetDetailZones } from './useStreetDetailZones';
import { GlobeParkKitLayer } from './GlobeParkKitLayer';
import { GlobePublicRealmTrialLayer } from './GlobePublicRealmTrialLayer';
import { GlobeGroundBackdrop } from './GlobeGroundBackdrop';
import { publicRealmTrialAsset, assertPublicRealmTrialsReady } from './publicRealmTrial';
import { applyManualParkAccessSnapshot, resolveManualParkAccess } from './parkAccessConnections';
import { resolvePedestrianConnections } from '@/features/pickPlace/pedestrianConnections';
import { BuildingEntranceApproaches } from './BuildingEntranceApproaches';
import { authoredBuildingCaptureProblem, buildingGroundAlerts, isBuildingAccessAdvisory } from './buildingCaptureReadiness';
import { GlobePedestrianConnections } from './GlobePedestrianConnections';
import { GlobeTerraces } from './GlobeTerraces';
import { buildTerraceScene } from './terraceScene';
import { readParkTerrain, type ParkTerrainProfile } from './parkTerrain';
import { ParkAssemblyGroundProvider } from './ParkAssemblyGround';
import { AutomaticParkGround, type SaveParkGround, type ParkAlignment } from './AutomaticParkGround';
import { GlobeResidualLandscapeLayer } from './GlobeResidualLandscapeLayer';
import { GlobeStreetRenderProfile } from './GlobeStreetRenderProfile';
import { globeShadowStudy, renderWithDesignShadows } from './globeShadowStudy';
import { collectShadowTriangles, shadowStudyArea, shadowStudyDiagram, type ShadowStudySite } from './shadowStudyGeometry';
import { createShadowHeatmap } from './shadowHeatmap';
import { createShadowGroundField } from './shadowGroundReceiver';
import type { PolicyGroundHeight } from '@/features/policyPlans/policyTerrain';
import calgaryGround from '@/features/policyPlans/calgaryPolicyTerrain.json';
import type { CalculateShadowHours, CaptureDesignShadows, ShadowHoursView, ShadowStudyFrame } from '@/features/presentationStudy/shadowStudySettings';
import type { StudyTime } from '@/features/presentationStudy/solarPosition';
import { getResidualLandscapeRecipe } from './residualLandscape';
import { GlobeEditMode } from './GlobeEditMode';
import { useCreateGlobeDragRef, GlobeDragProvider } from './useGlobeDragRef';
import { GlobePegman } from './GlobePegman';
import { authoredCameraGround } from './authoredCameraGround';
import { authoredWalkPathsForZone, resolveAuthoredWalkMove, type AuthoredWalkMatch } from './authoredWalkProfiles';
import { authoredWalkSurface, sampleAuthoredWalkStep, type WalkSurfaceHit } from './authoredWalkSurface';
import { CIVIC_WALK_STEP_METERS, civicSlideTrip, civicWalkGround, civicWalkSlide } from '@/features/pickPlace/civicGround';
import { prepareCivicSlidePath } from '@/features/pickPlace/civicSlides';
import { detailWalkGround } from '@/features/parks/detailWalking';
import { preparedWalkSurface } from './preparedWalkSurface';
import { elevatedRailLiftDestination } from './elevatedRailWalking';
import { nativeParkLiftDestination, nativeParkWalkEntrance, nativeParkWalkStartForZone } from '@/features/parks/nativeParkWalking';
import { buildingWalkEntrance, setBuildingWalkingDoorsOpen } from '@/features/legoAssembly/buildingWalking';
import { updateWalkBuildingInspection, endBuildingInspection } from '@/features/legoAssembly/buildingInspection';
import { lookWalkPose, walkEntryHeading, type WalkPose } from './walkNavigation';
import { useWalkKeyboard } from './useWalkKeyboard';
import { STREET_RENDER_EYE_HEIGHT_METERS } from './streetRenderProfile';
import { SceneSettledMonitor } from './useSceneSettled';
import { isPlausibleTerrainAnchor } from './globeTerrainUtils';
import {
  holdTileQueueUpdates,
  type SceneTileRenderer,
  waitForCaptureTileReadiness,
  waitForVisibleTileCoverage,
} from './tileLoadReadiness';
import {
  estimateProjectFrameHeight,
  PROJECT_FRAME_MAX_HEIGHT_M,
  PROJECT_FRAME_MIN_HEIGHT_M,
  PROJECT_FRAME_TARGET_FRACTION,
} from './projectFrameHeight';
import {
  getFrameableProjectCoordinates,
  runProjectFrameRetry,
  shouldUsePassiveGlobeHeightCorrection,
} from './projectFrameRetry';
import { TileStencilPatcher } from './TileStencilPatcher';
import { withUnmaskedSpatialTiles } from './TileSpatialMaskPlugin';
import { GlobeTileMaskLayer } from './GlobeTileMaskLayer';
import {
  getPreparedSiteBoundaryIds,
  resolvePreparedSiteTerrainHeight,
  resolvePreparedSiteTerrainForZone,
} from './sitePreparationSurface';
import {
  getCurrentCommunity3DBuildingIds,
  isCommunity3DCompiled,
  resolveCommunity3DKind,
} from '@/features/community3d/community3d';
import { useCleanPresentationAfterCommunity3DCompile } from '@/features/community3d/community3dPresentation';
import { getCameraElevationBadge, pitchFromNadirToCameraElevation } from '../cameraAngles';
import {
  getObjectFilteredTerrainHeight,
  getRepresentativeTerrainHeight,
  shouldFilterObjectTerrainHeight,
} from './globeTerrainUtils';
import {
  getToolDisplayLabel,
  isLinearTool,
  minPointsForTool,
  smoothPolyline,
  bufferLineToPolygon,
  computeCentroid,
  haversineDistance,
  geodesicArea,
  polygonAreaM2,
  polylineLength,
  formatDistance,
  resolveZoneLabel,
  METERS_PER_DEG_LAT,
  metersPerDegLon,
} from '../mapEngine/geoUtils';
import {
  buildTerrainRelativeDrawingVertices,
  isWithinPolygonCloseRadius,
  normalizePolygonDrawing,
} from './drawingGeometry';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { polygon as turfPolygon, point as turfPoint } from '@turf/helpers';
import {
  captureDirect3DScene,
  captureEditorFrame,
  Direct3DCaptureError,
  DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA,
  direct3DInstanceUserData,
  direct3DProposalUserData,
  direct3DZoneInstanceDescriptor,
  type Direct3DCaptureBundle,
  type Direct3DCaptureOptions,
  type EditorFrame,
} from './direct3dCapture';
import {
  videoMotionProgress,
  assertBicycleRouteLength,
  automaticStreetRouteRange,
  automaticStreetRouteCandidates,
  BICYCLE_CAMERA_HEIGHT_METERS,
  normalizedVideoPointToNdc,
  resampleVideoRoute,
  stableNearFieldTerrainHeight,
  videoRouteSurfaceHeight,
  videoGeometryPassProfile,
  type VideoRouteCaptureRequest,
  type VideoRouteCaptureResult,
} from '../videoRouteControls';
import { beginPeopleCapture, renderPeopleCaptureFrame } from '@/features/people/peopleCapture';
import {
  captureDeterministicVideo,
  getCenterCropRect,
} from '../deterministicVideoCapture';
import {
  applyVideoFrameProjection,
  buildVideoWarmupFrames,
  validateVideoRenderProfile,
  videoRenderQualityProfile,
} from '../videoRenderQuality';
import {
  applyStreetCameraProjection,
  applyStreetRoutePose,
  geographicStreetUp,
  getGlobeFogArgs,
  restoreStreetCameraProjection,
} from './streetRenderProfile';
import { inspectStreetRenderReadiness } from './streetRenderReadiness';
import { applyPeopleFollowPose } from './peopleFollowCamera';
import { getArchitecturalLightingProfile } from './rlasmPresentation';

import { elevationApi } from '@/services/api';

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// Default fallback elevation (Calgary) â€” used until dynamic fetch completes
const DEFAULT_TERRAIN_ELEVATION = 1045;
const DEFAULT_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND = 120;
const MIN_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND = DEFAULT_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND;
const MAX_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND = 1800;
const MAX_VIEWPORT_CAMERA_HEIGHT_ABOVE_GROUND = 40000;
const INITIAL_CAMERA_REVEAL_FALLBACK_MS = 2500;

function applyCaptureTextureAnisotropy(
  scene: THREE.Scene,
  anisotropy: number,
): () => void {
  const previous = new Map<THREE.Texture, number>();
  scene.traverse((object) => {
    const materialValue = (object as THREE.Mesh).material;
    const materials = Array.isArray(materialValue) ? materialValue : materialValue ? [materialValue] : [];
    materials.forEach((material) => {
      Object.values(material).forEach((value) => {
        if (!(value instanceof THREE.Texture) || previous.has(value)) return;
        previous.set(value, value.anisotropy);
        if (value.anisotropy < anisotropy) {
          value.anisotropy = anisotropy;
          value.needsUpdate = true;
        }
      });
    });
  });
  return () => {
    previous.forEach((value, texture) => {
      texture.anisotropy = value;
      texture.needsUpdate = true;
    });
  };
}

function isBuildingZoneType(zoneType: SiteZoneType | string | null | undefined): boolean {
  return zoneType === 'building' || zoneType === 'residential' || zoneType === 'development_area';
}

export const DEFAULT_INITIAL_CAMERA_PITCH_DEGREES = 60;
export const MAX_GLOBE_CAMERA_PITCH_DEGREES = 100;
const ZONE_FIT_INITIAL_CAMERA_MULTIPLIER = 1.15;
const VIEWPORT_FIT_INITIAL_CAMERA_MULTIPLIER = 2;
const DRAWING_FILL_LIFT_METERS = 0.3;
const DRAWING_OUTLINE_LIFT_METERS = 0.6;
const GLOBE_SCENE_HTML_Z_INDEX_RANGE: [number, number] = [1, 0];
const DRAWING_VERTEX_LIFT_METERS = 1;
const DRAWING_VERTEX_RADIUS_METERS = 2.25;
const OBJECT_FILTER_SAMPLE_RADIUS_METERS = 8;
const MEASURE_LINE_LIFT_METERS = 2;
const MEASURE_POINT_RADIUS_METERS = 1.8;
const GLOBE_NAV_MIN_HEIGHT_ABOVE_GROUND = 20;
const GLOBE_NAV_HORIZONTAL_SPEED_FACTOR = 0.02;
const GLOBE_NAV_VERTICAL_SPEED_FACTOR = 0.02;
const GLOBE_NAV_MIN_STEP_METERS = 2;
const GLOBE_NAV_MAX_STEP_METERS = 120;
export const SELECTED_ZONE_KEYBOARD_NUDGE_DELTA = 0.00005; // ~5m in latitude degrees
const WHEEL_DELTA_MODE_PIXEL = 0;
const TRACKPAD_WHEEL_DELTA_THRESHOLD_PX = 50;
const TRACKPAD_ZOOM_MULTIPLIER = 4;
const GLOBE_CONTROLS_WHEEL_ZOOM_SCALE = 0.25;
const MOBILE_DRAWING_MEDIA_QUERY = '(max-width: 639px)';

interface TrackpadZoomControls {
  enabled?: boolean;
  needsUpdate?: boolean;
  zoomDelta?: number;
  pointerTracker?: {
    setHoverEvent?: (event: WheelEvent) => void;
    updatePointer?: (event: WheelEvent) => void;
  };
}

function isLikelyTrackpadWheel(event: WheelEvent): boolean {
  const absY = Math.abs(event.deltaY);
  return event.deltaMode === WHEEL_DELTA_MODE_PIXEL
    && absY > 0
    && absY < TRACKPAD_WHEEL_DELTA_THRESHOLD_PX;
}

function applyTrackpadZoom(event: WheelEvent, controls: TrackpadZoomControls | null): boolean {
  const zoomDelta = controls?.zoomDelta;
  if (!controls?.enabled || typeof zoomDelta !== 'number' || !isLikelyTrackpadWheel(event)) return false;

  controls.pointerTracker?.setHoverEvent?.(event);
  controls.pointerTracker?.updatePointer?.(event);
  controls.zoomDelta = zoomDelta - GLOBE_CONTROLS_WHEEL_ZOOM_SCALE * event.deltaY * TRACKPAD_ZOOM_MULTIPLIER;
  controls.needsUpdate = true;
  return true;
}

function isMobileDrawingViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_DRAWING_MEDIA_QUERY).matches;
}

function formatDrawingArea(squareMeters: number): string {
  return `${Math.round(squareMeters).toLocaleString()} m²`;
}

/** Create a terrain-adjusted ellipsoid for accurate raycasting at a given elevation */
function createTerrainEllipsoid(elevation: number): Ellipsoid {
  return new Ellipsoid(
    6378137.0 + elevation,
    6378137.0 + elevation,
    6356752.3142 + elevation,
  );
}

export function buildZoneCreateProperties(
  tool: SiteZoneType,
  properties: SiteZoneProperties | null | undefined,
  terrainElevation: number,
): SiteZoneProperties {
  return {
    ...(groundSurfaceFor({properties:properties??{}}) ? {} : ZONE_TYPE_CONFIG[tool].defaultProperties),
    ...(properties ?? {}),
    terrain_elevation_m: terrainElevation,
  };
}

export function shouldMirrorCtrlPointerAsShift(
  event: Pick<PointerEvent, 'button' | 'ctrlKey' | 'shiftKey'>,
): boolean {
  return event.button === 0 && event.ctrlKey && !event.shiftKey;
}

export function getGlobeNavigationMovement(keysDown: ReadonlySet<string>) {
  let forward = 0;
  let strafe = 0;

  if (keysDown.has('w') || keysDown.has('arrowup')) forward += 1;
  if (keysDown.has('s') || keysDown.has('arrowdown')) forward -= 1;
  if (keysDown.has('d') || keysDown.has('arrowright')) strafe += 1;
  if (keysDown.has('a') || keysDown.has('arrowleft')) strafe -= 1;

  return { forward, strafe, vertical: 0 };
}

function hasFiniteQuaternion(camera: THREE.Camera | null | undefined): camera is THREE.Camera & { quaternion: THREE.Quaternion } {
  const quaternion = camera?.quaternion as Partial<THREE.Quaternion> | undefined;
  return !!quaternion && [quaternion.x, quaternion.y, quaternion.z, quaternion.w].every(Number.isFinite);
}

function hasFiniteVector3(vector: Partial<THREE.Vector3> | null | undefined): vector is THREE.Vector3 {
  return !!vector && [vector.x, vector.y, vector.z].every(Number.isFinite);
}

function pointToCartographic(
  point: THREE.Vector3,
  fallbackEllipsoid: Ellipsoid,
): { lon: number; lat: number } {
  const ellipsoidWithCartographic = WGS84_ELLIPSOID as Ellipsoid & {
    getPositionToCartographic?: (point: THREE.Vector3, target: unknown) => { lon: number; lat: number };
  };
  const cartographicSource = typeof ellipsoidWithCartographic.getPositionToCartographic === 'function'
    ? ellipsoidWithCartographic
    : fallbackEllipsoid;
  return cartographicSource.getPositionToCartographic(point, {} as never);
}

function normalizeBearing(bearing: number): number {
  return ((bearing + 180) % 360 + 360) % 360 - 180;
}

function projectOntoTangentPlane(
  vector: THREE.Vector3,
  normal: THREE.Vector3,
  fallback: THREE.Vector3,
) {
  const tangent = vector.clone().addScaledVector(normal, -vector.dot(normal));
  if (tangent.lengthSq() < 1e-10) {
    return fallback.clone();
  }
  return tangent.normalize();
}

function decomposeOnBasis(
  vector: THREE.Vector3,
  east: THREE.Vector3,
  north: THREE.Vector3,
  up: THREE.Vector3,
) {
  return {
    east: vector.dot(east),
    north: vector.dot(north),
    up: vector.dot(up),
  };
}

function composeFromBasis(
  basis: { east: number; north: number; up: number },
  east: THREE.Vector3,
  north: THREE.Vector3,
  up: THREE.Vector3,
) {
  return new THREE.Vector3()
    .addScaledVector(east, basis.east)
    .addScaledVector(north, basis.north)
    .addScaledVector(up, basis.up);
}

export function translateGlobeCamera(
  camera: THREE.Camera,
  controls: { pivotPoint?: THREE.Vector3; update?: () => void } | null | undefined,
  terrainEllipsoid: Ellipsoid,
  movement: {
    forward: number;
    strafe: number;
    vertical: number;
  },
) {
  const pivotPoint = controls?.pivotPoint?.clone();
  if (!pivotPoint) {
    return false;
  }

  const pivotCartographic = pointToCartographic(pivotPoint, terrainEllipsoid);
  if (!Number.isFinite(pivotCartographic.lat) || !Number.isFinite(pivotCartographic.lon)) {
    return false;
  }

  const latRad = pivotCartographic.lat;
  const lngRad = pivotCartographic.lon;
  const latDeg = latRad * RAD_TO_DEG;
  const lngDeg = lngRad * RAD_TO_DEG;

  const up = new THREE.Vector3();
  const east = new THREE.Vector3();
  const north = new THREE.Vector3();
  terrainEllipsoid.getCartographicToNormal(latRad, lngRad, up);
  terrainEllipsoid.getEastNorthUpAxes(latRad, lngRad, east, north, new THREE.Vector3());

  const cameraOffset = camera.position.clone().sub(pivotPoint);
  const offsetBasis = decomposeOnBasis(cameraOffset, east, north, up);
  const currentHeight = Math.max(offsetBasis.up, GLOBE_NAV_MIN_HEIGHT_ABOVE_GROUND);

  const cameraForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  const tangentForward = projectOntoTangentPlane(cameraForward, up, north);
  const tangentRight = tangentForward.clone().cross(up).normalize();
  const forwardBasis = decomposeOnBasis(cameraForward, east, north, up);

  const horizontalMagnitude = Math.hypot(movement.forward, movement.strafe);
  const horizontalStep = THREE.MathUtils.clamp(
    currentHeight * GLOBE_NAV_HORIZONTAL_SPEED_FACTOR,
    GLOBE_NAV_MIN_STEP_METERS,
    GLOBE_NAV_MAX_STEP_METERS,
  );
  const verticalStep = THREE.MathUtils.clamp(
    currentHeight * GLOBE_NAV_VERTICAL_SPEED_FACTOR,
    GLOBE_NAV_MIN_STEP_METERS,
    GLOBE_NAV_MAX_STEP_METERS,
  );

  let eastMeters = 0;
  let northMeters = 0;
  if (horizontalMagnitude > 0) {
    const movementScale = 1 / Math.max(1, horizontalMagnitude);
    const horizontalDelta = new THREE.Vector3()
      .addScaledVector(tangentForward, movement.forward * movementScale * horizontalStep)
      .addScaledVector(tangentRight, movement.strafe * movementScale * horizontalStep);
    eastMeters = horizontalDelta.dot(east);
    northMeters = horizontalDelta.dot(north);
  }

  const metersPerLon = Math.max(metersPerDegLon(latDeg), 1e-6);
  const nextLatDeg = latDeg + northMeters / METERS_PER_DEG_LAT;
  const nextLngDeg = lngDeg + eastMeters / metersPerLon;
  const nextLatRad = nextLatDeg * DEG_TO_RAD;
  const nextLngRad = nextLngDeg * DEG_TO_RAD;

  const nextPivotPoint = new THREE.Vector3();
  terrainEllipsoid.getCartographicToPosition(nextLatRad, nextLngRad, 0, nextPivotPoint);

  const nextUp = new THREE.Vector3();
  const nextEast = new THREE.Vector3();
  const nextNorth = new THREE.Vector3();
  terrainEllipsoid.getCartographicToNormal(nextLatRad, nextLngRad, nextUp);
  terrainEllipsoid.getEastNorthUpAxes(nextLatRad, nextLngRad, nextEast, nextNorth, new THREE.Vector3());

  const nextCameraOffset = composeFromBasis(
    {
      east: offsetBasis.east,
      north: offsetBasis.north,
      up: Math.max(
        GLOBE_NAV_MIN_HEIGHT_ABOVE_GROUND,
        offsetBasis.up + movement.vertical * verticalStep,
      ),
    },
    nextEast,
    nextNorth,
    nextUp,
  );

  const nextForward = composeFromBasis(forwardBasis, nextEast, nextNorth, nextUp).normalize();
  if (nextForward.lengthSq() < 1e-10) {
    return false;
  }

  camera.position.copy(nextPivotPoint).add(nextCameraOffset);
  camera.up.copy(nextUp);
  camera.lookAt(camera.position.clone().add(nextForward));
  camera.updateMatrixWorld();

  controls?.pivotPoint?.copy(nextPivotPoint);
  controls?.update?.();

  return true;
}

export function getSelectedZoneKeyboardNudgeDelta(
  latDeg: number,
  lngDeg: number,
  camera: THREE.Camera | null | undefined,
  movement: { forward: number; strafe: number },
) {
  const horizontalMagnitude = Math.hypot(movement.forward, movement.strafe);
  if (horizontalMagnitude === 0) {
    return [0, 0] as const;
  }

  const latRad = latDeg * DEG_TO_RAD;
  const lngRad = lngDeg * DEG_TO_RAD;
  const up = new THREE.Vector3();
  const east = new THREE.Vector3();
  const north = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToNormal(latRad, lngRad, up);
  WGS84_ELLIPSOID.getEastNorthUpAxes(latRad, lngRad, east, north, new THREE.Vector3());

  const tangentForward = hasFiniteQuaternion(camera)
    ? projectOntoTangentPlane(
      new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize(),
      up,
      north,
    )
    : north.clone();
  const tangentRight = tangentForward.clone().cross(up).normalize();
  const stepMeters = SELECTED_ZONE_KEYBOARD_NUDGE_DELTA * METERS_PER_DEG_LAT;
  const movementScale = 1 / Math.max(1, horizontalMagnitude);
  const horizontalDelta = new THREE.Vector3()
    .addScaledVector(tangentForward, movement.forward * movementScale * stepMeters)
    .addScaledVector(tangentRight, movement.strafe * movementScale * stepMeters);

  const eastMeters = horizontalDelta.dot(east);
  const northMeters = horizontalDelta.dot(north);

  return [
    eastMeters / Math.max(metersPerDegLon(latDeg), 1e-6),
    northMeters / METERS_PER_DEG_LAT,
  ] as const;
}

export function syncGlobeControlsFallbackPlane(
  controls:
    | {
        fallbackPlane?: THREE.Plane;
        pivotPoint?: THREE.Vector3;
        getPivotPoint?: (target: THREE.Vector3) => THREE.Vector3 | null | undefined;
        useFallbackPlane?: boolean;
      }
    | null
    | undefined,
  camera: THREE.Camera | null | undefined,
) {
  if (!controls?.fallbackPlane || !camera) {
    return false;
  }

  const planePoint = new THREE.Vector3();
  let hasPlanePoint = false;

  if (hasFiniteVector3(controls.pivotPoint)) {
    planePoint.copy(controls.pivotPoint);
    hasPlanePoint = true;
  } else if (typeof controls.getPivotPoint === 'function') {
    controls.getPivotPoint(planePoint);
    hasPlanePoint = hasFiniteVector3(planePoint);
  }

  if (!hasPlanePoint) {
    return false;
  }

  const planeNormal = hasFiniteQuaternion(camera)
    ? new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize()
    : hasFiniteVector3(camera.position)
      ? planePoint.clone().sub(camera.position).normalize()
      : new THREE.Vector3(0, 0, -1);

  if (!hasFiniteVector3(planeNormal) || planeNormal.lengthSq() < 1e-10) {
    return false;
  }

  controls.fallbackPlane.setFromNormalAndCoplanarPoint(planeNormal, planePoint);
  if ('useFallbackPlane' in controls) {
    controls.useFallbackPlane = true;
  }
  return true;
}

interface GlobeCameraPose {
  cameraPos: THREE.Vector3;
  surfacePos: THREE.Vector3;
  normal: THREE.Vector3;
  cameraUp?: THREE.Vector3;
  planView?: boolean;
}

function applyCameraPoseToCamera(
  camera: THREE.Camera,
  pose: GlobeCameraPose,
  controls?: { pivotPoint?: THREE.Vector3; update?: () => void } | null,
) {
  setWorkingCameraProjection(camera, pose.planView === true, pose.cameraPos.distanceTo(pose.surfacePos));
  camera.position.copy(pose.cameraPos);
  camera.up.copy(pose.cameraUp ?? pose.normal);
  camera.lookAt(pose.surfacePos);
  camera.updateMatrixWorld();

  if (controls?.pivotPoint) {
    controls.pivotPoint.copy(pose.surfacePos);
  }
  controls?.update?.();
}

export function computeCameraPose(
  lat: number,
  lng: number,
  heightAboveGroundMeters: number,
  terrainHeightMeters: number = 0,
  pitchDegrees: number = DEFAULT_INITIAL_CAMERA_PITCH_DEGREES,
): GlobeCameraPose {
  const surfacePos = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToPosition(
    lat * DEG_TO_RAD,
    lng * DEG_TO_RAD,
    terrainHeightMeters,
    surfacePos,
  );

  const normal = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToNormal(lat * DEG_TO_RAD, lng * DEG_TO_RAD, normal);

  const east = new THREE.Vector3();
  const north = new THREE.Vector3();
  WGS84_ELLIPSOID.getEastNorthUpAxes(
    lat * DEG_TO_RAD,
    lng * DEG_TO_RAD,
    east,
    north,
    new THREE.Vector3(),
  );

  const cameraPos = surfacePos.clone().add(normal.clone().multiplyScalar(heightAboveGroundMeters));
  const eastSkew = 0.25;
  const cameraUp = pitchDegrees === 0 ? north.clone() : normal;
  const horizontalOffset = heightAboveGroundMeters * Math.tan(pitchDegrees * DEG_TO_RAD);
  const northOffset = horizontalOffset / Math.hypot(1, eastSkew);
  cameraPos.add(north.multiplyScalar(-northOffset));
  cameraPos.add(east.multiplyScalar(northOffset * eastSkew));

  // cameraUp defaults to the surface normal when no handoff up-vector is
  // supplied; returning it here keeps the type uniform across all return
  // paths so callers can read pose.cameraUp without TypeScript flagging
  // it as missing on this branch.
  return { cameraPos, surfacePos, normal, cameraUp };
}

function computeBearingFromCamera(
  focusLat: number,
  focusLng: number,
  cameraPosition: THREE.Vector3 | null | undefined,
  terrainHeightMeters: number,
): number | null {
  if (
    !cameraPosition
    || !Number.isFinite(cameraPosition.x)
    || !Number.isFinite(cameraPosition.y)
    || !Number.isFinite(cameraPosition.z)
  ) {
    return null;
  }

  const surfacePos = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToPosition(
    focusLat * DEG_TO_RAD,
    focusLng * DEG_TO_RAD,
    terrainHeightMeters,
    surfacePos,
  );

  const normal = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToNormal(focusLat * DEG_TO_RAD, focusLng * DEG_TO_RAD, normal);

  const east = new THREE.Vector3();
  const north = new THREE.Vector3();
  WGS84_ELLIPSOID.getEastNorthUpAxes(
    focusLat * DEG_TO_RAD,
    focusLng * DEG_TO_RAD,
    east,
    north,
    new THREE.Vector3(),
  );

  const focusToCamera = cameraPosition.clone().sub(surfacePos);
  const horizontalOffset = focusToCamera.sub(
    normal.clone().multiplyScalar(focusToCamera.dot(normal)),
  );
  const eastComponent = horizontalOffset.dot(east);
  const northComponent = horizontalOffset.dot(north);

  if (!Number.isFinite(eastComponent) || !Number.isFinite(northComponent)) {
    return null;
  }

  if (Math.hypot(eastComponent, northComponent) < 1e-3) {
    return null;
  }

  return normalizeBearing(Math.atan2(-eastComponent, -northComponent) * RAD_TO_DEG);
}

function computePitchFromCamera(camera: THREE.Camera | null | undefined): number | null {
  const quaternion = camera?.quaternion as Partial<THREE.Quaternion> | undefined;
  const position = camera?.position as Partial<THREE.Vector3> | undefined;
  if (
    !camera
    || !quaternion
    || !position
    || !Number.isFinite(quaternion.x)
    || !Number.isFinite(quaternion.y)
    || !Number.isFinite(quaternion.z)
    || !Number.isFinite(quaternion.w)
    || !Number.isFinite(position.x)
    || !Number.isFinite(position.y)
    || !Number.isFinite(position.z)
  ) {
    return null;
  }

  const lookDirection = new THREE.Vector3(0, 0, -1)
    .applyQuaternion(camera.quaternion)
    .normalize();
  const surfaceNormal = new THREE.Vector3(position.x, position.y, position.z).normalize();

  return Math.acos(THREE.MathUtils.clamp(-lookDirection.dot(surfaceNormal), -1, 1)) * RAD_TO_DEG;
}

function sanitizeCoords(coords: number[][]): number[][] {
  const cleaned: number[][] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || c.length < 2) continue;
    const lng = Number(c[0]);
    const lat = Number(c[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) continue;
    if (
      cleaned.length === 0
      || Math.abs(lng - cleaned[cleaned.length - 1][0]) > 1e-7
      || Math.abs(lat - cleaned[cleaned.length - 1][1]) > 1e-7
    ) {
      cleaned.push([lng, lat]);
    }
  }
  return cleaned;
}

function getProjectFocusPoints(siteZones: SiteZone[]): [number, number][] {
  const validZones = siteZones
    .map((zone) => ({
      zoneType: zone.zone_type,
      coordinates: sanitizeCoords(zone.coordinates ?? []),
    }))
    .filter((zone) => zone.coordinates.length >= 3);
  const boundaryZones = validZones.filter((zone) => zone.zoneType === 'site_boundary');
  const focusZones = boundaryZones.length > 0 ? boundaryZones : validZones;

  return focusZones.flatMap((zone) => zone.coordinates as [number, number][]);
}

function getLngLatBounds(points: [number, number][]) {
  if (points.length < 2) return null;

  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;

  for (const [lng, lat] of points) {
    west = Math.min(west, lng);
    south = Math.min(south, lat);
    east = Math.max(east, lng);
    north = Math.max(north, lat);
  }

  if (![west, south, east, north].every(Number.isFinite)) {
    return null;
  }

  return { west, south, east, north };
}

function buildInitialViewFromViewport(
  latitude: number,
  longitude: number,
  bounds?: {
    west: number;
    south: number;
    east: number;
    north: number;
  },
) {
  if (!bounds) {
    return {
      lat: latitude,
      lng: longitude,
      altitude: DEFAULT_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND,
    };
  }

  const corners: [number, number][] = [
    [bounds.west, bounds.south],
    [bounds.west, bounds.north],
    [bounds.east, bounds.south],
    [bounds.east, bounds.north],
  ];

  let maxDistMeters = 0;
  for (const corner of corners) {
    const distMeters = haversineDistance([longitude, latitude], corner);
    if (Number.isFinite(distMeters)) {
      maxDistMeters = Math.max(maxDistMeters, distMeters);
    }
  }

  return {
    lat: latitude,
    lng: longitude,
    altitude: Math.min(
      MAX_VIEWPORT_CAMERA_HEIGHT_ABOVE_GROUND,
      Math.max(
        MIN_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND,
        maxDistMeters * VIEWPORT_FIT_INITIAL_CAMERA_MULTIPLIER,
      ),
    ),
  };
}

interface GlobePreferredView {
  latitude: number;
  longitude: number;
  bounds?: {
    west: number;
    south: number;
    east: number;
    north: number;
  };
  cameraPosition?: {
    latitude: number;
    longitude: number;
    altitude: number;
    pitch?: number;
    bearing?: number;
  };
  cameraOrientation?: {
    forward: {
      x: number;
      y: number;
      z: number;
    };
    up?: {
      x: number;
      y: number;
      z: number;
    };
  };
}

function isFiniteOrientationVector(value: unknown): value is { x: number; y: number; z: number } {
  return typeof value === 'object'
    && value !== null
    && 'x' in value
    && 'y' in value
    && 'z' in value
    && Number.isFinite(value.x)
    && Number.isFinite(value.y)
    && Number.isFinite(value.z);
}

function mapboxMercatorVectorToWorldDirection(
  latitude: number,
  longitude: number,
  vector: { x: number; y: number; z: number },
) {
  const east = new THREE.Vector3();
  const north = new THREE.Vector3();
  const up = new THREE.Vector3();
  WGS84_ELLIPSOID.getEastNorthUpAxes(
    latitude * DEG_TO_RAD,
    longitude * DEG_TO_RAD,
    east,
    north,
    up,
  );

  const worldDirection = east.multiplyScalar(vector.x)
    .add(north.multiplyScalar(-vector.y))
    .add(up.multiplyScalar(vector.z));

  if (worldDirection.lengthSq() < 1e-12) {
    return null;
  }

  return worldDirection.normalize();
}

function buildCameraPoseFromPreferredView(
  preferredView: GlobePreferredView,
  terrainHeightMeters: number,
): GlobeCameraPose | null {
  const cameraPosition = preferredView.cameraPosition;
  if (!cameraPosition) {
    return null;
  }

  const rawValues = [
    preferredView.latitude,
    preferredView.longitude,
    cameraPosition.latitude,
    cameraPosition.longitude,
    cameraPosition.altitude,
  ];
  if (rawValues.some((value) => !Number.isFinite(value))) {
    return null;
  }

  const surfacePos = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToPosition(
    preferredView.latitude * DEG_TO_RAD,
    preferredView.longitude * DEG_TO_RAD,
    terrainHeightMeters,
    surfacePos,
  );

  const normal = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToNormal(
    preferredView.latitude * DEG_TO_RAD,
    preferredView.longitude * DEG_TO_RAD,
    normal,
  );

  const cameraAltitude = Math.max(cameraPosition.altitude, terrainHeightMeters + 10);
  const rawCameraPos = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToPosition(
    cameraPosition.latitude * DEG_TO_RAD,
    cameraPosition.longitude * DEG_TO_RAD,
    cameraAltitude,
    rawCameraPos,
  );

  const cameraNormal = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToNormal(
    cameraPosition.latitude * DEG_TO_RAD,
    cameraPosition.longitude * DEG_TO_RAD,
    cameraNormal,
  );

  const handedOffForward = preferredView.cameraOrientation?.forward;
  if (isFiniteOrientationVector(handedOffForward)) {
    const worldForward = mapboxMercatorVectorToWorldDirection(
      cameraPosition.latitude,
      cameraPosition.longitude,
      handedOffForward,
    );

    if (worldForward) {
      const terrainEllipsoid = createTerrainEllipsoid(terrainHeightMeters);
      const intersection = new THREE.Vector3();
      const hit = terrainEllipsoid.intersectRay(
        new THREE.Ray(rawCameraPos.clone(), worldForward.clone()),
        intersection,
      );
      const fallbackDistance = Math.max(
        rawCameraPos.distanceTo(surfacePos),
        cameraAltitude * 4,
        1000,
      );
      const targetPos = hit
        ? intersection.clone()
        : rawCameraPos.clone().add(worldForward.multiplyScalar(fallbackDistance));
      const handedOffUp = isFiniteOrientationVector(preferredView.cameraOrientation?.up)
        ? mapboxMercatorVectorToWorldDirection(
            cameraPosition.latitude,
            cameraPosition.longitude,
            preferredView.cameraOrientation.up,
          )
        : null;

      return {
        cameraPos: rawCameraPos,
        surfacePos: targetPos,
        normal,
        cameraUp: handedOffUp ?? cameraNormal,
      };
    }
  }

  return { cameraPos: rawCameraPos, surfacePos, normal, cameraUp: cameraNormal };
}

/** Expose R3F camera to parent via ref */
function CameraExposer({ cameraRef }: { cameraRef: React.MutableRefObject<THREE.Camera | null> }) {
  const { camera, scene } = useThree();
  useEffect(() => {
    cameraRef.current = camera;
    // Dev-only handle for e2e/console scene access (see __globeDebug).
    if (import.meta.env.DEV) {
      const dbg = ((window as unknown as Record<string, unknown>).__globeDebug ??= {});
      Object.assign(dbg as object, { camera, scene });
    }
  }, [camera, scene, cameraRef]);
  return null;
}

function TilesExposer({
  tilesRef,
}: {
  tilesRef: React.MutableRefObject<SceneTileRenderer | null>;
}) {
  const tiles = useContext(TilesRendererContext);
  useEffect(() => {
    tilesRef.current = tiles as SceneTileRenderer | null;
    if (import.meta.env.DEV) {
      const debug = ((window as unknown as Record<string, unknown>).__globeDebug ??= {}) as Record<string, unknown>;
      debug.tiles = tiles;
      return () => { if (debug.tiles === tiles) delete debug.tiles; };
    }
  }, [tiles, tilesRef]);
  return null;
}

/** Monitor internal pitch from nadir (0=top-down, 90=horizon). */
function PitchMonitor({ onPitchChange }: { onPitchChange: (pitch: number) => void }) {
  const { camera } = useThree();
  const lastPitchRef = useRef(-1);

  useEffect(() => {
    const interval = setInterval(() => {
      const pitch = computePitchFromCamera(camera);
      if (pitch == null || !Number.isFinite(pitch)) {
        return;
      }

      const roundedPitch = Math.round(pitch);
      if (roundedPitch !== lastPitchRef.current) {
        lastPitchRef.current = roundedPitch;
        onPitchChange(roundedPitch);
      }
    }, 200); // Update 5x per second
    return () => clearInterval(interval);
  }, [camera, onPitchChange]);

  return null;
}

function FallbackPlaneSync({
  controlsRef,
}: {
  controlsRef: React.MutableRefObject<{
    fallbackPlane?: THREE.Plane;
    pivotPoint?: THREE.Vector3;
    getPivotPoint?: (target: THREE.Vector3) => THREE.Vector3 | null | undefined;
    useFallbackPlane?: boolean;
  } | null>;
}) {
  const { camera, scene } = useThree();

  useEffect(() => {
    let rafId = 0;

    const updateFallbackPlane = () => {
      syncGlobeControlsFallbackPlane(controlsRef.current, camera);
      if (controlsRef.current?.pivotPoint) syncPlanCameraClipping(camera, camera.position.distanceTo(controlsRef.current.pivotPoint));
      syncPlanCameraFog(camera, scene.fog);
      rafId = window.requestAnimationFrame(updateFallbackPlane);
    };

    updateFallbackPlane();
    return () => window.cancelAnimationFrame(rafId);
  }, [camera, controlsRef, scene]);

  return null;
}

/** Render drawing preview dots inside R3F */
function DrawingPreviewFill({
  points,
  pointHeights,
  terrainHeight,
}: {
  points: number[][];
  pointHeights: number[];
  terrainHeight: number;
}) {
  const geo = useMemo(() => {
    if (points.length < 3) return null;
    const centroid = computeCentroid(points);
    const mPerDegLon = metersPerDegLon(centroid[1]);
    // ENU: X=East, Y=North, Z=Up
    const localPts = points.map(c => new THREE.Vector2(
      (c[0] - centroid[0]) * mPerDegLon,
      (c[1] - centroid[1]) * METERS_PER_DEG_LAT,
    ));
    const indices = THREE.ShapeUtils.triangulateShape(localPts, []);
    const verts = buildTerrainRelativeDrawingVertices(
      points,
      pointHeights,
      terrainHeight,
      DRAWING_FILL_LIFT_METERS,
    );
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const idx: number[] = [];
    for (const tri of indices) idx.push(tri[0], tri[1], tri[2]);
    g.setIndex(idx);
    return { geo: g, centroid };
  }, [pointHeights, points, terrainHeight]);

  if (!geo) return null;
  return (
    <EastNorthUpFrame lat={geo.centroid[1] * DEG_TO_RAD} lon={geo.centroid[0] * DEG_TO_RAD} height={terrainHeight}>
      <mesh geometry={geo.geo} renderOrder={98} frustumCulled={false}>
        <meshBasicMaterial color="#f59e0b" transparent opacity={0.25} side={THREE.DoubleSide} depthTest={false} depthWrite={false} />
      </mesh>
    </EastNorthUpFrame>
  );
}

function raycastTerrainHeightAtLngLat(
  lng: number,
  lat: number,
  tilesGroup: THREE.Object3D,
  raycaster: THREE.Raycaster,
): number | null {
  const origin = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToPosition(lat * DEG_TO_RAD, lng * DEG_TO_RAD, 50000, origin);
  const normal = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToNormal(lat * DEG_TO_RAD, lng * DEG_TO_RAD, normal);
  raycaster.set(origin, normal.negate());
  raycaster.far = 100000;

  const hit = raycaster.intersectObjects(tilesGroup.children, true)[0]?.point;
  return hit ? WGS84_ELLIPSOID.getPositionElevation(hit) : null;
}

function raycastObjectFilteredTerrainHeightAtLngLat(
  lng: number,
  lat: number,
  tilesGroup: THREE.Object3D,
  raycaster: THREE.Raycaster,
  fallback: number | null | undefined,
): number | null {
  const mPerDegLon = Math.max(1, Math.abs(metersPerDegLon(lat)));
  const diagonal = OBJECT_FILTER_SAMPLE_RADIUS_METERS * 0.7;
  const offsets: Array<[number, number]> = [
    [0, 0],
    [OBJECT_FILTER_SAMPLE_RADIUS_METERS, 0],
    [-OBJECT_FILTER_SAMPLE_RADIUS_METERS, 0],
    [0, OBJECT_FILTER_SAMPLE_RADIUS_METERS],
    [0, -OBJECT_FILTER_SAMPLE_RADIUS_METERS],
    [diagonal, diagonal],
    [diagonal, -diagonal],
    [-diagonal, diagonal],
    [-diagonal, -diagonal],
  ];
  const samples = offsets.map(([eastMeters, northMeters]) => (
    raycastTerrainHeightAtLngLat(
      lng + eastMeters / mPerDegLon,
      lat + northMeters / METERS_PER_DEG_LAT,
      tilesGroup,
      raycaster,
    )
  ));

  return getObjectFilteredTerrainHeight(samples, samples[0] ?? fallback);
}

function DrawingDots({
  points,
  pointHeights,
  terrainHeight,
  linear,
  filterObjectHeights,
}: {
  points: number[][];
  pointHeights: number[];
  terrainHeight: number;
  linear: boolean;
  filterObjectHeights: boolean;
}) {
  const tiles = useContext(TilesRendererContext);
  const sampledPointHeights = useMemo(() => {
    const tilesGroup = tiles?.group;
    if (!tilesGroup?.children?.length) {
      return points.map((_, index) => pointHeights[index] ?? terrainHeight);
    }

    const raycaster = new THREE.Raycaster();
    if (filterObjectHeights) {
      return points.map((point, index) => (
        raycastObjectFilteredTerrainHeightAtLngLat(
          point[0],
          point[1],
          tilesGroup,
          raycaster,
          pointHeights[index] ?? terrainHeight,
        )
        ?? pointHeights[index]
        ?? terrainHeight
      ));
    }

    return points.map((point, index) => (
      pointHeights[index]
      ?? raycastTerrainHeightAtLngLat(point[0], point[1], tilesGroup, raycaster)
      ?? terrainHeight
    ));
  }, [filterObjectHeights, pointHeights, points, terrainHeight, tiles]);
  const previewHeight = useMemo(() => {
    const finiteHeights = sampledPointHeights.filter(Number.isFinite);
    if (finiteHeights.length === 0) {
      return terrainHeight;
    }
    return finiteHeights.reduce((sum, height) => sum + height, 0) / finiteHeights.length;
  }, [sampledPointHeights, terrainHeight]);
  const liveArea = useMemo(() => (
    !linear && points.length >= 3 ? polygonAreaM2(points) : 0
  ), [linear, points]);

  if (points.length === 0) return null;
  return (
    <>
      {/* Preview fill polygon */}
      {!linear && (
        <DrawingPreviewFill
          points={points}
          pointHeights={sampledPointHeights}
          terrainHeight={previewHeight}
        />
      )}

      {/* Live polygon area */}
      {liveArea > 0 && (() => {
        const centroid = computeCentroid(points);
        return (
          <EastNorthUpFrame lat={centroid[1] * DEG_TO_RAD} lon={centroid[0] * DEG_TO_RAD} height={previewHeight}>
            <group position={[0, 0, DRAWING_VERTEX_LIFT_METERS + 6]}>
              <Html center zIndexRange={GLOBE_SCENE_HTML_Z_INDEX_RANGE} style={{ pointerEvents: 'none' }}>
                <div className="pointer-events-none whitespace-nowrap rounded-full border border-white/70 bg-blue-600/95 px-3 py-1 text-xs font-semibold text-white shadow-lg backdrop-blur-sm">
                  {formatDrawingArea(liveArea)}
                </div>
              </Html>
            </group>
          </EastNorthUpFrame>
        );
      })()}

      {/* Vertex dots */}
      {points.map((pt, i) => {
        const pointHeight = sampledPointHeights[i] ?? terrainHeight;
        return (
          <EastNorthUpFrame key={`dot-${i}-${pt[0]}-${pt[1]}`} lat={pt[1] * DEG_TO_RAD} lon={pt[0] * DEG_TO_RAD} height={pointHeight}>
            <mesh position={[0, 0, DRAWING_VERTEX_LIFT_METERS * 0.45]} renderOrder={998} frustumCulled={false}>
              <cylinderGeometry args={[0.22, 0.22, DRAWING_VERTEX_LIFT_METERS * 0.9, 10]} />
              <meshBasicMaterial color="#fbbf24" transparent opacity={0.45} depthTest={false} depthWrite={false} />
            </mesh>
            <group position={[0, 0, DRAWING_VERTEX_LIFT_METERS]}>
              <mesh renderOrder={999} frustumCulled={false}>
                <sphereGeometry args={[i === points.length - 1 ? DRAWING_VERTEX_RADIUS_METERS + 0.45 : DRAWING_VERTEX_RADIUS_METERS, 16, 16]} />
                <meshBasicMaterial color={i === points.length - 1 ? '#f59e0b' : '#fbbf24'} depthTest={false} depthWrite={false} />
              </mesh>
              <Html center zIndexRange={GLOBE_SCENE_HTML_Z_INDEX_RANGE} style={{ pointerEvents: 'none' }}>
                <div
                  className={`pointer-events-none flex items-center justify-center rounded-full border-2 font-semibold text-white shadow-lg ${
                    i === points.length - 1
                      ? 'h-6 w-6 border-white bg-amber-500 text-[10px]'
                      : 'h-5 w-5 border-white/90 bg-amber-400 text-[9px]'
                  }`}
                >
                  {i + 1}
                </div>
              </Html>
            </group>
          </EastNorthUpFrame>
        );
      })}

      {/* Outline connecting dots */}
      {points.length >= 2 && (() => {
        const centroid = computeCentroid(points);
        const outVerts = buildTerrainRelativeDrawingVertices(
          points,
          sampledPointHeights,
          previewHeight,
          DRAWING_OUTLINE_LIFT_METERS,
          !linear,
        );
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(outVerts, 3));
        return (
          <EastNorthUpFrame lat={centroid[1] * DEG_TO_RAD} lon={centroid[0] * DEG_TO_RAD} height={previewHeight}>
            {/* @ts-expect-error R3F line type conflict */}
            <line geometry={lineGeo} renderOrder={999} frustumCulled={false}>
              <lineBasicMaterial color="#f59e0b" linewidth={2} depthTest={false} depthWrite={false} />
            </line>
          </EastNorthUpFrame>
        );
      })()}
    </>
  );
}

function MeasurementOverlay({
  points,
  pointHeights,
  terrainHeight,
}: {
  points: number[][];
  pointHeights: number[];
  terrainHeight: number;
}) {
  const totalDistance = useMemo(() => polylineLength(points), [points]);
  const lineHeight = useMemo(() => {
    const finiteHeights = pointHeights.filter(Number.isFinite);
    if (finiteHeights.length === 0) return terrainHeight;
    return finiteHeights.reduce((sum, height) => sum + height, 0) / finiteHeights.length;
  }, [pointHeights, terrainHeight]);
  const segments = useMemo(() => {
    const result: Array<{ key: string; midpoint: [number, number]; height: number; distance: number }> = [];
    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1];
      const end = points[index];
      const startHeight = pointHeights[index - 1] ?? terrainHeight;
      const endHeight = pointHeights[index] ?? terrainHeight;
      result.push({
        key: `${index}-${start[0]}-${start[1]}-${end[0]}-${end[1]}`,
        midpoint: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2],
        height: (startHeight + endHeight) / 2,
        distance: haversineDistance([start[0], start[1]], [end[0], end[1]]),
      });
    }
    return result;
  }, [pointHeights, points, terrainHeight]);

  if (points.length === 0) return null;

  const lastPoint = points[points.length - 1];
  const lastPointHeight = pointHeights[points.length - 1] ?? terrainHeight;

  return (
    <>
      {points.length >= 2 && (() => {
        const centroid = computeCentroid(points);
        const mPerDegLon = metersPerDegLon(centroid[1]);
        const verts: number[] = [];
        for (const c of points) {
          verts.push(
            (c[0] - centroid[0]) * mPerDegLon,
            (c[1] - centroid[1]) * METERS_PER_DEG_LAT,
            MEASURE_LINE_LIFT_METERS,
          );
        }
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        return (
          <EastNorthUpFrame lat={centroid[1] * DEG_TO_RAD} lon={centroid[0] * DEG_TO_RAD} height={lineHeight}>
            {/* @ts-expect-error R3F line type conflict */}
            <line geometry={lineGeo} renderOrder={1002} frustumCulled={false}>
              <lineBasicMaterial color="#38bdf8" linewidth={3} depthTest={false} depthWrite={false} />
            </line>
          </EastNorthUpFrame>
        );
      })()}

      {points.map((point, index) => (
        <EastNorthUpFrame
          key={`measure-point-${index}-${point[0]}-${point[1]}`}
          lat={point[1] * DEG_TO_RAD}
          lon={point[0] * DEG_TO_RAD}
          height={pointHeights[index] ?? terrainHeight}
        >
          <mesh position={[0, 0, MEASURE_LINE_LIFT_METERS]} renderOrder={1003} frustumCulled={false}>
            <sphereGeometry args={[MEASURE_POINT_RADIUS_METERS, 16, 16]} />
            <meshBasicMaterial color="#38bdf8" depthTest={false} depthWrite={false} />
          </mesh>
          <group position={[0, 0, MEASURE_LINE_LIFT_METERS + 0.4]}>
            <Html center zIndexRange={GLOBE_SCENE_HTML_Z_INDEX_RANGE} style={{ pointerEvents: 'none' }}>
              <div className="pointer-events-none flex h-5 min-w-5 items-center justify-center rounded-full border border-white/80 bg-sky-500 px-1.5 text-[10px] font-bold text-white shadow-lg">
                {index + 1}
              </div>
            </Html>
          </group>
        </EastNorthUpFrame>
      ))}

      {segments.map((segment) => (
        <EastNorthUpFrame
          key={`measure-segment-${segment.key}`}
          lat={segment.midpoint[1] * DEG_TO_RAD}
          lon={segment.midpoint[0] * DEG_TO_RAD}
          height={segment.height}
        >
          <group position={[0, 0, MEASURE_LINE_LIFT_METERS + 2.5]}>
            <Html center zIndexRange={GLOBE_SCENE_HTML_Z_INDEX_RANGE} style={{ pointerEvents: 'none' }}>
              <div className="pointer-events-none whitespace-nowrap rounded-full border border-sky-200/80 bg-gray-950/85 px-2 py-0.5 text-[11px] font-semibold text-sky-100 shadow-lg backdrop-blur-sm">
                {formatDistance(segment.distance)}
              </div>
            </Html>
          </group>
        </EastNorthUpFrame>
      ))}

      {points.length >= 2 && (
        <EastNorthUpFrame lat={lastPoint[1] * DEG_TO_RAD} lon={lastPoint[0] * DEG_TO_RAD} height={lastPointHeight}>
          <group position={[0, 0, MEASURE_LINE_LIFT_METERS + 7]}>
            <Html center zIndexRange={GLOBE_SCENE_HTML_Z_INDEX_RANGE} style={{ pointerEvents: 'none' }}>
              <div className="pointer-events-none whitespace-nowrap rounded-full border border-white/80 bg-sky-600 px-3 py-1 text-xs font-bold text-white shadow-lg">
                Total {formatDistance(totalDistance)}
              </div>
            </Html>
          </group>
        </EastNorthUpFrame>
      )}
    </>
  );
}

interface LiveMediaView {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  canvas: HTMLCanvasElement;
  checkEditor: () => void;
}

interface SceneTilesFadePlugin {
  fadeDuration: number;
}

interface SceneUnloadTilesPlugin {
  delay: number;
}

function RefreshShadowCasters({ refresh }: { refresh: () => void }) {
  useFrame(refresh);
  return null;
}

type DesignShadowSceneInputs = {
  shadowStudy?: StudyTime | null;
  shadowHoursView?: ShadowHoursView | null;
  allSiteZones: SiteZone[];
  studyHeight: number;
  preparedStudyGround: boolean;
  focusLongitude: number;
  focusLatitude: number;
  sceneReady: boolean;
  sceneRef: React.RefObject<THREE.Scene | null>;
  rendererRef: React.RefObject<THREE.WebGLRenderer | null>;
  cameraRef: React.RefObject<THREE.Camera | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  tilesRendererRef: React.RefObject<SceneTileRenderer | null>;
  sharedGroundRef: React.MutableRefObject<Parameters<typeof captureSharedGround>[0]>;
  pitchAngleRef: React.MutableRefObject<number>;
  hasLocalDraftsRef: React.RefObject<boolean>;
  captureRevision: () => string;
  waitForMediaGround: (scene: THREE.Scene, signal?: AbortSignal) => Promise<ReturnType<typeof captureSharedGround>>;
  withLiveMedia: (capture: (view: LiveMediaView) => Promise<ShadowStudyFrame[]>, signal: AbortSignal) => Promise<ShadowStudyFrame[]>;
};

function useEnabledDesignShadowScene(getInputs: () => DesignShadowSceneInputs) {
  const {
    shadowStudy, shadowHoursView, allSiteZones, studyHeight, preparedStudyGround, focusLongitude, focusLatitude, sceneReady,
    sceneRef, rendererRef, cameraRef, canvasRef, tilesRendererRef, sharedGroundRef, pitchAngleRef,
    hasLocalDraftsRef, captureRevision, waitForMediaGround, withLiveMedia,
  } = getInputs();
  const studyTime = useRef(shadowStudy);
  studyTime.current = shadowStudy;
  const shadowRig = useRef<ReturnType<typeof globeShadowStudy> | null>(null);
  const shadowHeatmap = useRef<ReturnType<typeof createShadowHeatmap> | null>(null);
  const hoursView = useRef(shadowHoursView);
  hoursView.current = shadowHoursView;
  const studyActive = import.meta.env.VITE_SHADOW_STUDY === '1' && Boolean(shadowStudy);
  const studyBoundary = import.meta.env.VITE_SHADOW_STUDY === '1' ? getActiveSiteBoundary(allSiteZones) : null;
  const boundaryCoordinates = useMemo(() => studyBoundary?.coordinates.map(([lng, lat]) => [lng, lat] as const), [studyBoundary]);
  const [bareEarth, setBareEarth] = useState<PolicyGroundHeight | null>();
  useEffect(() => {
    if (!sceneReady) return;
    let active = true;
    import('@/features/policyPlans/policyTerrain')
      .then(({ loadPolicyGround }) => loadPolicyGround())
      .then(heightAt => { if (active) setBareEarth(() => heightAt); })
      .catch(() => { if (active) setBareEarth(null); });
    return () => { active = false; };
  }, [sceneReady]);
  const studySite = useMemo<ShadowStudySite | null>(() => {
    if (import.meta.env.VITE_SHADOW_STUDY !== '1') return null;
    const coordinates = studyBoundary?.coordinates ?? [];
    const [longitude, latitude] = coordinates.length ? computeCentroid(coordinates) : [focusLongitude, focusLatitude];
    let radius = 300;
    const studyZones = allSiteZones.filter(zone => zone.id === studyBoundary?.id || zone.zone_type === 'green_space');
    for (const zone of studyZones) {
      for (const [lng, lat] of zone.coordinates) {
        radius = Math.max(radius, haversineDistance([longitude, latitude], [lng, lat]) * 1.5 + 200);
      }
    }
    // Use the authored plan's placement datum as the frame origin.
    return { longitude, latitude, height: studyHeight, radius };
  }, [allSiteZones, studyHeight, studyBoundary, focusLongitude, focusLatitude]);
  const studySiteRef = useRef(studySite);
  studySiteRef.current = studySite;
  const groundField = useMemo(() => studySite && bareEarth
    ? createShadowGroundField(studySite, bareEarth, preparedStudyGround ? boundaryCoordinates : undefined) ?? undefined : undefined,
  [studySite, bareEarth, preparedStudyGround, boundaryCoordinates]);
  const groundRef = useRef(groundField);
  groundRef.current = groundField;
  const groundReady = bareEarth !== undefined;
  const groundLabel = groundField ? (preparedStudyGround
    ? 'Terrain · Prepared site grade, with NRCan bare earth around it (~60 m source grid)'
    : 'Terrain · NRCan bare earth (~60 m source grid)')
    : groundReady ? 'Terrain · Flat design datum' : 'Terrain · Loading independent ground elevations…';
  useEffect(() => {
    if (import.meta.env.VITE_SHADOW_STUDY !== '1') return;
    const renderer = rendererRef.current, scene = sceneRef.current;
    if (!studyActive || !sceneReady || !scene || !renderer || !studySite || !studyTime.current) return;
    const rig = globeShadowStudy(scene, renderer, studySite, groundField);
    shadowRig.current = rig;
    rig.setTime(studyTime.current);
    return () => { shadowRig.current = null; rig.dispose(); };
  }, [rendererRef, sceneRef, sceneReady, studyActive, studySite, groundField]);
  useEffect(() => {
    if (import.meta.env.VITE_SHADOW_STUDY === '1' && shadowStudy) shadowRig.current?.setTime(shadowStudy);
  }, [shadowStudy]);

  const hoursGrid = shadowHoursView?.grid;
  const hoursThreshold = shadowHoursView?.threshold ?? 0;
  const hoursCell = shadowHoursView?.cell;
  useEffect(() => {
    if (import.meta.env.VITE_SHADOW_STUDY !== '1') return;
    const scene = sceneRef.current, canvas = canvasRef.current;
    if (!sceneReady || !scene || !canvas || !studySite || !hoursGrid) return;
    const map = createShadowHeatmap(studySite, hoursGrid, hoursThreshold, groundField);
    map.select(hoursView.current?.cell ?? null);
    shadowHeatmap.current = map;
    scene.add(map.surface);
    let press: { x: number; y: number; id: number } | null = null;
    const pointerDown = (event: PointerEvent) => {
      if (event.button === 0 && event.isPrimary) press = { x: event.clientX, y: event.clientY, id: event.pointerId };
    };
    const resetPress = () => { press = null; };
    const pointerUp = (event: PointerEvent) => {
      const start = press;
      resetPress();
      const camera = cameraRef.current;
      if (!start || start.id !== event.pointerId || !camera
        || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        (event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2,
      );
      hoursView.current?.onInspect(map.inspect(camera, ndc));
    };
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', resetPress);
    return () => {
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', resetPress);
      shadowHeatmap.current = null;
      map.dispose();
    };
  }, [cameraRef, canvasRef, hoursGrid, hoursThreshold, sceneRef, sceneReady, studySite, groundField]);
  useEffect(() => {
    if (import.meta.env.VITE_SHADOW_STUDY === '1') shadowHeatmap.current?.select(hoursCell ?? null);
  }, [hoursCell]);

  const calculateShadowHours = useCallback<CalculateShadowHours>(async (request, signal, progress) => {
    if (import.meta.env.VITE_SHADOW_STUDY !== '1') throw new Error('Shadows are unavailable.');
    const scene = sceneRef.current, site = studySiteRef.current;
    if (!scene || !site) throw new Error('Wait for the 3D view to load.');
    if (hasLocalDraftsRef.current) throw new Error('Save or discard local drawings before calculating shade.');
    await waitForMediaGround(scene, signal);
    const revision = captureRevision();
    const field = groundRef.current;
    const triangles = await collectShadowTriangles(scene, site, signal);
    signal.throwIfAborted();
    if (studySiteRef.current !== site || groundRef.current !== field || captureRevision() !== revision) {
      throw new Error('Design changed – recalculate');
    }
    const { startShadowHours } = await import('@/features/presentationStudy/shadowHoursClient');
    return startShadowHours({
      triangles, area: shadowStudyArea(site, request.area.coordinates), date: request.date, start: request.start, end: request.end,
      latitude: site.latitude, longitude: site.longitude,
      ground: field, groundSource: field
        ? 'nrcan:' + calgaryGround.sha256 + (preparedStudyGround ? ':prepared-site' : '') : 'design-datum',
    }, signal, progress);
  }, [captureRevision, hasLocalDraftsRef, preparedStudyGround, sceneRef, waitForMediaGround]);

  const captureShadowStudy = useCallback<CaptureDesignShadows>((times, signal, options) => {
    if (import.meta.env.VITE_SHADOW_STUDY !== '1') return Promise.reject(new Error('Shadows are unavailable.'));
    const sourceCamera = cameraRef.current?.clone();
    const viewport = canvasRef.current;
    const width = viewport?.width, height = viewport?.height;
    return withLiveMedia(async ({ scene, renderer, camera, canvas, checkEditor }) => {
      if (!await waitForCaptureTileReadiness(tilesRendererRef.current, { signal, timeoutMs: 25_000 })) {
        throw new Error('Wait for the surrounding 3D map to load, then try again.');
      }
      const ground = await waitForMediaGround(scene, signal);
      const revision = captureRevision();
      const liveRig = shadowRig.current, heatmap = shadowHeatmap.current, site = studySiteRef.current;
      const field = groundRef.current;
      if (!site || (!liveRig && !heatmap && !hoursView.current && !times)) throw new Error('Open the shadow analysis before downloading.');
      if (!times && !heatmap) throw new Error('Calculate hours of shadow before downloading.');
      const rig = times ? liveRig ?? globeShadowStudy(scene, renderer, site, field) : null;
      const wasVisible = heatmap?.surface.visible;
      if (heatmap) heatmap.surface.visible = times === null;
      try {
        const frames: ShadowStudyFrame[] = [];
        const studyFrames = times ?? [null];
        const view = sourceCamera ?? camera;
        for (const time of studyFrames) {
          checkEditor();
          if (canvas.width !== width || canvas.height !== height || revision !== captureRevision() || liveRig !== shadowRig.current
            || heatmap !== shadowHeatmap.current || site !== studySiteRef.current || field !== groundRef.current) {
            throw new Error('The view changed. Capture the shadow study again.');
          }
          assertSharedGroundUnchanged(ground, sharedGroundRef.current);
          if (time) rig?.setTime(time);
          const frame: ShadowStudyFrame = captureEditorFrame(renderer, scene, view, pitchAngleRef.current <= 50, false, options?.maxLongEdge);
          if (options?.onProgress) {
            frame.diagram = frames[0]?.diagram ?? shadowStudyDiagram(
              site, boundaryCoordinates ?? [], view, frame.width, frame.height,
            );
          }
          frames.push(frame);
          options?.onProgress?.(frames.length);
          if (options?.onProgress && frames.length < studyFrames.length) {
            if (liveRig && studyTime.current) liveRig.setTime(studyTime.current);
            await new Promise<void>(resolve => window.setTimeout(resolve, 0));
          }
        }
        return frames;
      } finally {
        if (rig && rig !== liveRig) rig.dispose();
        if (liveRig && liveRig === shadowRig.current && studyTime.current) liveRig.setTime(studyTime.current);
        if (heatmap && wasVisible !== undefined) heatmap.surface.visible = wasVisible;
      }
    }, signal);
  }, [cameraRef, canvasRef, captureRevision, pitchAngleRef, sharedGroundRef, boundaryCoordinates, tilesRendererRef, waitForMediaGround, withLiveMedia]);

  const lightBeauty = useCallback((scene: THREE.Scene, renderer: THREE.WebGLRenderer, time: StudyTime, draw: () => void) => {
    const site = studySiteRef.current;
    if (!site) throw new Direct3DCaptureError('capture_failed', 'Wait for the design shadow site to load.');
    renderWithDesignShadows(scene, renderer, site, time, draw, groundRef.current);
  }, []);

  return { studyActive, shadowRig, captureShadowStudy, calculateShadowHours, lightBeauty, groundLabel, groundReady };
}

const useDesignShadowScene = import.meta.env.VITE_SHADOW_STUDY === '1'
  ? useEnabledDesignShadowScene : () => null;

interface GlobeSitePlannerMapProps {
  shadowStudy?: StudyTime | null;
  shadowHoursView?: ShadowHoursView | null;
  projectBenches?:ProjectBench[];
  detailEditing?: boolean;
  detailInteraction?: DetailInteraction;
  onPlaceDetail?: (position: [number, number]) => void;
  projectTrees?:ProjectTree[];
  projectProps?:ProjectProp[];
  projectSurfaces?:PavingSurface[];
  walkControlTarget?: HTMLElement | null;
  onExplore360?: (session: import('@/features/presentationStudy/Explore360').ExploreSession) => void;
  mapToolsTarget?: HTMLElement | null;
  entrancePick?: import('@/features/pickPlace/pickBuildingEntrance').EntrancePickRequest | null;
  onPrepareGround?: (zoneId: string, clear: boolean, height?: number, edges?: import('./preparedSiteEdges').PreparedEdgeProfile | null) => Promise<void>;
  onSaveMapCleanup?: (zoneId: string, boxes: MapCleanupBox[]) => Promise<void>;
  onFollowParkTerrain?: (profiles: Record<string, ParkTerrainProfile>) => Promise<void>;
  onAutoParkTerrain?: SaveParkGround;
  parkGroundPaused?: boolean;
  placementDraft?: import('@/features/pickPlace/GlobePlacementPreview').PlacementDraft | null;
  onPlacementDraftChange?: (draft: import('@/features/pickPlace/GlobePlacementPreview').PlacementDraft) => void;
  onPlaceAsset?: (lngLat: [number, number], height: number) => void;
  onCancelPlacement?: () => void;
  referenceLayers?: ReferenceLayer[];
  referenceSelection: ReferenceSelection | null;
  onSelectReference: (selection: ReferenceSelection | null) => void;
  siteAssessment?: import('@/features/referenceLayers/zoningLabels').ZoningOverlay;
  streetNames?: Pick<StreetNamesState, 'data' | 'enabled'>;
  zoningLabels?: Pick<ZoningLabelsState, 'data' | 'enabled' | 'labels' | 'lines' | 'fill' | 'fillOpacity'>;
  zoningInspection?: ZoningInspectionControls;
  studyOutline?: StudyOutline | null;
  snapStudyVertex?: (point: [number, number]) => [number, number];
  policyMap?: GlobePolicyMapProps;
  cityPolicyMaps?: GlobeCityPolicyProps;
  transportContext?: ExistingTransport;
  latitude?: number;
  longitude?: number;
  preferredView?: GlobePreferredView;
  siteZones: SiteZone[];
  /** Full editor inventory: hidden objects and local drafts constrain access. */
  allSiteZones?: SiteZone[];
  /** Project buildings — those with generated GLBs get placed on the globe. */
  buildings?: Building[];
  massingFeatures?: unknown[];
  onZoneCreated: (coordinates: number[][], zoneType: SiteZoneType, properties?: SiteZoneProperties) => boolean | void;
  onZoneUpdated: (zoneId: string, coordinates: number[][]) => boolean | void;
  onZoneSelected: (zoneId: string | null) => void;
  onZoneDeleted?: (zoneId: string) => void;
  onBuildingDeleted?: (buildingId: string) => void;
  onCopyZone?: (zoneId: string) => boolean | void;
  onPasteZone?: () => void;
  canPasteZone?: boolean;
  measureModeActive?: boolean;
  interactionPaused?: boolean;
  onMeasureModeChange?: (active: boolean) => void;
  /**
   * Emitted when the R3F canvas, THREE camera, and terrain elevation are all
   * available. Downstream `GlobeAIRenderPanel` consumes `{canvas, camera,
   * terrainHeight}` directly (stable's contract, not codex's Mapbox-shim
   * viewport). The Mapbox-shim `GlobeAIRenderViewport` is preserved below as
   * dead code for any future code that wants to adapt the globe to that API.
   */
  onGlobeReady?: (refs: {
    exploreSource?: () => import('@/features/presentationStudy/Explore360').ExploreSession | null;
    clearBuildingSelection?: () => void;
    getMapCentre?: () => { lng: number; lat: number };
    canvas: HTMLCanvasElement;
    camera: THREE.Camera;
    terrainHeight: number;
    isSettled?: boolean;
    isImageViewportReady?: boolean;
    /** Waits for a stable Google-tile window before a paid screenshot. */
    waitForTilesSettled?: () => Promise<boolean>;
    /** Show/hide placed GLB building models — the render pipeline uses this
     *  for polygon-only captures when "Render with 3D models" is off. */
    setBuildingModelsVisible?: (visible: boolean) => void;
    /** Capture a clean, current-camera 3D beauty frame plus exact proposal
     *  mask and semantic class-ID frame. This is isolated from Classic. */
    captureDirect3D?: (options?: {
      landscapeBoundary?: number[][];
      videoSource?: boolean;
      skipTileWait?: boolean;
      includeGeometryPasses?: boolean;
      maxLongEdge?: number;
      lockViewport?: boolean;
      designShadowTime?: StudyTime;
    }) => Promise<Direct3DCaptureBundle>;
    /** Capture the editor scene from a street camera at its site elevation. */
    captureStreetDirect3D?: (options?: Direct3DCaptureOptions, captureCamera?: THREE.Camera) => Promise<Direct3DCaptureBundle | null>;
    /** Capture six deterministic route views and an exact 8-second browser
     *  preview of the same camera motion for Omni control inputs. */
    captureVideoRouteControls?: (request: VideoRouteCaptureRequest) => Promise<VideoRouteCaptureResult>;
    captureShadowStudy?: CaptureDesignShadows;
    calculateShadowHours?: CalculateShadowHours;
    shadowGroundLabel?: string;
    shadowGroundReady?: boolean;
    captureBeforeAfter?: (signal: AbortSignal) => Promise<{ existing: EditorFrame; proposed: EditorFrame }>;
  }) => void;
  /** Fired with the ids of buildings whose GLB is currently mounted on the
   *  globe — the render panel keys preserve-the-massing prompts off it. */
  onModeledBuildingsChange?: (ids: Set<string>) => void;
}

export interface GlobeAIRenderViewport {
  getCanvas: () => HTMLCanvasElement;
  getBounds: () => {
    getWest: () => number;
    getSouth: () => number;
    getEast: () => number;
    getNorth: () => number;
  };
  getCenter: () => { lng: number; lat: number };
  getPitch: () => number;
  getBearing: () => number;
  project: (lngLat: [number, number] | { lng: number; lat: number }, altitudeAboveTerrain?: number) => { x: number; y: number };
  unproject: (point: [number, number]) => { lng: number; lat: number };
  getLayer: (_id: string) => null;
  setLayoutProperty: (_id: string, _name: string, _value: string) => void;
  /**
   * Toggle visibility of the user-drawn zone overlays (colored fills,
   * outlines, labels). Used by the AI render capture pipeline to grab
   * a clean satellite screenshot without the colored polygon fills
   * bleeding through into Gemini's output.
   */
  setZoneOverlaysVisible: (visible: boolean) => void;
}

export function GlobeSitePlannerMap({
  projectBenches,
  detailEditing = false,
  onPlaceDetail,
  detailInteraction,
  projectTrees,
  projectProps,
  projectSurfaces,
  walkControlTarget,
  onExplore360,
  mapToolsTarget,
  entrancePick,
  placementDraft,
  onPlacementDraftChange,
  onPrepareGround,
  onSaveMapCleanup,
  onFollowParkTerrain,
  onAutoParkTerrain,
  parkGroundPaused = false,
  onPlaceAsset,
  onCancelPlacement,
  referenceLayers = [],
  referenceSelection,
  onSelectReference: setReferenceSelection,
  siteAssessment,
  streetNames,
  zoningLabels,
  zoningInspection,
  studyOutline,
  snapStudyVertex,
  policyMap,
  cityPolicyMaps,
  transportContext = EMPTY_TRANSPORT,
  latitude,
  longitude,
  preferredView,
  siteZones,
  allSiteZones = siteZones,
  buildings,
  onZoneCreated,
  onZoneUpdated,
  onZoneSelected,
  onZoneDeleted: _onZoneDeleted,
  onBuildingDeleted,
  onCopyZone,
  onPasteZone,
  canPasteZone = false,
  measureModeActive = false,
  interactionPaused: externalInteractionPaused = false,
  onMeasureModeChange,
  onGlobeReady,
  onModeledBuildingsChange,
  shadowStudy,
  shadowHoursView,
}: GlobeSitePlannerMapProps) {
  const mediaInProgress = useRef(false);
  const videoSource = useRef<{ camera: THREE.Camera; aspect: number; revision: string } | null>(null);
  const {quality: workingQuality, changeQuality: changeWorkingQuality, dpr: workingDpr} = useWorkingViewQuality();
  const [showPerformance, setShowPerformance] = useState(false);
  const [workingStats, setWorkingStats] = useState<WorkingViewStats | null>(null);
  const [gpuCheck, setGpuCheck] = useState<GpuCheck | null>(null);
  const [gpuAdviceDismissed, setGpuAdviceDismissed] = useState(readGpuAdviceDismissed);
  const dismissGpuAdvice = useCallback(() => {
    setGpuAdviceDismissed(true);
    try { localStorage.setItem(GPU_ADVICE_DISMISSED_KEY, '1'); } catch { /* Tab-only dismissal. */ }
  }, []);
  const _latitude = latitude ?? 51.045;
  const _longitude = longitude ?? -114.07;
  const [viewMode, setWalkMode] = useState<'pick' | 'active' | 'pin' | 'look' | null>(null);
  const pinned = viewMode === 'look';
  const walkMode = viewMode === 'pin' ? 'pick' : viewMode === 'look' ? 'active' : viewMode;
  const pinRef = useRef<{
    heading: number; pitch: number; location?: { lat: number; lng: number };
    turn: ReturnType<typeof pinnedCamera>;
  } | null>(null);
  const [walkPickError, setWalkPickError] = useState('');
  const walkPoseRef = useRef<WalkPose | null>(null);
  const walkProfileRef = useRef<AuthoredWalkMatch | null>(null);
  const [walkSlide, setWalkSlide] = useState<string | null>(null);
  const [sliding, setSliding] = useState(false);
  const slideFrameRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (slideFrameRef.current !== null) cancelAnimationFrame(slideFrameRef.current);
    slideFrameRef.current = null;
  }, []);
  const [walkHasParkEntrance, setWalkHasParkEntrance] = useState(false);
  const [walkLiftLabel, setWalkLiftLabel] = useState<string|null>(null);
  const [walkHasBuildingEntrance, setWalkHasBuildingEntrance] = useState(false);
  const [walkBuildingZoneId, setWalkBuildingZoneId] = useState<string | null>(null);
  const walkSavedCameraRef = useRef<{ position: THREE.Vector3; quaternion: THREE.Quaternion; up: THREE.Vector3; pivot: THREE.Vector3 | null; projection: ReturnType<typeof applyStreetCameraProjection> } | null>(null);
  const walkPointerRef = useRef<{ x: number; y: number } | null>(null);
  const [showMapCleanup, setShowMapCleanup] = useState(false);
  const [cleanupPicking, setCleanupPicking] = useState(false);
  const [cleanupDraft, setCleanupDraft] = useState<MapCleanupBox | null>(null);
  const cleanupBoundary = getActiveSiteBoundary(allSiteZones);
  const cleanupBoxes = useMemo(() => readMapCleanupBoxes(allSiteZones), [allSiteZones]);
  const interactionPaused = externalInteractionPaused || detailEditing || Boolean(entrancePick) || walkMode !== null || cleanupPicking;
  useEffect(() => {
    if (externalInteractionPaused || detailEditing || entrancePick || placementDraft || walkMode) setCleanupPicking(false);
  }, [externalInteractionPaused, detailEditing, entrancePick, placementDraft, walkMode]);
  useEffect(() => {
    if (!cleanupPicking) return;
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); setCleanupPicking(false); } };
    window.addEventListener('keydown', cancel, true);
    return () => window.removeEventListener('keydown', cancel, true);
  }, [cleanupPicking]);
  const [entrancePickError, setEntrancePickError] = useState('');
  const entrancePointerHitRef = useRef<{buildingId:string;hit?:NativeEntranceHit}|null>(null);
  useEffect(() => { setEntrancePickError(''); }, [entrancePick]);
  useEffect(() => {
    if (!entrancePick) return;
    const zone = siteZones.find(z => z.id === entrancePick.zoneId);
    if (!zone || entrancePickZoneKey(zone) !== entrancePick.zoneKey) { entrancePick.finish(null); return; }
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); entrancePick.finish(null); }
    };
    window.addEventListener('keydown', cancel, true);
    return () => window.removeEventListener('keydown', cancel, true);
  }, [entrancePick, siteZones]);
  const roadNetwork = useRoadNetwork(siteZones);
  const containerRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<THREE.Camera | null>(null);
  const globeControlsRef = useRef<any>(null);
  const globeDragRef = useCreateGlobeDragRef();
  const isRedispatchingCtrlPointerRef = useRef(false);
  const {
    selectedZoneId, activeSitePlannerTool, activeToolProperties,
    setActiveSitePlannerTool,
    streetViewPegman, setStreetViewPosition, setStreetViewAngle, setStreetViewActive,
  } = useViewerStore();

  const hasDrawingTool = activeSitePlannerTool !== null;
  const linear = isLinearTool(activeSitePlannerTool);

  // LOD settlement state â€” true when 3D tiles have fully loaded
  const referenceOverlayGroup = useRef<THREE.Group>(null);
  const policyMapRef = useRef<PolicyMapHandle>(null);
  const zoningRaycaster = useMemo(() => new THREE.Raycaster(), []);
  const cityPolicyMapsRef = useRef<CityPolicyMapHandle>(null);
  const [isSceneSettled, setIsSceneSettled] = useState(false);
  // The loading badge can release once visible context is usable; capture
  // continues to rely on the stricter scene-settled signal below.
  const [areTilesDisplayReady, setAreTilesDisplayReady] = useState(false);
  const [sharedGroundState, setSharedGroundState] = useState<SharedSiteGroundState>(INACTIVE_SHARED_SITE_GROUND);
  const [showGroundReview, setShowGroundReview] = useState(false);
  const [showBuildingGroundProblems, setShowBuildingGroundProblems] = useState(false);
  const selectedReference = resolveReferenceSelection(referenceSelection, referenceLayers);
  const hasReference = Boolean(selectedReference);
  useEffect(() => {
    if (referenceSelection && !hasReference) setReferenceSelection(null);
  }, [referenceSelection, hasReference, setReferenceSelection]);
  const [showEntranceReview,setShowEntranceReview]=useState(false);
  const [entranceReviews,setEntranceReviews]=useState<BuildingEntranceReview[]>([]);
  const [reviewEntranceReviews,setReviewEntranceReviews]=useState<ReadonlyMap<string,BuildingEntranceReview>>(new Map());
  const contextPresentation = useContextPresentation(allSiteZones);
  const mapCleanupAvailable = contextPresentation.visible === 'google'
    && cleanupBoundary !== null && onSaveMapCleanup !== undefined;
  useEffect(() => {
    if (mapCleanupAvailable) return;
    setShowMapCleanup(false);
    setCleanupPicking(false);
    setCleanupDraft(null);
  }, [mapCleanupAvailable]);
  const contextPresentationRef = useRef(contextPresentation);
  contextPresentationRef.current = contextPresentation;
  const [placementProblemMessage, setPlacementProblemMessage] = useState<string | null>(null);
  const placementPreviewDegreesRef = useRef<number | null>(null);
  const rememberPlacementRotation = useCallback((degrees: number | null) => { placementPreviewDegreesRef.current = degrees; }, []);
  const getPlacementPreviewDegrees = useCallback(() => placementPreviewDegreesRef.current, []);
  const [streetDrawingProblem, setStreetDrawingProblem] = useState<string | null>(null);
  const [streetApproachLabel, setStreetApproachLabel] = useState('');
  const streetPreparationProblem = activeSitePlannerTool === 'road'
    ? nativeStreetPreparationProblem({properties: activeToolProperties ?? {}}, getActiveSiteBoundary(allSiteZones)) : null;
  const streetDrawingNotice = streetPreparationProblem ?? streetDrawingProblem;
  const sharedGroundRef = useRef(sharedGroundState);
  const [legoGroundingIssues, setLegoGroundingIssues] = useState<LegoGroundingIssue[]>([]);
  const [modelGroundingIssues, setModelGroundingIssues] = useState<LegoGroundingIssue[]>([]);
  const [reviewGroundingIssues, setReviewGroundingIssues] = useState<ReadonlyMap<string, LegoGroundingIssue>>(new Map());
  const handleReviewGroundingIssue = useCallback((buildingId: string, rendererId: string, reason: string | null, review?: BuildingEntranceReview | null) => {
    setReviewGroundingIssues(previous => updateBuildingGroundingIssues(previous, buildingId, rendererId, reason));
    setReviewEntranceReviews(previous => updateEntranceReviews(previous, rendererId, review ?? null));
  }, []);
  const buildingGroundingIssues = useMemo(() => [...legoGroundingIssues, ...modelGroundingIssues, ...reviewGroundingIssues.values()],
    [legoGroundingIssues, modelGroundingIssues, reviewGroundingIssues]);
  const buildingGroundingIssuesRef = useRef(buildingGroundingIssues);
  const groundAlerts = useMemo(() => buildingGroundAlerts(buildingGroundingIssues), [buildingGroundingIssues]);
  useEffect(() => {
    if (!groundAlerts.length) setShowBuildingGroundProblems(false);
  }, [groundAlerts.length]);
  buildingGroundingIssuesRef.current = buildingGroundingIssues;
  const captureBuildingsRef = useRef<Array<{ id: string; name: string }>>([]);
  const handleGroundingIssuesChange = useCallback((issues: LegoGroundingIssue[]) => {
    setLegoGroundingIssues(issues);
  }, []);
  const handleSharedGroundChange = useCallback((state: SharedSiteGroundState) => {
    sharedGroundRef.current = state;
    setSharedGroundState(state);
  }, []);
  const terrainZonesRef = useRef(siteZones);
  const streetDetailZones = useStreetDetailZones(siteZones);
  terrainZonesRef.current = siteZones;
  const [parkAlignment, setParkAlignment] = useState<ParkAlignment>({ pending: false, needsAttention: false, retry: () => {} });
  const parkAlignmentRef = useRef(parkAlignment);
  parkAlignmentRef.current = parkAlignment;
  // Internal camera pitch from nadir (0=top-down, 90=horizon).
  // UI and render prompts convert this to camera elevation (0=ground, 90=overhead).
  const [pitchAngle, setPitchAngle] = useState(0);
  const pitchAngleRef = useRef(0);
  pitchAngleRef.current = pitchAngle;
  const cameraElevation = pitchFromNadirToCameraElevation(pitchAngle);
  const cameraElevationBadge = getCameraElevationBadge(cameraElevation);
  const overheadMap = cameraElevationBadge.label === 'overhead';

  // Zone overlay visibility â€” flipped off by the AI render pipeline
  // so the captured screenshot contains only the real satellite/3D tiles,
  // without colored polygon fills baked into it. Default true so users
  // normally see their drawn zones.
  const [zoneOverlaysVisible, setZoneOverlaysVisible] = useState(true);
  const [capturing, setCaptureOverlaysHidden] = useState(false);
  const captureOverlaysHidden = capturing || pinned;
  const parkAccessSnapshot = useMemo(() => resolveManualParkAccess(
    allSiteZones, {}, siteZones.filter((zone) => zone.zone_type === 'road').map((zone) => zone.id), transportContext,
  ), [allSiteZones, siteZones, transportContext]);
  const parkAccessSnapshotRef = useRef(parkAccessSnapshot);
  const pedestrianConnections = useMemo(() => resolvePedestrianConnections(allSiteZones, siteZones.map(zone=>zone.id)), [allSiteZones, siteZones]);
  parkAccessSnapshotRef.current = parkAccessSnapshot;
  const hasLocalDraftsRef = useRef(false);
  hasLocalDraftsRef.current = allSiteZones.some((zone) => zone.id.startsWith('temp-'));
  const connectedSceneZones = useMemo(() => {
    const visibleIds = new Set(siteZones.map((zone) => zone.id));
    return applyManualParkAccessSnapshot(allSiteZones, parkAccessSnapshot, transportContext).filter((zone) => visibleIds.has(zone.id));
  }, [allSiteZones, parkAccessSnapshot, siteZones, transportContext]);
  const hasCompiledCommunity3D = useMemo(
    () => siteZones.some(isCommunity3DCompiled),
    [siteZones],
  );
  useCleanPresentationAfterCommunity3DCompile(
    setZoneOverlaysVisible,
    hasCompiledCommunity3D,
  );

  // Placed 3D building models (generated GLBs). Deliberately OUTSIDE the
  // zone-overlay toggle: models are real massing and belong in AI-render
  // captures. modeledBuildingIds suppresses the matching zone prisms only
  // while a model is actually mounted.
  const [buildingModelsVisible, setBuildingModelsVisible] = useState(true);
  const [modeledBuildingIds, setModeledBuildingIds] = useState<Set<string>>(() => new Set());
  const [legoBuildingIds, setLegoBuildingIds] = useState<Set<string>>(() => new Set());
  const [streetRenderProfileActive, setStreetRenderProfileActive] = useState(false);
  const fogArgs = getGlobeFogArgs({ streetRenderProfileActive, streetImageCaptureActive: false });
  const [buildingLayerRecoveryGeneration, setBuildingLayerRecoveryGeneration] = useState(0);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const importedModelIds = useMemo(() => new Set((buildings ?? [])
    .filter(building => building.generation_engine === 'imported_glb' || building.specifications?.imported_glb)
    .map(building => building.id)), [buildings]);
  const authoredWalkPaths = useMemo(() => buildingModelsVisible ? siteZones.flatMap(zone =>
    zone.building_id && importedModelIds.has(zone.building_id) && modeledBuildingIds.has(zone.building_id)
      ? authoredWalkPathsForZone(zone) : []) : [],
  [buildingModelsVisible, siteZones, importedModelIds, modeledBuildingIds]);
  const authoredWalkPathsRef = useRef(authoredWalkPaths);
  authoredWalkPathsRef.current = authoredWalkPaths;
  useEffect(() => { if (selectedZoneId === null) setSelectedBuildingId(null); }, [selectedZoneId]);
  // Zone overlays can legitimately win the pointer race against the model
  // beneath them. Treat the selected zone's generated building as selected
  // for render-detail budgeting too, so inspecting a footprint always
  // promotes its authored LEGO family instead of leaving a massing proxy.
  const selectedRenderedBuildingId = selectedBuildingId
    ?? siteZones.find((zone) => zone.id === selectedZoneId)?.building_id
    ?? siteZones.find((zone) => zone.id === walkBuildingZoneId)?.building_id
    ?? null;
  const selectedInspectionZone = useMemo(
    () => siteZones.find((zone) => (
      zone.id === selectedZoneId
      || (selectedBuildingId != null && zone.building_id === selectedBuildingId)
    )) ?? null,
    [selectedBuildingId, selectedZoneId, siteZones],
  );
  const selectedEditLabel = useMemo(() => {
    if (!selectedInspectionZone || selectedInspectionZone.id !== selectedZoneId) return;
    const asset = assetForZone(selectedInspectionZone);
    return asset && buildingEditLabel(asset, selectedInspectionZone.properties ?? {});
  }, [selectedInspectionZone, selectedZoneId]);
  // Coexistence: a building with a renderable LEGO recipe renders as a module
  // stack — it is excluded from the Meshy model layer (the stack wins).
  // Buildings with a saved recipe or an honest planned-massing fallback mount
  // the LEGO layer, which itself skips + debug-counts footprint-less records.
  const nativeRoutes = useMemo(() => nativeBuildingRoutes(siteZones, buildings ?? []), [siteZones, buildings]);
  const reviewBuildingZones = nativeRoutes.reviewZones;
  const reviewBuildingIds = nativeRoutes.buildingIds;
  const meshyBuildings = useMemo(
    () => excludeLegoStackBuildings(nativeRoutes.otherBuildings),
    [nativeRoutes.otherBuildings],
  );
  const legoLayerBuildings = useMemo(
    () => nativeRoutes.otherBuildings.filter((building) => (
      hasLegoRecipe(building)
      || hasPlannedMassing(building)
    )),
    [nativeRoutes.otherBuildings],
  );
  const direct3DProposalBuildingIds = useMemo(
    () => getCurrentCommunity3DBuildingIds(siteZones, buildings ?? []),
    [buildings, siteZones],
  );
  captureBuildingsRef.current = buildingModelsVisible ? [
    ...[...legoLayerBuildings, ...meshyBuildings.filter(building => Boolean(building.lod_urls?.['0'] ?? building.model_url))]
      .filter(building => direct3DProposalBuildingIds.has(building.id))
      .map(building => ({ id: building.id, name: building.name || 'Unnamed building' })),
    ...reviewBuildingZones.map(zone => ({ id: zone.building_id || zone.id, name: resolveZoneLabel(zone) })),
  ] : [];
  const savedRenderableLegoBuildingIds = useMemo(
    () => renderableLegoBuildingIds(buildings ?? []),
    [buildings],
  );
  const hasPlaceableModels = Boolean(buildings?.some((b) => b.lod_urls?.['0'] ?? b.model_url))
    || legoLayerBuildings.length > 0 || reviewBuildingZones.length > 0;
  const architecturalLighting = useMemo(
    () => getArchitecturalLightingProfile(buildings),
    [buildings],
  );
  // Prism suppression + outward "has real 3D massing" set = Meshy ∪ LEGO.
  const suppressedBuildingIds = useMemo(() => {
    const merged = new Set(modeledBuildingIds);
    legoBuildingIds.forEach((id) => merged.add(id));
    // A valid saved recipe durably replaces the planning prism while 3D is
    // enabled. Loader callbacks may reset during hot reload or a WebGL layer
    // handoff, but they must never resurrect an opaque box behind the GLB.
    if (buildingModelsVisible) {
      savedRenderableLegoBuildingIds.forEach((id) => merged.add(id));
      reviewBuildingIds.forEach((id) => merged.add(id));
    }
    return merged;
  }, [buildingModelsVisible, legoBuildingIds, modeledBuildingIds, reviewBuildingIds, savedRenderableLegoBuildingIds]);
  const preparedSiteBoundaryIds = useMemo(
    () => getPreparedSiteBoundaryIds(siteZones),
    [siteZones],
  );
  const tileMaskZones = useMemo(
    () => siteTileMasks(siteZones, suppressedBuildingIds),
    [siteZones, suppressedBuildingIds],
  );
  useEffect(() => {
    onModeledBuildingsChange?.(suppressedBuildingIds);
  }, [suppressedBuildingIds, onModeledBuildingsChange]);
  const handleModeledIdsChange = useCallback((ids: Set<string>) => setModeledBuildingIds(ids), []);
  const handleLegoIdsChange = useCallback((ids: Set<string>) => setLegoBuildingIds(ids), []);
  const handleBuildingModelsVisibilityToggle = useCallback(() => {
    if (buildingModelsVisible) {
      // Clear prism suppression in the same event as the model-layer unmount.
      // Child cleanup also reports an empty set, but waiting for that effect can
      // produce a frame where neither the detailed models nor fallback massing
      // is visible (and Fast Refresh can preserve that confusing state).
      setModeledBuildingIds(new Set());
      setLegoBuildingIds(new Set());
      setSelectedBuildingId(null);
    }
    setBuildingModelsVisible((visible) => !visible);
  }, [buildingModelsVisible]);

  // Dynamic terrain elevation â€” fetched from Google Elevation API on mount
  const [terrainElevation, setTerrainElevation] = useState(DEFAULT_TERRAIN_ELEVATION);
  const modelDatum = terrainElevation;
  const roadSurfaceZones = useMemo(() => roadDisplayZones(connectedSceneZones, roadNetwork.data), [connectedSceneZones, roadNetwork.data]);
  const terraceScene = useMemo(() => buildTerraceScene(connectedSceneZones, modelDatum), [connectedSceneZones, modelDatum]);
  const preparedGroundCutouts = useMemo(() => [...terraceScene.terraces.map(z => z.coordinates), ...connectedSceneZones.filter(z => readParkTerrain(z)).map(z => z.coordinates), ...terraceScene.paths.filter(p => p.status === 'connected').map(p => p.rampFootprint)], [terraceScene, connectedSceneZones]);
  const terraceParkZones = useMemo(() => connectedSceneZones.map(zone => ({...zone, properties:{...zone.properties,
    terrace_access_clearances: terraceScene.paths.filter(p => p.status === 'connected' && (p.ownerId === zone.id || p.targetId === zone.id)).map(p => ({widthM:p.widthM, points:(p.ownerId === zone.id ? p.points.slice(0,2) : p.points.slice(2)).map(v => v.slice(0,2))}))
  }})), [connectedSceneZones, terraceScene]);
  const preparedSiteTerrainHeight = useMemo(() => {
    const boundary = getActiveSiteBoundary(siteZones);
    return boundary && preparedSiteBoundaryIds.has(boundary.id)
      ? resolvePreparedSiteTerrainHeight(boundary, modelDatum)
      : null;
  }, [preparedSiteBoundaryIds, siteZones, modelDatum]);
  const preparedReviewGround = useMemo(() => preparedEntranceGround(
    getActiveSiteBoundary(siteZones), preparedSiteTerrainHeight), [siteZones, preparedSiteTerrainHeight]);
  const [isTerrainReady, setIsTerrainReady] = useState(false);
  const terrainElevationRef = useRef(DEFAULT_TERRAIN_ELEVATION);
  terrainElevationRef.current = terrainElevation;
  const terrainEllipsoidRef = useRef(createTerrainEllipsoid(DEFAULT_TERRAIN_ELEVATION));
  const tilesRendererRef = useRef<SceneTileRenderer | null>(null);
  const tilesFadePluginRef = useRef<SceneTilesFadePlugin | null>(null);
  const unloadTilesPluginRef = useRef<SceneUnloadTilesPlugin | null>(null);
  const handleTilesFadePluginRef = useCallback((plugin: typeof TilesFadePlugin | null) => {
    tilesFadePluginRef.current = plugin as unknown as SceneTilesFadePlugin | null;
  }, []);
  const handleUnloadTilesPluginRef = useCallback((plugin: typeof UnloadTilesPlugin | null) => {
    unloadTilesPluginRef.current = plugin as unknown as SceneUnloadTilesPlugin | null;
  }, []);
  const [sceneReady, setSceneReady] = useState(false);
  const [globeControlsReady, setGlobeControlsReady] = useState(false);
  const [isInitialCameraApplied, setIsInitialCameraApplied] = useState(false);
  const [initialRevealFallbackReady, setInitialRevealFallbackReady] = useState(false);
  const hasAppliedProjectViewRef = useRef(false);
  const lastAppliedZoneViewKeyRef = useRef<string | null>(null);
  const hasUserInteractedRef = useRef(false);
  const hasAppliedSettledViewRef = useRef(false);
  const hasVisibleInitialCameraRef = useRef(false);
  const lastAutoFramedProjectKeyRef = useRef<string | null>(null);
  const queuedAutoFrameProjectKeyRef = useRef<string | null>(null);
  const projectFrameRequestGenerationRef = useRef(0);
  const focusedSiteAnchorRef = useRef<{ lngLat: [number, number]; height: number } | null>(null);
  const cameraInteractionGenerationRef = useRef(0);
  const cameraRevealGenerationRef = useRef(0);
  const initialCameraPoseRef = useRef<GlobeCameraPose | null>(null);
  const initialFrameContextRef = useRef<{ target: THREE.Vector3; up: THREE.Vector3; samples: THREE.Vector3[] } | null>(null);
  const stopInitialContextWatchRef = useRef<(() => void) | null>(null);
  const projectFrameReadinessRef = useRef({
    sceneReady: false,
    terrainReady: false,
    controlsReady: false,
  });
  projectFrameReadinessRef.current = {
    sceneReady,
    terrainReady: isTerrainReady,
    controlsReady: globeControlsReady,
  };

  const projectZonePoints = useMemo(() => {
    const points = getProjectFocusPoints(siteZones);
    for (const building of buildings ?? []) {
      if (building.footprint_coordinates && building.footprint_coordinates.length >= 3) {
        for (const coordinate of building.footprint_coordinates) {
          if (
            coordinate.length >= 2
            && Number.isFinite(coordinate[0])
            && Number.isFinite(coordinate[1])
          ) {
            points.push([coordinate[0], coordinate[1]]);
          }
        }
      }
    }
    return points;
  }, [buildings, siteZones]);

  const projectZoneFocus = useMemo(() => {
    if (projectZonePoints.length < 3) return null;
    const bounds = getLngLatBounds(projectZonePoints);
    if (!bounds) return null;

    const focusLng = (bounds.west + bounds.east) / 2;
    const focusLat = (bounds.south + bounds.north) / 2;
    let maxDistMeters = 0;

    const corners: [number, number][] = [
      [bounds.west, bounds.south],
      [bounds.west, bounds.north],
      [bounds.east, bounds.south],
      [bounds.east, bounds.north],
    ];
    for (const corner of corners) {
      const distMeters = haversineDistance([focusLng, focusLat], corner);
      if (Number.isFinite(distMeters)) {
        maxDistMeters = Math.max(maxDistMeters, distMeters);
      }
    }

    return {
      lat: focusLat,
      lng: focusLng,
      maxDistMeters,
    };
  }, [projectZonePoints]);

  const shouldFitProjectZones = Boolean(!preferredView && projectZoneFocus);
  const usePassiveGlobeHeightCorrection = shouldUsePassiveGlobeHeightCorrection({
    hasProjectFrameTargets: Boolean(projectZoneFocus),
    hasPreferredCameraPose: Boolean(preferredView),
    hasProjectLocation: Number.isFinite(latitude) && Number.isFinite(longitude),
  });
  const projectZoneFocusKey = projectZoneFocus
    ? `${projectZoneFocus.lat.toFixed(7)}:${projectZoneFocus.lng.toFixed(7)}:${Math.round(projectZoneFocus.maxDistMeters)}`
    : null;

  const focusLatitude = preferredView?.latitude ?? _latitude;
  const focusLongitude = preferredView?.longitude ?? _longitude;
  const fallbackRenderBounds = useMemo(() => {
    if (preferredView?.bounds) {
      return preferredView.bounds;
    }

    if (shouldFitProjectZones && projectZonePoints.length >= 3) {
      const bounds = getLngLatBounds(projectZonePoints);
      if (!bounds) {
        return {
          west: focusLongitude - 0.01,
          south: focusLatitude - 0.01,
          east: focusLongitude + 0.01,
          north: focusLatitude + 0.01,
        };
      }

      const lngPad = Math.max((bounds.east - bounds.west) * 0.18, 0.0015);
      const latPad = Math.max((bounds.north - bounds.south) * 0.18, 0.0015);
      return {
        west: bounds.west - lngPad,
        south: bounds.south - latPad,
        east: bounds.east + lngPad,
        north: bounds.north + latPad,
      };
    }

    return {
      west: focusLongitude - 0.01,
      south: focusLatitude - 0.01,
      east: focusLongitude + 0.01,
      north: focusLatitude + 0.01,
    };
  }, [focusLatitude, focusLongitude, preferredView?.bounds, projectZonePoints, shouldFitProjectZones]);

  const initialView = useMemo(() => {
    if (preferredView) {
      return buildInitialViewFromViewport(
        preferredView.latitude,
        preferredView.longitude,
        preferredView.bounds,
      );
    }

    if (shouldFitProjectZones && projectZoneFocus) {
      return {
        lat: projectZoneFocus.lat,
        lng: projectZoneFocus.lng,
        altitude: Math.min(
          MAX_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND,
          Math.max(MIN_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND, projectZoneFocus.maxDistMeters * ZONE_FIT_INITIAL_CAMERA_MULTIPLIER),
        ),
      };
    }

    return {
      lat: _latitude,
      lng: _longitude,
      altitude: DEFAULT_INITIAL_CAMERA_HEIGHT_ABOVE_GROUND,
    };
  }, [_latitude, _longitude, preferredView, projectZoneFocus, shouldFitProjectZones]);

  const preferredCameraPose = useMemo(() => (
    preferredView
      ? buildCameraPoseFromPreferredView(preferredView, terrainElevation)
      : null
  ), [preferredView, terrainElevation]);

  const getCanvasViewportSize = useCallback((canvas: HTMLCanvasElement) => ({
    width: canvas.clientWidth || canvas.width || 1,
    height: canvas.clientHeight || canvas.height || 1,
  }), []);

  const projectLngLatToViewport = useCallback((
    lngLat: [number, number] | { lng: number; lat: number },
    altitudeAboveTerrain?: number,
  ) => {
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    const { lng, lat } = Array.isArray(lngLat)
      ? { lng: lngLat[0], lat: lngLat[1] }
      : lngLat;

    if (!canvas || !camera) {
      return { x: 0, y: 0 };
    }

    const world = new THREE.Vector3();
    WGS84_ELLIPSOID.getCartographicToPosition(
      lat * DEG_TO_RAD,
      lng * DEG_TO_RAD,
      terrainElevationRef.current + (altitudeAboveTerrain ?? 0),
      world,
    );
    world.project(camera as THREE.Camera);

    const { width, height } = getCanvasViewportSize(canvas);
    return {
      x: ((world.x + 1) / 2) * width,
      y: ((1 - world.y) / 2) * height,
    };
  }, [getCanvasViewportSize]);

  const raycastSurfacePoint = useCallback((ndcX: number, ndcY: number, camera = cameraRef.current): {
    lngLat: [number, number];
    height: number;
  } | null => {
    if (!camera) return null;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera as THREE.Camera);

    const tilesGroup = tilesRendererRef.current?.group;
    if (tilesGroup && tilesGroup.children.length > 0) {
      const hits = raycaster.intersectObjects(tilesGroup.children, true);
      // Unrefined root tiles can sit kilometres below the real site. They
      // must not move the Top View pivot or become a student's drawn vertex.
      const hit = hits.find(({ point }) => isPlausibleTerrainAnchor(
        WGS84_ELLIPSOID.getPositionElevation(point), terrainElevationRef.current,
      ));
      if (hit) {
        const cartographic = pointToCartographic(hit.point, terrainEllipsoidRef.current);
        return {
          lngLat: [cartographic.lon * RAD_TO_DEG, cartographic.lat * RAD_TO_DEG],
          height: WGS84_ELLIPSOID.getPositionElevation(hit.point),
        };
      }
    }

    const hit = new THREE.Vector3();
    const result = terrainEllipsoidRef.current.intersectRay(raycaster.ray, hit);
    if (!result) return null;

    const cartographic = pointToCartographic(hit, terrainEllipsoidRef.current);
    return {
      lngLat: [cartographic.lon * RAD_TO_DEG, cartographic.lat * RAD_TO_DEG],
      height: terrainElevationRef.current,
    };
  }, []);
  const raycastLngLat = useCallback((ndcX: number, ndcY: number): [number, number] | null => (
    raycastSurfacePoint(ndcX, ndcY)?.lngLat ?? null
  ), [raycastSurfacePoint]);

  const unprojectViewportPoint = useCallback((point: [number, number]) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { lng: focusLongitude, lat: focusLatitude };
    }

    const { width, height } = getCanvasViewportSize(canvas);
    const clampedX = Math.min(Math.max(point[0], 0), width);
    const clampedY = Math.min(Math.max(point[1], 0), height);
    const ndcX = (clampedX / width) * 2 - 1;
    const ndcY = -(clampedY / height) * 2 + 1;
    const lngLat = raycastLngLat(ndcX, ndcY);
    if (!lngLat) {
      return { lng: focusLongitude, lat: focusLatitude };
    }
    return {
      lng: lngLat[0],
      lat: lngLat[1],
    };
  }, [focusLatitude, focusLongitude, getCanvasViewportSize, raycastLngLat]);

  const applyCameraPose = useCallback((pose: GlobeCameraPose) => {
    const camera = cameraRef.current;
    if (!camera) return;

    applyCameraPoseToCamera(camera, pose, globeControlsRef.current);
  }, []);

  const applyCameraView = useCallback((lat: number, lng: number, altitudeMeters: number) => {
    applyCameraPose(
      computeCameraPose(
        lat,
        lng,
        altitudeMeters,
        terrainElevation,
      ),
    );
  }, [applyCameraPose, terrainElevation]);

  // Auto-frame pilot (cc_auto_frame): fly the camera so the given zones fill
  // ~70% of the frame at the default oblique pitch — close enough to inspect
  // park/building detail while retaining a safe context margin. This is the
  // empirically reliable
  // manual-zoom containment fix, automated. Iterates apply-pose -> project ->
  // adjust height, so it needs no closed-form frustum math. Pilot limitation:
  // does not restore the previous camera pose.
  const frameZonesForRender = useCallback(async (
    renderZones: Array<{ coordinates?: [number, number][]; properties?: SiteZone['properties']; zone_type?: SiteZone['zone_type'] }>,
  ): Promise<boolean> => {
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    if (!canvas || !camera) return false;
    const coords = getFrameableProjectCoordinates(renderZones);
    if (coords.length < 3) return false;
    let minLng = Infinity; let maxLng = -Infinity;
    let minLat = Infinity; let maxLat = -Infinity;
    for (const [lng, lat] of coords) {
      minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    }
    const centerLng = (minLng + maxLng) / 2;
    const centerLat = (minLat + maxLat) / 2;
    const spanNorthM = (maxLat - minLat) * 111320;
    const spanEastM = (maxLng - minLng) * 111320 * Math.cos(centerLat * DEG_TO_RAD);
    const spanM = Math.max(spanNorthM, spanEastM, 30);
    // A whole-site safety floor leaves house-sized imports tiny. An explicit
    // single-building frame can approach the model while still fitting its roof.
    const minimumHeightM = renderZones.length === 1 && isBuildingZoneType(renderZones[0].zone_type ?? '')
      ? 8 : PROJECT_FRAME_MIN_HEIGHT_M;
    // Focus returns to the regular oblique working lens, including from plan mode.
    const cameraFov = WORKING_VIEW_FOV_DEGREES;
    let heightM = estimateProjectFrameHeight(
      spanM,
      cameraFov,
      DEFAULT_INITIAL_CAMERA_PITCH_DEGREES,
      PROJECT_FRAME_TARGET_FRACTION,
      minimumHeightM,
    );
    const samples = renderZones.flatMap(zone => {
      const nativeHeight = assetForZone({ properties: zone.properties ?? {} })?.nativeDimensions?.[2];
      const roof = projectFrameRoofHeight({
        nativeHeight,
        heightM: zone.properties?.height_m ?? zone.properties?.height,
        floorCount: zone.properties?.floor_count ?? zone.properties?.floors,
        isBuilding: isBuildingZoneType(zone.zone_type ?? ''),
      });
      return (zone.coordinates ?? []).filter(c => c.length >= 2 && c.every(Number.isFinite))
        .flatMap(c => [{ coordinate: c, altitude: 0 }, { coordinate: c, altitude: roof }]);
    });
    const tallest = Math.max(0, ...samples.map(p => p.altitude));
    heightM = Math.max(heightM, tallest);
    const TARGET = PROJECT_FRAME_TARGET_FRACTION;
    for (let i = 0; i < 6; i++) {
      // Aim halfway up the complete volume, not at its ground footprint.
      applyCameraPose(computeCameraPose(centerLat, centerLng, heightM,
        terrainElevationRef.current + tallest / 2, DEFAULT_INITIAL_CAMERA_PITCH_DEGREES));
      camera.updateMatrixWorld(true);
      const { width, height: viewportH } = getCanvasViewportSize(canvas);
      const points = samples.map(p => projectLngLatToViewport(p.coordinate, p.altitude));
      const frac = projectedFrameFraction(points, width, viewportH);
      if (!Number.isFinite(frac) || frac <= 0) return false;
      if (Math.abs(frac - TARGET) < 0.03) break;
      heightM = Math.min(Math.max(heightM * (frac / TARGET), minimumHeightM), PROJECT_FRAME_MAX_HEIGHT_M);
    }
    const pose = computeCameraPose(centerLat, centerLng, heightM,
      terrainElevationRef.current + tallest / 2, DEFAULT_INITIAL_CAMERA_PITCH_DEGREES);
    if (sceneRef.current) {
      const worldSamples = [...new Map(samples.map(sample => [`${sample.coordinate.join(',')}:${sample.altitude}`, sample])).values()]
        .map(sample => WGS84_ELLIPSOID.getCartographicToPosition(sample.coordinate[1] * DEG_TO_RAD,
          sample.coordinate[0] * DEG_TO_RAD, terrainElevationRef.current + sample.altitude, new THREE.Vector3()));
      initialFrameContextRef.current = { target: pose.surfacePos, up: pose.normal, samples: worldSamples };
      const clearPosition = findUnobstructedProjectFrame(camera, sceneRef.current, pose.surfacePos, pose.normal, worldSamples);
      if (clearPosition) applyCameraPose({ ...pose, cameraPos: clearPosition });
    }
    focusedSiteAnchorRef.current = { lngLat: [centerLng, centerLat], height: terrainElevationRef.current };
    // Two settled frames so tiles/props re-render at the new pose before the
    // caller captures the canvas.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return true;
  }, [applyCameraPose, projectLngLatToViewport, getCanvasViewportSize]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const dbg = ((window as unknown as Record<string, unknown>).__globeDebug ??= {}) as Record<string, unknown>;
    dbg.frameZonesForRender = frameZonesForRender;
  }, [frameZonesForRender]);

  const hideCanvasUntilPose = useCallback(() => {
    cameraRevealGenerationRef.current += 1;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.style.visibility = 'hidden';
    canvas.style.opacity = '0';
  }, []);

  const revealCanvasAfterPose = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const revealGeneration = cameraRevealGenerationRef.current;

    const reveal = () => {
      if (cameraRevealGenerationRef.current !== revealGeneration) return;
      if (canvasRef.current !== canvas) return;
      canvas.style.visibility = 'visible';
      canvas.style.opacity = '1';
    };

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(reveal);
      });
    } else {
      reveal();
    }
  }, []);

  const markUserInteracted = useCallback(() => {
    stopInitialContextWatchRef.current?.();
    stopInitialContextWatchRef.current = null;
    focusedSiteAnchorRef.current = null;
    // A real pointer/wheel/keyboard gesture must immediately cancel every
    // pending initial/auto-frame retry. Waiting until the delayed canvas reveal
    // flag is set lets a retry move the camera between polygon vertices.
    hasUserInteractedRef.current = true;
    cameraInteractionGenerationRef.current += 1;
    projectFrameRequestGenerationRef.current += 1;
  }, []);

  const applyWalkPose = useCallback((next: WalkPose, startSurface?: AuthoredWalkMatch) => {
    const camera = cameraRef.current;
    if (!camera || slideFrameRef.current !== null) return;
    let civicGround = civicWalkGround(terrainZonesRef.current, next);
    const previous = walkPoseRef.current;
    if (previous && civicGround?.height == null) {
      const previousGround = civicWalkGround(terrainZonesRef.current, previous);
      const siteGround = authoredCameraGround(terrainZonesRef.current, next.lng, next.lat, next.groundHeight);
      const steppingOff = previousGround?.height != null && previousGround.aboveBase > CIVIC_WALK_STEP_METERS
        && previous.groundHeight - siteGround > CIVIC_WALK_STEP_METERS;
      if (civicGround?.blocked || steppingOff) {
        next = { ...previous, heading: next.heading };
        civicGround = previousGround;
      }
    }
    if (civicGround?.height != null) endBuildingInspection();
    const authoredMove = civicGround?.height != null ? null : startSurface ? {pose: next, surface: startSurface}
      : previous && previous.groundHeight === next.groundHeight && (walkProfileRef.current || authoredWalkPathsRef.current.length)
        ? resolveAuthoredWalkMove(authoredWalkPathsRef.current, previous, next, walkProfileRef.current,
          () => sampleAuthoredWalkStep(next, sceneRef.current, tilesRendererRef.current?.group),
          pose => {
            const ground = authoredCameraGround(terrainZonesRef.current, pose.lng, pose.lat, pose.groundHeight);
            return detailWalkGround(pose.lng, pose.lat, ground, pose.groundHeight, previous);
          })
        : null;
    walkProfileRef.current = authoredMove?.surface ?? null;
    if (authoredMove) {
      next = authoredMove.pose;
      endBuildingInspection();
    }
    const inspection = authoredMove || civicGround?.height != null ? null : updateWalkBuildingInspection(terrainZonesRef.current, next);
    const inspectionPose = inspection?.pose;
    setWalkBuildingZoneId(inspection?.zoneId ?? null);
    if (import.meta.env.DEV && walkPoseRef.current) {
      if(sceneRef.current?.userData.roadTerrainRebuilding)
        next={...next,lng:walkPoseRef.current.lng,lat:walkPoseRef.current.lat};
      const constrained=sceneRef.current?.userData.roadTerrainRehearsal?.constrainWalk?.(walkPoseRef.current,next);
      if(constrained)next={...next,...constrained};
    }
    if (inspectionPose) next = inspectionPose;
    let groundHeight = civicGround?.height ?? inspectionPose?.groundHeight ?? authoredCameraGround(
      terrainZonesRef.current, next.lng, next.lat, next.groundHeight, undefined, authoredMove?.pose.groundHeight);
    if (civicGround?.height == null && !inspectionPose && !authoredMove) groundHeight = detailWalkGround(next.lng, next.lat, groundHeight, next.groundHeight, walkPoseRef.current);
    // The isolated terrain rehearsal uses the same physical surface for its
    // pedestrian camera. This development hook is absent from release builds.
    if (import.meta.env.DEV) {
      if(sceneRef.current?.userData.roadTerrainRebuilding&&walkPoseRef.current)
        groundHeight=walkPoseRef.current.groundHeight;
      const trialHeight = sceneRef.current?.userData.roadTerrainRehearsal?.heightAt(next.lng, next.lat);
      if (Number.isFinite(trialHeight)) groundHeight = trialHeight;
    }
    const pose = { ...next, groundHeight };
    setWalkSlide(civicGround?.height == null ? null : civicWalkSlide(terrainZonesRef.current, pose)?.route.name ?? null);
    walkPoseRef.current = pose;
    setWalkHasParkEntrance(!inspectionPose && Boolean(nativeParkWalkEntrance(terrainZonesRef.current, pose)));
    const railLift=inspectionPose ? null : elevatedRailLiftDestination(terrainZonesRef.current,pose);
    const parkLift=inspectionPose ? null : nativeParkLiftDestination(terrainZonesRef.current,pose);
    setWalkLiftLabel(parkLift?.label ?? (railLift ? `Take lift to ${railLift.groundHeight>pose.groundHeight?'platform':'street'}` : null));
    setWalkHasBuildingEntrance(!inspectionPose && Boolean(buildingWalkEntrance(terrainZonesRef.current, pose)));
    const lat = pose.lat * DEG_TO_RAD;
    const lng = pose.lng * DEG_TO_RAD;
    const surface = new THREE.Vector3();
    const east = new THREE.Vector3();
    const north = new THREE.Vector3();
    const up = new THREE.Vector3();
    WGS84_ELLIPSOID.getCartographicToPosition(lat, lng, groundHeight, surface);
    WGS84_ELLIPSOID.getEastNorthUpAxes(lat, lng, east, north, up);
    const heading = pose.heading * DEG_TO_RAD;
    const forward = north.multiplyScalar(Math.cos(heading))
      .add(east.multiplyScalar(Math.sin(heading)));
    camera.position.copy(surface).addScaledVector(up, STREET_RENDER_EYE_HEIGHT_METERS);
    camera.up.copy(up);
    camera.lookAt(camera.position.clone().add(forward));
    camera.updateMatrixWorld();
  }, []);

  const stopSlide = useCallback(() => {
    if (slideFrameRef.current !== null) cancelAnimationFrame(slideFrameRef.current);
    slideFrameRef.current = null;
    setSliding(false);
    if (walkPoseRef.current) applyWalkPose(walkPoseRef.current);
  }, [applyWalkPose]);

  const rideCivicSlide = useCallback(() => {
    const pose = walkPoseRef.current;
    const camera = cameraRef.current;
    const ride = pose && civicWalkSlide(terrainZonesRef.current, pose);
    if (!pose || !camera || !ride || slideFrameRef.current !== null) return;
    const trip = civicSlideTrip(ride, pose.heading);
    const path = prepareCivicSlidePath(trip.points);
    const started = performance.now();
    const up = new THREE.Vector3();
    WGS84_ELLIPSOID.getEastNorthUpAxes(pose.lat * DEG_TO_RAD, pose.lng * DEG_TO_RAD,
      new THREE.Vector3(), new THREE.Vector3(), up);
    const look = new THREE.Vector3();
    setSliding(true);
    walkPointerRef.current = null;
    const frame = (time: number) => {
      if (cameraRef.current !== camera || !trip.available(terrainZonesRef.current)) {
        stopSlide();
        return;
      }
      const distance = (time - started) * .008;
      if (distance >= path.length - .03) {
        slideFrameRef.current = null;
        setSliding(false);
        applyWalkPose(trip.landing);
        return;
      }
      path.at(distance, camera.position);
      path.at(distance + 2.5, look);
      camera.up.copy(up);
      camera.lookAt(look);
      camera.updateMatrixWorld();
      slideFrameRef.current = requestAnimationFrame(frame);
    };
    slideFrameRef.current = requestAnimationFrame(frame);
  }, [applyWalkPose, stopSlide]);

  const leaveWalk = useCallback(() => {
    if (slideFrameRef.current !== null) cancelAnimationFrame(slideFrameRef.current);
    slideFrameRef.current = null;
    setSliding(false);
    setWalkSlide(null);
    pinRef.current = null;
    endBuildingInspection();
    setWalkBuildingZoneId(null);
    setWalkPickError('');
    setBuildingWalkingDoorsOpen(false);
    const camera = cameraRef.current;
    const saved = walkSavedCameraRef.current;
    const controls = globeControlsRef.current;
    if (camera && saved) {
      camera.position.copy(saved.position);
      camera.quaternion.copy(saved.quaternion);
      camera.up.copy(saved.up);
      restoreStreetCameraProjection(camera, saved.projection);
      camera.updateMatrixWorld();
      if (saved.pivot && controls?.pivotPoint) controls.pivotPoint.copy(saved.pivot);
    }
    if (controls?.controls) controls.controls.enabled = true;
    if (controls) controls.enabled = true;
    walkSavedCameraRef.current = null;
    walkPoseRef.current = null;
    walkProfileRef.current = null;
    walkPointerRef.current = null;
    setWalkMode(null);
  }, []);

  useEffect(() => () => { setBuildingWalkingDoorsOpen(false); endBuildingInspection(); }, []);

  const takeCameraControl = useCallback((walk: boolean) => {
    const camera = cameraRef.current;
    if (!camera) { endBuildingInspection(); return; }
    endBuildingInspection();
    setBuildingWalkingDoorsOpen(walk);
    walkSavedCameraRef.current = { position: camera.position.clone(), quaternion: camera.quaternion.clone(),
      up: camera.up.clone(), pivot: globeControlsRef.current?.pivotPoint?.clone() ?? null,
      projection: camera instanceof THREE.PerspectiveCamera ? { fov: camera.fov, near: camera.near } : null };
    if (globeControlsRef.current?.controls) globeControlsRef.current.controls.enabled = false;
    if (globeControlsRef.current) globeControlsRef.current.enabled = false;
    markUserInteracted();
    setWalkPickError('');
    return camera;
  }, [markUserInteracted]);

  // Keep this exact live globe eye and lens, including any elevated viewpoint.
  const lookFromHere = useCallback(() => {
    const camera = takeCameraControl(false);
    if (!camera) return;
    const { lat, lon } = pointToCartographic(camera.position, WGS84_ELLIPSOID);
    const east = new THREE.Vector3(), north = new THREE.Vector3();
    WGS84_ELLIPSOID.getEastNorthUpAxes(lat, lon, east, north, camera.up);
    const { yaw, pitch } = currentBearing(camera, east, north, camera.up);
    pinRef.current = { heading: yaw, pitch, turn: pinnedCamera(camera, yaw) };
    setWalkMode('look');
  }, [takeCameraControl]);

  const activateWalkAtPose = useCallback((pose: WalkPose, startSurface?: AuthoredWalkMatch, pin = false) => {
    const camera = takeCameraControl(!pin);
    if (!camera) return;
    setWorkingCameraProjection(camera, false);
    if (pin) {
      // Use the picked elevation once. Walking, entrance snapping and collision
      // correction must never change the eye while the student looks around.
      const lat = pose.lat * DEG_TO_RAD, lng = pose.lng * DEG_TO_RAD;
      const east = new THREE.Vector3(), north = new THREE.Vector3();
      WGS84_ELLIPSOID.getEastNorthUpAxes(lat, lng, east, north, camera.up);
      WGS84_ELLIPSOID.getCartographicToPosition(lat, lng, pose.groundHeight + STREET_RENDER_EYE_HEIGHT_METERS, camera.position);
      camera.lookAt(camera.position.clone().addScaledVector(north, Math.cos(pose.heading * DEG_TO_RAD))
        .addScaledVector(east, Math.sin(pose.heading * DEG_TO_RAD)));
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = 74;
        camera.near = 0.1;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
      pinRef.current = { heading: pose.heading, pitch: 0, location: { lat: pose.lat, lng: pose.lng }, turn: pinnedCamera(camera, pose.heading) };
      setWalkMode('look');
      return;
    }
    applyWalkPose(pose, startSurface);
    setWalkMode('active');
  }, [applyWalkPose, takeCameraControl]);

  const raycastWalkSurfacePoint = useCallback((x: number, y: number) => {
    const camera = cameraRef.current;
    if (camera) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      const tiles = tilesRendererRef.current?.group;
      const imported = authoredWalkSurface(ray, authoredWalkPathsRef.current, sceneRef.current, tiles);
      if (imported) return imported;
      const prepared = preparedWalkSurface(ray, terrainZonesRef.current, sceneRef.current, tiles, terrainElevationRef.current);
      if (prepared) return prepared;
    }
    return raycastSurfacePoint(x, y);
  }, [raycastSurfacePoint]);

  const enterWalkAt = useCallback((hit: WalkSurfaceHit) => {
    const camera = cameraRef.current;
    if (!camera) return;
    const aboveGround = 'That point is above the ground. Choose a sidewalk, path, or open lawn.';
    if (hit.authoredSurface === null) {
      setWalkPickError(aboveGround);
      return;
    }
    const tiles = tilesRendererRef.current?.group;
    const sampledGround = !hit.authoredSurface && tiles?.children.length
      ? raycastObjectFilteredTerrainHeightAtLngLat(hit.lngLat[0], hit.lngLat[1], tiles, new THREE.Raycaster(), hit.height)
      : hit.height;
    const siteGround = authoredCameraGround(
      terrainZonesRef.current, hit.lngLat[0], hit.lngLat[1], sampledGround ?? hit.height, hit.height, hit.authoredSurface?.height);
    const civic = hit.authoredSurface ? null : civicWalkGround(terrainZonesRef.current,
      { lng: hit.lngLat[0], lat: hit.lngLat[1], groundHeight: siteGround, heading: 0 }, hit.height);
    const expectedGround = civic?.height ?? siteGround;
    const buildingEntrance = buildingWalkEntrance(terrainZonesRef.current, { lng: hit.lngLat[0], lat: hit.lngLat[1], groundHeight: expectedGround, heading: 0 });
    if (civic?.blocked || (!buildingEntrance && hit.height > expectedGround + 3)) {
      setWalkPickError(aboveGround);
      return;
    }
    setWalkPickError('');
    const lat = hit.lngLat[1] * DEG_TO_RAD;
    const lng = hit.lngLat[0] * DEG_TO_RAD;
    const east = new THREE.Vector3();
    const north = new THREE.Vector3();
    WGS84_ELLIPSOID.getEastNorthUpAxes(lat, lng, east, north, new THREE.Vector3());
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const mapUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const heading = walkEntryHeading(
      { east: forward.dot(east), north: forward.dot(north) },
      { east: mapUp.dot(east), north: mapUp.dot(north) },
    );
    activateWalkAtPose({ lng: hit.lngLat[0], lat: hit.lngLat[1], groundHeight: expectedGround, heading }, hit.authoredSurface, viewMode === 'pin');
  }, [activateWalkAtPose, viewMode]);

  const renderWalkView = useCallback(() => {
    const pose = walkPoseRef.current;
    if (!pose) return;
    leaveWalk();
    setStreetViewActive(true);
    setStreetViewPosition([pose.lng, pose.lat], pose.groundHeight);
    setStreetViewAngle(Math.round(pose.heading));
  }, [leaveWalk, setStreetViewActive, setStreetViewAngle, setStreetViewPosition]);

  useEffect(() => {
    if (!import.meta.env.DEV || !new URLSearchParams(location.search).has('terrainTrial')) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void import('./roadTerrainTrialPanel').then(({ mountRoadTerrainTrialPanel }) => {
      if (disposed) return;
      cleanup = mountRoadTerrainTrialPanel(() => sceneRef.current, () => tilesRendererRef.current,
        (lng, lat, height, heading) => {
          enterWalkAt({lngLat:[lng,lat],height});
          if (walkPoseRef.current) applyWalkPose({...walkPoseRef.current,heading});
        }, () => {
          // Restore the walker's ground too, including while stationary. A
          // removed cut must not leave the camera underneath the original tile.
          const pose=walkPoseRef.current,tiles=tilesRendererRef.current?.group;
          if(!pose||!tiles)return;
          const proposal=sceneRef.current?.userData.roadTerrainRehearsal?.heightAt(pose.lng,pose.lat);
          const height=Number.isFinite(proposal)?proposal:
            raycastObjectFilteredTerrainHeightAtLngLat(pose.lng,pose.lat,tiles,new THREE.Raycaster(),pose.groundHeight);
          if(height!==null&&Number.isFinite(height))applyWalkPose({...pose,groundHeight:height});
        });
    });
    return () => { disposed = true; cleanup?.(); };
  }, [enterWalkAt, applyWalkPose]);

  const cancelWalkPick = useCallback(() => setWalkMode(null), []);
  useWalkKeyboard(pinned ? null : walkMode, externalInteractionPaused, walkPoseRef, applyWalkPose, leaveWalk, cancelWalkPick);

  // Imported massing proxies also fire onLoaded. Only the authored meshes
  // carry the readiness marker used by the full-resolution image capture.
  const [pinLoading, setPinLoading] = useState<'loading' | 'delayed' | 'ready'>('loading');
  useEffect(() => {
    if (!pinned) {
      setPinLoading('loading');
      return;
    }
    const start = performance.now();
    const timer = window.setInterval(() => {
      const scene = sceneRef.current;
      if (scene && !authoredBuildingCaptureProblem(scene, captureBuildingsRef.current, buildingGroundingIssuesRef.current)) {
        setPinLoading('ready');
        window.clearInterval(timer);
      } else if (performance.now() - start > 25000) {
        setPinLoading('delayed');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [pinned]);
  useEffect(() => {
    if (walkControlTarget !== null && !externalInteractionPaused) return;
    if (pinned) leaveWalk();
    else if (viewMode === 'pin') cancelWalkPick();
  }, [pinned, viewMode, walkControlTarget, externalInteractionPaused, leaveWalk, cancelWalkPick]);

  useEffect(() => {
    if (!walkMode || (!hasDrawingTool && !placementDraft && !streetViewPegman && !detailEditing)) return;
    if (walkMode === 'active') leaveWalk();
    else setWalkMode(null);
  }, [walkMode, hasDrawingTool, placementDraft, streetViewPegman, detailEditing, leaveWalk]);

  const requestProjectFrame = useCallback(async (
    renderZones: Array<{ coordinates?: [number, number][]; properties?: SiteZone['properties']; zone_type?: SiteZone['zone_type'] }>,
    source: 'auto' | 'manual',
  ): Promise<boolean> => {
    if (getFrameableProjectCoordinates(renderZones).length < 3) return false;
    if (source === 'manual') markUserInteracted();

    const requestGeneration = projectFrameRequestGenerationRef.current + 1;
    projectFrameRequestGenerationRef.current = requestGeneration;
    const interactionGeneration = cameraInteractionGenerationRef.current;
    const isCancelled = () => (
      projectFrameRequestGenerationRef.current !== requestGeneration
      || cameraInteractionGenerationRef.current !== interactionGeneration
      || (source === 'auto' && hasUserInteractedRef.current)
    );

    const applied = await runProjectFrameRetry({
      isReady: () => {
        const readiness = projectFrameReadinessRef.current;
        const canvas = canvasRef.current;
        const width = canvas?.clientWidth || canvas?.width || 0;
        const height = canvas?.clientHeight || canvas?.height || 0;
        return Boolean(
          readiness.sceneReady
          && readiness.terrainReady
          && readiness.controlsReady
          && cameraRef.current
          && globeControlsRef.current
          && canvas
          && width > 1
          && height > 1,
        );
      },
      isCancelled,
      frame: () => frameZonesForRender(renderZones),
      onFrameApplied: () => {
        hasAppliedSettledViewRef.current = true;
        hasAppliedProjectViewRef.current = true;
        hasVisibleInitialCameraRef.current = true;
        setIsInitialCameraApplied(true);
        revealCanvasAfterPose();
      },
    });

    return applied && !isCancelled();
  }, [frameZonesForRender, revealCanvasAfterPose, markUserInteracted]);

  const handleGlobeControlsRef = useCallback((controls: any | null) => {
    globeControlsRef.current = controls;
    if (controls) {
      syncGlobeControlsFallbackPlane(controls, cameraRef.current);
      if (isTerrainReady && !hasUserInteractedRef.current && cameraRef.current && initialCameraPoseRef.current) {
        applyCameraPoseToCamera(cameraRef.current, initialCameraPoseRef.current, controls);
      }
    }
    setGlobeControlsReady(Boolean(controls));
  }, [isTerrainReady]);



  useEffect(() => {
    let cancelled = false;
    setIsTerrainReady(false);
    elevationApi.get(focusLatitude, focusLongitude)
      .then((data) => {
        if (!cancelled && Number.isFinite(data.ellipsoidal_height)) {
          const lowFidelityFallback = data.elevation === 0 && data.resolution >= 900;
          if (lowFidelityFallback) {
            console.warn(
              '[Globe] Elevation fallback detected; keeping default terrain elevation:',
              DEFAULT_TERRAIN_ELEVATION,
            );
            return;
          }
          // 3D tiles are positioned in WGS84/ECEF space, so ellipsoidal height
          // grounds overlays better than orthometric (MSL) height.
          const terrainHeight = data.ellipsoidal_height;
          console.log('[Globe] Elevation fetched:', terrainHeight, 'm for', focusLatitude, focusLongitude);
          setTerrainElevation(terrainHeight);
          terrainEllipsoidRef.current = createTerrainEllipsoid(terrainHeight);
        }
      })
      .catch((err) => {
        console.warn('[Globe] Elevation API failed, using default:', DEFAULT_TERRAIN_ELEVATION, err);
      })
      .finally(() => {
        if (!cancelled) {
          setIsTerrainReady(true);
        }
      });
    return () => { cancelled = true; };
  }, [focusLatitude, focusLongitude]);

  useEffect(() => {
    hasUserInteractedRef.current = false;
    hasVisibleInitialCameraRef.current = false;
    hasAppliedProjectViewRef.current = false;
    lastAutoFramedProjectKeyRef.current = null;
    queuedAutoFrameProjectKeyRef.current = null;
    projectFrameRequestGenerationRef.current += 1;
    lastAppliedZoneViewKeyRef.current = null;
    setIsInitialCameraApplied(false);
    setInitialRevealFallbackReady(false);
    hideCanvasUntilPose();
  }, [_latitude, _longitude, hideCanvasUntilPose, preferredView]);

  useEffect(() => {
    setInitialRevealFallbackReady(false);
    const timeoutId = window.setTimeout(
      () => setInitialRevealFallbackReady(true),
      INITIAL_CAMERA_REVEAL_FALLBACK_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [_latitude, _longitude, initialView, preferredCameraPose]);

  useEffect(() => {
    hasAppliedSettledViewRef.current = false;
  }, [initialView, preferredCameraPose]);

  useEffect(() => {
    if (!sceneReady) return;
    if (hasUserInteractedRef.current) return;
    if (!isTerrainReady || !globeControlsReady) return;

    if (preferredCameraPose) {
      if (hasAppliedProjectViewRef.current) return;
      applyCameraPose(preferredCameraPose);
      hasAppliedProjectViewRef.current = true;
      return;
    }

    if (shouldFitProjectZones) {
      if (projectZoneFocusKey && lastAppliedZoneViewKeyRef.current === projectZoneFocusKey) return;
      applyCameraView(initialView.lat, initialView.lng, initialView.altitude);
      lastAppliedZoneViewKeyRef.current = projectZoneFocusKey;
      return;
    }

    if (hasAppliedProjectViewRef.current) return;
    applyCameraView(initialView.lat, initialView.lng, initialView.altitude);
    hasAppliedProjectViewRef.current = true;
  }, [applyCameraPose, applyCameraView, globeControlsReady, initialView, isTerrainReady, preferredCameraPose, projectZoneFocusKey, preferredView, sceneReady, shouldFitProjectZones]);

  useEffect(() => {
    if (!sceneReady) return;
    if (hasUserInteractedRef.current || hasAppliedSettledViewRef.current) return;
    if (!isTerrainReady || !globeControlsReady) return;
    if (!isSceneSettled && !initialRevealFallbackReady) return;

    let cancelled = false;
    const reapply = () => {
      if (cancelled || hasUserInteractedRef.current || hasAppliedSettledViewRef.current) return;
      if (preferredCameraPose) {
        applyCameraPose(preferredCameraPose);
      } else {
        applyCameraView(initialView.lat, initialView.lng, initialView.altitude);
      }
      hasAppliedSettledViewRef.current = true;
      hasVisibleInitialCameraRef.current = true;
      setIsInitialCameraApplied(true);
      revealCanvasAfterPose();
    };

    const timeoutId = window.setTimeout(reapply, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [applyCameraPose, applyCameraView, globeControlsReady, initialRevealFallbackReady, initialView, isSceneSettled, isTerrainReady, preferredCameraPose, preferredView, revealCanvasAfterPose, sceneReady]);

  // A healthy WebGL scene can mount proposal models while the external tile
  // renderer never reports a settled frame. Do not leave that usable scene
  // permanently hidden behind the startup overlay: once terrain, controls and
  // the bounded reveal timeout are ready, expose the current camera pose.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      hasVisibleInitialCameraRef.current = true;
      setIsInitialCameraApplied(true);
      revealCanvasAfterPose();
    }, INITIAL_CAMERA_REVEAL_FALLBACK_MS * 2);

    return () => window.clearTimeout(timeoutId);
  }, [revealCanvasAfterPose]);

  // The basic initial-pose path can run before asynchronously loaded zones
  // exist, leaving a reopened project at city scale. Queue projection-verified
  // framing as soon as both the zones and base globe controls exist. The
  // bounded runner reapplies after late controls updates. Later Google detail
  // is handled by the separate obstruction-only visibility watch below.
  useEffect(() => {
    if (!projectZoneFocusKey || siteZones.length === 0) return;
    if (!sceneReady || !isTerrainReady || !globeControlsReady) return;
    const frameKey = projectZoneFocusKey;
    if (hasUserInteractedRef.current || lastAutoFramedProjectKeyRef.current === frameKey
      || queuedAutoFrameProjectKeyRef.current === frameKey) return;

    const activeBoundary = getActiveSiteBoundary(siteZones);
    const focusZones = activeBoundary
      ? [{ coordinates: activeBoundary.coordinates as [number, number][] }]
      : [];
    const renderZones = focusZones.length > 0
      ? [...focusZones, ...siteZones.map(zone => ({ ...zone, coordinates: zone.coordinates as [number, number][] }))]
      : siteZones.map(zone => ({ ...zone, coordinates: zone.coordinates as [number, number][] }));
    queuedAutoFrameProjectKeyRef.current = frameKey;
    void requestProjectFrame(renderZones, 'auto').then((framed) => {
      if (queuedAutoFrameProjectKeyRef.current !== frameKey) return;
      if (framed && !hasUserInteractedRef.current) {
        lastAutoFramedProjectKeyRef.current = frameKey;
      }
    });
  }, [
    globeControlsReady,
    isTerrainReady,
    projectZoneFocusKey,
    requestProjectFrame,
    sceneReady,
    siteZones,
  ]);

  useEffect(() => () => {
    projectFrameRequestGenerationRef.current += 1;
    queuedAutoFrameProjectKeyRef.current = null;
  }, []);

  // Display-ready may mean four coarse tiles; a detailed facade can arrive
  // much later. Observe actual visibility changes for this initial view only.
  useEffect(() => {
    if (!projectZoneFocusKey || !sceneReady || !isTerrainReady || !globeControlsReady
      || hasUserInteractedRef.current || !tilesRendererRef.current) return;
    const interactionGeneration = cameraInteractionGenerationRef.current;
    const stop = watchInitialProjectContext({
      source: tilesRendererRef.current as unknown as CoreTilesRenderer,
      isCancelled: () => hasUserInteractedRef.current || cameraInteractionGenerationRef.current !== interactionGeneration
        || initialContextCameraIsPaused(globeControlsRef.current),
      adjust: () => {
        const frame = initialFrameContextRef.current, camera = cameraRef.current, scene = sceneRef.current;
        if (!frame || !camera || !scene) return false;
        const position = findUnobstructedProjectFrame(camera, scene, frame.target, frame.up, frame.samples);
        if (!position) return false;
        applyCameraPose({ cameraPos: position, surfacePos: frame.target, normal: frame.up });
        return true;
      },
    });
    stopInitialContextWatchRef.current = stop;
    return () => { stop(); if (stopInitialContextWatchRef.current === stop) stopInitialContextWatchRef.current = null; };
  }, [projectZoneFocusKey, sceneReady, isTerrainReady, globeControlsReady, applyCameraPose]);

  // Drawing state â€” managed at DOM level
  const [drawingPoints, setDrawingPoints] = useState<number[][]>([]);
  const [publicRoadSnapEnabled, setPublicRoadSnapEnabled] = useState(true);
  const [skipStreetSnapping, setSkipStreetSnapping] = useState(false);
  const skipStreetSnappingRef = useRef(false);
  const publicRoadSnapSupported = supportsPublicRoadSuggestions(activeToolProperties ?? {});
  const publicRoadContext = usePublicRoadContext(getActiveSiteBoundary(allSiteZones),
    (activeSitePlannerTool === 'road' && publicRoadSnapEnabled && publicRoadSnapSupported)
      || Boolean(projectSurfaces?.some(s=>s.parking?.driveway?.source==='mapped')));
  useEffect(() => {
    if (activeSitePlannerTool !== 'road') { skipStreetSnappingRef.current = false; setSkipStreetSnapping(false); return; }
    const update = (event: KeyboardEvent) => { skipStreetSnappingRef.current = event.altKey; setSkipStreetSnapping(event.altKey); };
    const clear = () => { skipStreetSnappingRef.current = false; setSkipStreetSnapping(false); };
    window.addEventListener('keydown', update, true); window.addEventListener('keyup', update, true);
    window.addEventListener('blur', clear);
    return () => { window.removeEventListener('keydown', update, true); window.removeEventListener('keyup', update, true); window.removeEventListener('blur', clear); };
  }, [activeSitePlannerTool]);
  const [drawingPointHeights, setDrawingPointHeights] = useState<number[]>([]);
  const [centerNearStartVertex, setCenterNearStartVertex] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<number[][]>([]);
  const [measurePointHeights, setMeasurePointHeights] = useState<number[]>([]);
  const drawingPointsRef = useRef<number[][]>([]);
  const drawingPointHeightsRef = useRef<number[]>([]);
  const measurePointsRef = useRef<number[][]>([]);
  const measurePointHeightsRef = useRef<number[]>([]);
  const handleCanvasClickRef = useRef<((e: MouseEvent) => void) | null>(null);
  const handlePolicyClickRef = useRef<((e: MouseEvent) => boolean) | null>(null);
  const finishDrawingRef = useRef<(() => void) | null>(null);
  const cleanupCanvasListenersRef = useRef<(() => void) | null>(null);
  const attachCanvasListenersRef = useRef<(() => void) | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const direct3DContextLostRef = useRef(false);
  const ignoreNextCanvasClickRef = useRef(false);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const draggedSincePointerDownRef = useRef(false);

  // Sync ref
  useEffect(() => { drawingPointsRef.current = drawingPoints; }, [drawingPoints]);
  useEffect(() => { drawingPointHeightsRef.current = drawingPointHeights; }, [drawingPointHeights]);
  useEffect(() => { measurePointsRef.current = measurePoints; }, [measurePoints]);
  useEffect(() => { measurePointHeightsRef.current = measurePointHeights; }, [measurePointHeights]);

  const clearMeasurePoints = useCallback(() => {
    measurePointsRef.current = [];
    measurePointHeightsRef.current = [];
    setMeasurePoints([]);
    setMeasurePointHeights([]);
  }, []);

  // Clear drawing when tool changes
  useEffect(() => {
    setDrawingPoints([]);
    setDrawingPointHeights([]);
    setCenterNearStartVertex(false);
    drawingPointsRef.current = [];
    drawingPointHeightsRef.current = [];
  }, [activeSitePlannerTool]);

  useEffect(() => {
    if (!measureModeActive) {
      clearMeasurePoints();
    }
  }, [clearMeasurePoints, measureModeActive]);

  // Cursor styling based on mode
  useEffect(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    cvs.style.cursor = hasDrawingTool || measureModeActive ? 'crosshair' : '';
    return () => { cvs.style.cursor = ''; };
  }, [hasDrawingTool, measureModeActive]);

  const globeAIRenderViewport = useMemo<GlobeAIRenderViewport | null>(() => {
    if (!sceneReady || !canvasRef.current || !cameraRef.current) {
      return null;
    }

    const getViewportBounds = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        return fallbackRenderBounds;
      }

      const { width, height } = getCanvasViewportSize(canvas);
      const maxX = Math.max(width - 1, 0);
      const maxY = Math.max(height - 1, 0);
      const samplePoints: [number, number][] = [
        [0, 0],
        [width / 2, 0],
        [maxX, 0],
        [0, height / 2],
        [maxX, height / 2],
        [0, maxY],
        [width / 2, maxY],
        [maxX, maxY],
      ];
      const samples = samplePoints
        .map((point) => unprojectViewportPoint(point))
        .filter(
          (sample): sample is { lng: number; lat: number } => (
            Number.isFinite(sample.lng) && Number.isFinite(sample.lat)
          ),
        );

      if (samples.length < 2) {
        return fallbackRenderBounds;
      }

      let west = Infinity;
      let south = Infinity;
      let east = -Infinity;
      let north = -Infinity;

      for (const sample of samples) {
        west = Math.min(west, sample.lng);
        south = Math.min(south, sample.lat);
        east = Math.max(east, sample.lng);
        north = Math.max(north, sample.lat);
      }

      if (![west, south, east, north].every(Number.isFinite)) {
        return fallbackRenderBounds;
      }

      return { west, south, east, north };
    };

    return {
      getCanvas: () => canvasRef.current ?? document.createElement('canvas'),
      getBounds: () => {
        const bounds = getViewportBounds();
        return {
          getWest: () => bounds.west,
          getSouth: () => bounds.south,
          getEast: () => bounds.east,
          getNorth: () => bounds.north,
        };
      },
        getCenter: () => {
          const canvas = canvasRef.current;
          if (!canvas) {
            return { lng: focusLongitude, lat: focusLatitude };
          }

          const { width, height } = getCanvasViewportSize(canvas);
          return unprojectViewportPoint([width / 2, height / 2]);
        },
        getPitch: () => {
          const camera = cameraRef.current;
          if (!camera) {
            return pitchAngleRef.current;
          }

          const pitch = computePitchFromCamera(camera);
          return pitch ?? pitchAngleRef.current;
        },
        getBearing: () => {
          const canvas = canvasRef.current;
          const camera = cameraRef.current;
          if (!canvas || !camera) {
            return preferredView?.cameraPosition?.bearing ?? 0;
        }

        const { width, height } = getCanvasViewportSize(canvas);
        const center = unprojectViewportPoint([width / 2, height / 2]);
        const bearing = computeBearingFromCamera(
          center.lat,
          center.lng,
          camera.position,
          terrainElevationRef.current,
        );
        return bearing ?? preferredView?.cameraPosition?.bearing ?? 0;
      },
      project: projectLngLatToViewport,
      unproject: unprojectViewportPoint,
      getLayer: () => null,
      setLayoutProperty: () => undefined,
      setZoneOverlaysVisible: (visible: boolean) => setZoneOverlaysVisible(visible),
    };
  }, [
    fallbackRenderBounds,
    focusLatitude,
    focusLongitude,
    getCanvasViewportSize,
    preferredView?.cameraPosition?.bearing,
    projectLngLatToViewport,
    sceneReady,
    unprojectViewportPoint,
  ]);

  const waitForCurrentTiles = useCallback(
    (signal?:AbortSignal) => waitForCaptureTileReadiness(tilesRendererRef.current,{signal}),
    [],
  );

  const captureInputs = useRef<unknown>(null);
  captureInputs.current = [allSiteZones, buildings, projectBenches, projectTrees, projectProps, projectSurfaces];
  const captureRevision = useCallback(() => JSON.stringify(captureInputs.current), []);

  const withLiveMedia = useCallback(async <T,>(
    capture: (view: LiveMediaView) => Promise<T>, signal?: AbortSignal,
  ): Promise<T> => {
    signal?.throwIfAborted();
    if (mediaInProgress.current) throw new Direct3DCaptureError('busy', 'A media capture is already in progress.');
    if (hasLocalDraftsRef.current) throw new Direct3DCaptureError('capture_failed', 'Save or discard local drawings before capturing your plan.');
    const scene = sceneRef.current, renderer = rendererRef.current, camera = cameraRef.current, canvas = canvasRef.current;
    if (!scene || !renderer || !camera || !canvas?.isConnected || renderer.getContext().isContextLost()) {
      throw new Direct3DCaptureError('context_lost', 'Wait for the 3D globe to finish loading, then capture again.');
    }
    const context = contextPresentationRef.current;
    const problem = contextPilotCaptureProblem(context.provider, context.requested);
    if (problem) throw new Direct3DCaptureError('capture_failed', problem);

    const overlays = referenceOverlayGroup.current;
    const overlaysVisible = overlays?.visible;
    const controls = globeControlsRef.current;
    const controlsEnabled = controls?.enabled;
    mediaInProgress.current = true;
    if (controls) controls.enabled = false;
    if (overlays) overlays.visible = false;
    setCaptureOverlaysHidden(true);
    const checkEditor = () => {
      signal?.throwIfAborted();
      if (sceneRef.current !== scene || rendererRef.current !== renderer || cameraRef.current !== camera
        || !canvas.isConnected || renderer.getContext().isContextLost()) {
        throw new Direct3DCaptureError('capture_failed', 'The 3D map changed. Wait for it to finish loading and try again.');
      }
    };
    try {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      checkEditor();
      const result = await capture({ scene, renderer, camera, canvas, checkEditor });
      checkEditor();
      return result;
    } finally {
      if (overlays && overlaysVisible !== undefined) overlays.visible = overlaysVisible;
      if (controls && controls === globeControlsRef.current && controlsEnabled !== undefined) controls.enabled = controlsEnabled;
      setCaptureOverlaysHidden(false);
      mediaInProgress.current = false;
    }
  }, []);

  const waitForMediaGround = useCallback(async (scene: THREE.Scene, signal?: AbortSignal) => {
    const deadline = performance.now() + 45_000;
    const buildingProblem = () => authoredBuildingCaptureProblem(scene, captureBuildingsRef.current, buildingGroundingIssuesRef.current);
    for (;;) {
      signal?.throwIfAborted();
      const waiting = sharedGroundRef.current.status === 'sampling' || parkAlignmentRef.current.pending
        || streetGroundCaptureStatus(scene) === 'sampling' || buildingProblem();
      if (!waiting || performance.now() >= deadline) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (parkAlignmentRef.current.pending || terrainZonesRef.current.some(zone => zone.properties?.park_terrain && !readParkTerrain(zone))) {
      throw new Error('Park alignment is still updating. Try again once the ground finishes aligning.');
    }
    const snapshot = captureSharedGround(sharedGroundRef.current);
    const problem = buildingProblem();
    if (problem) throw new Direct3DCaptureError('capture_failed', problem);
    assertSiteLandscapeReady(scene);
    assertPublicRealmTrialsReady(scene);
    assertStreetGroundReady(scene);
    await waitForNativeParksReady(scene, terrainZonesRef.current);
    await waitForNativeStreetsReady(scene, terrainZonesRef.current);
    signal?.throwIfAborted();
    assertSharedGroundUnchanged(snapshot, sharedGroundRef.current);
    return snapshot;
  }, []);

  const designShadows = useDesignShadowScene(() => ({
    shadowStudy, shadowHoursView, allSiteZones, studyHeight: preparedSiteTerrainHeight ?? modelDatum,
    preparedStudyGround: preparedSiteTerrainHeight !== null,
    focusLongitude, focusLatitude, sceneReady, sceneRef, rendererRef, cameraRef, canvasRef, tilesRendererRef,
    sharedGroundRef, pitchAngleRef, hasLocalDraftsRef, captureRevision, waitForMediaGround, withLiveMedia,
  }));
  const captureShadowStudy = designShadows?.captureShadowStudy;
  const calculateShadowHours = designShadows?.calculateShadowHours;
  const lightBeauty = designShadows?.lightBeauty;
  const shadowGroundLabel = designShadows?.groundLabel;
  const shadowGroundReady = designShadows?.groundReady;

  const captureLiveFrame = useCallback(async (
    { scene, renderer, checkEditor }: LiveMediaView,
    camera: THREE.Camera,
    sharedGroundSnapshot: Awaited<ReturnType<typeof waitForMediaGround>>,
    options: Direct3DCaptureOptions,
  ) => {
    checkEditor();
    const revision = captureRevision();
    const access = parkAccessSnapshotRef.current;
    const time = import.meta.env.VITE_SHADOW_STUDY === '1' ? options.designShadowTime : undefined;
    if (time && !lightBeauty) throw new Direct3DCaptureError('capture_failed', 'Design shadows are unavailable.');
    const capture = await captureDirect3DScene(renderer, scene, camera, { maxMaskCoverage: 1, ...options },
      time && lightBeauty ? draw => lightBeauty(scene, renderer, time, draw) : undefined);
    if (revision !== captureRevision() || access.sourceSignature !== parkAccessSnapshotRef.current.sourceSignature) {
      throw new Direct3DCaptureError('capture_failed', 'The design changed during capture. Capture the view again.');
    }
    assertNativeParksReady(scene, terrainZonesRef.current);
    assertNativeStreetsReady(scene, terrainZonesRef.current);
    assertSharedGroundUnchanged(sharedGroundSnapshot, sharedGroundRef.current);
    return { ...capture, sharedGroundSnapshot, ...(access.parks.length && access.sources.length <= 256
      ? { parkAccessSnapshot: structuredClone(access) } : {}) };
  }, [captureRevision, lightBeauty]);

  const captureDirect3D = useCallback(async (options: {
    signal?: AbortSignal;
    landscapeBoundary?: number[][];
    skipTileWait?: boolean;
    includeGeometryPasses?: boolean;
    maxLongEdge?: number;
    lockViewport?: boolean;
    videoSource?: boolean;
    designShadowTime?: StudyTime;
  } = {}): Promise<Direct3DCaptureBundle> => {
    const cameraAtClick = cameraRef.current?.clone();
    const width = canvasRef.current?.width, height = canvasRef.current?.height;
    if (options.videoSource) videoSource.current = null;
    return withLiveMedia(async (view) => {
      const { scene, camera, canvas } = view;
      const restoreCamera = options.landscapeBoundary
        ? frameLandscapeContext(camera, options.landscapeBoundary, terrainElevationRef.current, globeControlsRef.current) : null;
      try {
        if (!options.skipTileWait && !await waitForCurrentTiles(options.signal)) {
          throw new Direct3DCaptureError('capture_failed', 'The surrounding 3D tiles did not settle in time. Hold the camera still and try again.');
        }
        const sharedGroundSnapshot = await waitForMediaGround(scene, options.signal);
        if (options.lockViewport && (width !== canvas.width || height !== canvas.height)) {
          throw new Direct3DCaptureError('capture_failed', 'The image frame changed size. Capture the current view again.');
        }
        const sourceCamera = options.landscapeBoundary ? camera : cameraAtClick ?? camera;
        const captured = await captureLiveFrame(view, sourceCamera, sharedGroundSnapshot, {
          includeGeometryPasses: options.includeGeometryPasses,
          maxLongEdge: options.maxLongEdge,
          ...(import.meta.env.VITE_SHADOW_STUDY === '1' ? { designShadowTime: options.designShadowTime } : {}),
          requireGroundCoverage: !options.landscapeBoundary && pitchAngleRef.current <= 50,
        });
        if (options.videoSource) videoSource.current = {
          camera: sourceCamera.clone(), aspect: canvas.width / canvas.height, revision: captureRevision(),
        };
        return captured;
      } finally {
        restoreCamera?.();
      }
    }, options.signal);
  }, [captureLiveFrame, captureRevision, waitForCurrentTiles, waitForMediaGround, withLiveMedia]);

  const captureStreetDirect3D = useCallback((
    options: Direct3DCaptureOptions = {}, captureCamera?: THREE.Camera,
  ): Promise<Direct3DCaptureBundle> => withLiveMedia(async (view) => {
    const { scene, camera } = view;
    const editorCamera = camera.clone();
    try {
      if (captureCamera) {
        camera.copy(captureCamera);
        camera.updateMatrixWorld(true);
      }
      setStreetRenderProfileActive(true);
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      // An eye-level camera exposes a deeper tile frustum than the aerial editor.
      if (!await waitForCaptureTileReadiness(tilesRendererRef.current, { timeoutMs: 35_000 })) {
        throw new Direct3DCaptureError('capture_failed', 'Wait for the surrounding street context to load, then try again.');
      }
      const sharedGroundSnapshot = await waitForMediaGround(scene);
      return await captureLiveFrame(view, camera, sharedGroundSnapshot, {
        ...options, minMaskCoverage: 0,
        includeGeometryPasses: options.includeGeometryPasses ?? true,
      });
    } finally {
      camera.copy(editorCamera);
      camera.updateMatrixWorld(true);
      setStreetRenderProfileActive(false);
    }
  }), [captureLiveFrame, waitForMediaGround, withLiveMedia]);

  const captureBeforeAfter = useCallback((signal: AbortSignal) => {
    if (import.meta.env.VITE_BEFORE_AFTER !== '1') return Promise.reject(new Error('Comparison is unavailable.'));
    const sourceCamera = cameraRef.current?.clone();
    const width = canvasRef.current?.width, height = canvasRef.current?.height;
    return withLiveMedia(async ({ scene, renderer, camera, canvas, checkEditor }) => {
      const tiles = tilesRendererRef.current;
      if (!await waitForCaptureTileReadiness(tiles, { signal, timeoutMs: 25_000 })) {
        throw new Error('Wait for the surrounding 3D map to load, then try again.');
      }
      const ground = await waitForMediaGround(scene, signal);
      checkEditor();
      if (canvas.width !== width || canvas.height !== height || tiles !== tilesRendererRef.current) {
        throw new Error('The view changed. Capture the comparison again.');
      }
      const view = sourceCamera ?? camera;
      const requireGround = pitchAngleRef.current <= 50;
      assertSharedGroundUnchanged(ground, sharedGroundRef.current);
      const proposed = captureEditorFrame(renderer, scene, view, requireGround);
      const existing = withUnmaskedSpatialTiles(tiles?.group, () =>
        captureEditorFrame(renderer, scene, view, requireGround, true));
      return { existing, proposed };
    }, signal);
  }, [waitForMediaGround, withLiveMedia]);

  const captureVideoRouteControls = useCallback((request: VideoRouteCaptureRequest): Promise<VideoRouteCaptureResult> => (
    withLiveMedia(async ({ scene, renderer, camera, canvas, checkEditor }) => {
    const source = videoSource.current;
    if (!source || source.revision !== captureRevision()) {
      throw new Error('Capture the current site view again before previewing this route.');
    }
    const editorCamera = camera.clone();
    camera.copy(source.camera);
    camera.updateMatrixWorld(true);
    try {
        const renderProfile = videoRenderQualityProfile(request.renderQuality);
        validateVideoRenderProfile(renderProfile, renderer.capabilities.maxTextureSize);
        const originalRendererSize = renderer.getSize(new THREE.Vector2());
        const originalPixelRatio = renderer.getPixelRatio();
        const originalDrawingBufferSize = renderer.getDrawingBufferSize(new THREE.Vector2());

        const sampledRoute = resampleVideoRoute(request.routePoints, request.keyframeCount ?? 6);
        const sourceAspect = source.aspect;
        const streetWalkby = request.cameraMotion === 'street_walkby';
        const detailFlythrough = request.cameraMotion === 'detail_flythrough';
        const bicycleRide = request.cameraMotion === 'bicycle_ride';
        const peopleFollow = request.cameraMotion === 'people_follow';
        const followedPerson = peopleFollow ? projectProps?.find(prop => Boolean(detailAsset(prop.variant).people)) : undefined;
        const followedFocus = peopleFollow && followedPerson ? beginPeopleCapture(scene, true).focus(followedPerson.id) : null;
        if (peopleFollow && !followedFocus) throw new Error('Place an animated person from Add details → People before following them.');
        const followedHeading = followedPerson ? new THREE.Vector3(0, 0, 1).transformDirection(
          WGS84_ELLIPSOID.getEastNorthUpFrame(followedPerson.lat * DEG_TO_RAD, followedPerson.lng * DEG_TO_RAD, 0, new THREE.Matrix4())
            .multiply(new THREE.Matrix4().makeRotationZ(followedPerson.angle * DEG_TO_RAD))
            .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))) : null;
        const nearFieldRoute = streetWalkby || detailFlythrough || bicycleRide || peopleFollow;
        let routeSurfacePoints: THREE.Vector3[];
        let nearFieldTerrainHeight: number | null = null;
        if (peopleFollow && followedFocus && followedHeading) {
          // Subject framing is independent of the globe view and drawn route.
          routeSurfacePoints = [followedFocus.clone(), followedFocus.clone().add(followedHeading)];
        } else {
          // The user draws against the captured aerial frame, so resolve every
          // point against that exact scene projection before switching to the
          // pedestrian lens. This anchors a street route to real road/sidewalk
          // elevations instead of an artificial plane beneath the aerial camera.
          const projectRoute = (points: typeof sampledRoute) => points.map((point) => {
            const ndc = normalizedVideoPointToNdc(point, sourceAspect);
            const hit = raycastSurfacePoint(ndc.x, ndc.y);
            if (!hit) throw new Error('Part of the drawn route does not intersect the visible 3D city. Draw the route over the ground or buildings.');
            return { ...hit, height: authoredCameraGround(terrainZonesRef.current, hit.lngLat[0], hit.lngLat[1], hit.height) };
          });
          const insideZone = (zone:SiteZone,lngLat:[number,number]) => {
            if(zone.coordinates.length<3)return false;
            const ring=[...zone.coordinates,zone.coordinates[0]];
            return booleanPointInPolygon(turfPoint(lngLat),turfPolygon([ring]));
          };
          let routeHits: ReturnType<typeof projectRoute> | undefined;
          if(streetWalkby&&request.automaticRoute){
            const zones=terrainZonesRef.current, boundaries=zones.filter(zone=>zone.zone_type==='site_boundary');
            for(const candidate of automaticStreetRouteCandidates(resampleVideoRoute(request.routePoints,24))){
              try{
                const hits=projectRoute(candidate);
                if(hits.every(hit=>(!boundaries.length||boundaries.some(zone=>insideZone(zone,hit.lngLat)))
                  &&!zones.some(zone=>resolveCommunity3DKind(zone)==='building'&&insideZone(zone,hit.lngLat)))){routeHits=hits;break;}
              }catch{/* Try the next nearby corridor without moving the camera. */}
            }
            if(!routeHits)throw new Error('No clear automatic walking route was found. Open Advanced and draw a short route on an open street or path. No credits were used.');
          }else routeHits=projectRoute(sampledRoute);
          nearFieldTerrainHeight = nearFieldRoute
            ? stableNearFieldTerrainHeight(routeHits.map((hit) => hit.height))
            : null;
          routeSurfacePoints = routeHits.map((hit) => {
            const world = new THREE.Vector3();
            WGS84_ELLIPSOID.getCartographicToPosition(
              hit.lngLat[1] * DEG_TO_RAD,
              hit.lngLat[0] * DEG_TO_RAD,
              videoRouteSurfaceHeight(
                hit.height,
                nearFieldTerrainHeight ?? hit.height,
                request.cameraMotion,
              ),
              world,
            );
            return world;
          });
        }
        let pathCurve = new THREE.CatmullRomCurve3(routeSurfacePoints, false, 'centripetal');
        if (streetWalkby && request.automaticRoute) {
          const [start, end] = automaticStreetRouteRange(pathCurve.getLength(), request.durationSeconds);
          const sourceCurve = pathCurve;
          pathCurve = new THREE.CatmullRomCurve3(
            Array.from({length:6},(_,index)=>sourceCurve.getPointAt(start+(end-start)*index/5)), false, 'centripetal');
        }
        const routeDistanceMeters = pathCurve.getLength();
        // Validate before changing lens/renderer state so a too-long ride leaves
        // the student's camera intact and starts no expensive frame capture.
        if (bicycleRide) assertBicycleRouteLength(routeDistanceMeters, request.durationSeconds);
        const centerHit = peopleFollow && followedPerson
          ? { lngLat: [followedPerson.lng, followedPerson.lat] as [number, number], height: 0 }
          : raycastSurfacePoint(0, 0);
        if (!centerHit) {
          throw new Error('The center of the captured view does not intersect the city. Reframe the site and try again.');
        }
        const streetUp = geographicStreetUp(centerHit.lngLat[1], centerHit.lngLat[0]);
        const centerWorld = new THREE.Vector3();
        WGS84_ELLIPSOID.getCartographicToPosition(
          centerHit.lngLat[1] * DEG_TO_RAD,
          centerHit.lngLat[0] * DEG_TO_RAD,
          videoRouteSurfaceHeight(
            authoredCameraGround(terrainZonesRef.current, centerHit.lngLat[0], centerHit.lngLat[1], centerHit.height),
            nearFieldTerrainHeight ?? centerHit.height,
            request.cameraMotion,
          ),
          centerWorld,
        );
        if (peopleFollow && followedFocus) centerWorld.copy(followedFocus);
        if (nearFieldRoute) applyStreetCameraProjection(camera);
        applyVideoFrameProjection(camera, sourceAspect);
        const cameraOffset = nearFieldRoute
          ? new THREE.Vector3()
          : camera.position.clone().sub(centerWorld);
        const controls = globeControlsRef.current;
        const controlsTarget = controls?.controls ?? controls;
        const originalPivot = controls?.pivotPoint?.clone?.() as THREE.Vector3 | undefined;
        const previousControlsEnabled = controlsTarget && 'enabled' in controlsTarget
          ? Boolean(controlsTarget.enabled)
          : null;
        const fadePlugin = tilesFadePluginRef.current;
        const previousFadeDuration = fadePlugin?.fadeDuration ?? null;
        const unloadPlugin = unloadTilesPluginRef.current;
        const previousUnloadDelay = unloadPlugin?.delay ?? null;
        const tileRenderer = tilesRendererRef.current;
        const previousTileErrorTarget = tileRenderer?.errorTarget ?? null;
        const previousLoadSiblings = tileRenderer?.loadSiblings ?? null;
        const tileCache = tileRenderer?.lruCache;
        const previousTileCache = tileCache ? {
          minSize: tileCache.minSize,
          maxSize: tileCache.maxSize,
          minBytesSize: tileCache.minBytesSize,
          maxBytesSize: tileCache.maxBytesSize,
        } : null;
        let restoreTextureAnisotropy: (() => void) | null = null;
        let releaseTileQueueHold: (() => void) | null = null;
        let streetRenderReadiness: VideoRouteCaptureResult['streetRenderReadiness'];
        let peopleCapture: ReturnType<typeof beginPeopleCapture> | undefined;
        const waitForRouteContext = () => request.renderQuality === 'high'
          ? waitForVisibleTileCoverage(tileRenderer, {
              stableMs: 750,
              timeoutMs: 45_000,
              signal:request.signal,
            })
          : waitForCurrentTiles(request.signal);

        const applyRoutePose = (progress: number) => {
          if (peopleFollow) {
            const focus = peopleCapture?.focus(followedPerson?.id);
            if (!focus || !followedHeading) throw new Error('The followed person changed. Prepare the preview again.');
            applyPeopleFollowPose(camera, focus, streetUp, followedHeading, followedPerson?.people_action);
            return;
          }
          if (bicycleRide) {
            applyStreetRoutePose(camera, pathCurve, progress, streetUp, BICYCLE_CAMERA_HEIGHT_METERS);
            return;
          }
          if (streetWalkby) {
            applyStreetRoutePose(camera, pathCurve, progress, streetUp);
            return;
          }
          if (detailFlythrough) {
            applyStreetRoutePose(camera, pathCurve, progress, streetUp, 6);
            return;
          }
          const target = pathCurve.getPointAt(Math.max(0, Math.min(1, progress)));
          camera.position.copy(target).add(cameraOffset);
          camera.up.copy(source.camera.up);
          camera.lookAt(target);
          camera.updateMatrixWorld(true);
          if (controls?.pivotPoint) controls.pivotPoint.copy(target);
        };
        const twoFrames = async () => {
          await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
          request.signal?.throwIfAborted();
        };

        try {
          if (previousControlsEnabled !== null) controlsTarget.enabled = false;
          // Capture one frozen tile selection without cross-fades. This applies to
          // both drone and street routes so context buildings cannot dissolve
          // between the indexed source frames.
          if (fadePlugin) fadePlugin.fadeDuration = 0;
          if (unloadPlugin) unloadPlugin.delay = renderProfile.tileHoldMilliseconds;
          if (tileRenderer && renderProfile.tileErrorTarget !== null) {
            tileRenderer.errorTarget = Math.min(
              tileRenderer.errorTarget ?? renderProfile.tileErrorTarget,
              renderProfile.tileErrorTarget,
            );
            tileRenderer.loadSiblings = true;
          }
          if (tileCache && request.renderQuality === 'high') {
            // Keep the bounded 80 m route resident through both passes. These
            // limits are restored immediately after capture; the Unload plugin's
            // delay prevents GPU disposal while the camera revisits warm views.
            tileCache.minSize = Math.max(tileCache.minSize, 8_000);
            tileCache.maxSize = Math.max(tileCache.maxSize, 12_000);
            tileCache.minBytesSize = Math.max(tileCache.minBytesSize, 0.45 * 1024 ** 3);
            tileCache.maxBytesSize = Math.max(tileCache.maxBytesSize, 0.65 * 1024 ** 3);
          }
          renderer.setPixelRatio(1);
          renderer.setSize(renderProfile.renderWidth, renderProfile.renderHeight, false);
          tileRenderer?.setResolution?.(
            camera,
            renderProfile.renderWidth,
            renderProfile.renderHeight,
          );
          if (renderProfile.maximumTextureAnisotropy) {
            restoreTextureAnisotropy = applyCaptureTextureAnisotropy(
              scene,
              renderer.capabilities.getMaxAnisotropy(),
            );
          }
          if (nearFieldRoute) {
            setStreetRenderProfileActive(true);
          }
          await twoFrames();

          // High Quality is a true two-pass render. The dry traversal visits every
          // final camera pose and waits for a stable tile window at 25 distributed
          // views before any encoded frame is produced.
          peopleCapture = beginPeopleCapture(scene, Boolean(request.animatePeople));
          const warmupFrames = buildVideoWarmupFrames(renderProfile, request.durationSeconds);
          if (request.renderQuality === 'high') {
            for (const warmup of warmupFrames) {
              request.signal?.throwIfAborted();
              if (warmup.index % 8 === 0) request.onProgress?.('loading', warmup.index, warmupFrames.length);
              peopleCapture.pose(warmup.index / 24);
              applyRoutePose(videoMotionProgress(warmup.progress, request.cameraMotion));
              await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
              if (warmup.settleTiles) {
                const settled = await waitForRouteContext();
                if (!settled) {
                  throw new Error(
                    `Google tiles stalled at frame ${warmup.index + 1}. Shorten the route or choose Draft quality.`,
                  );
                }
              }
            }
            // The entire path is now resident in the enlarged cache. Stop new
            // downloads and parses before source capture so no Google building can
            // switch LOD halfway through the video. The original queue state is
            // restored in the finally block.
            releaseTileQueueHold = holdTileQueueUpdates(tileRenderer);
            await twoFrames();
            const frozenContextReady = await waitForVisibleTileCoverage(tileRenderer,{signal:request.signal});
            if (!frozenContextReady) {
              throw new Error('Google tiles could not be held for capture. Try a shorter route.');
            }
          }

          const routeGroundSnapshot = await waitForMediaGround(scene, request.signal);
          const keyframesBase64: string[] = [];
          const geometryCheckpoints: NonNullable<VideoRouteCaptureResult['geometryCheckpoints']> = [];
          for (let index = 0; index < sampledRoute.length; index += 1) {
            checkEditor();
            request.onProgress?.('checking', index, sampledRoute.length);
            peopleCapture.pose(index / (sampledRoute.length - 1) * (request.durationSeconds - 1 / 24));
            applyRoutePose(videoMotionProgress(index / (sampledRoute.length - 1), request.cameraMotion));
            await twoFrames();
            const settled = await waitForRouteContext();
            if (!settled) {
              throw new Error(`The surrounding Google context did not settle at route view ${index + 1}. Try a shorter path.`);
            }
            await waitForMediaGround(scene, request.signal);
            assertSharedGroundUnchanged(routeGroundSnapshot, sharedGroundRef.current);
            assertStreetGroundReady(scene);
            peopleCapture.pose(index / (sampledRoute.length - 1) * (request.durationSeconds - 1 / 24));
            applyRoutePose(videoMotionProgress(index / (sampledRoute.length - 1), request.cameraMotion));
            // Near-field source creation needs a trustworthy beauty checkpoint,
            // not a full semantic/instance pass at every pose. The latter is a
            // metadata product and can fail when a close facade fills the frame;
            // it must never prevent the deterministic route video from rendering.
            const capture = nearFieldRoute
              ? null
              : await captureDirect3DScene(renderer, scene, camera, {
                  includeGeometryPasses: request.renderQuality === 'high',
                  maxMaskCoverage: 1,
                });
            if (capture) {
              keyframesBase64.push(capture.beautyImageBase64);
              if (
                capture.depthImageBase64
                && capture.normalImageBase64
                && capture.materialIdImageBase64
                && capture.materialIdManifest
              ) {
                geometryCheckpoints.push({
                  progress: index / (sampledRoute.length - 1),
                  beautyImageBase64: capture.beautyImageBase64,
                  classIdImageBase64: capture.classIdImageBase64,
                  classIdManifest: capture.classIdManifest,
                  instanceIdImageBase64: capture.instanceIdImageBase64,
                  instanceIdManifest: capture.instanceIdManifest,
                  depthImageBase64: capture.depthImageBase64,
                  normalImageBase64: capture.normalImageBase64,
                  materialIdImageBase64: capture.materialIdImageBase64,
                  materialIdManifest: capture.materialIdManifest,
                  camera: capture.camera,
                });
              }
            } else {
              renderer.setRenderTarget(null);
              renderer.render(scene, camera);
              const beautyImageBase64 = canvas.toDataURL('image/png');
              if (beautyImageBase64.length < 1_024) {
                throw new Error(`The authored route frame ${index + 1} could not be captured.`);
              }
              keyframesBase64.push(beautyImageBase64);
            }
          }
          if (nearFieldRoute) streetRenderReadiness = inspectStreetRenderReadiness(scene);

          // Render a dedicated 16:9, fixed-timestep frame sequence so local output
          // and provider previews share the same crop, camera poses, and timing.
          const previewCanvas = document.createElement('canvas');
          previewCanvas.width = renderProfile.outputWidth;
          previewCanvas.height = renderProfile.outputHeight;
          const previewContext = previewCanvas.getContext('2d');
          if (!previewContext) throw new Error('The browser could not prepare the route preview canvas.');
          const drawPreviewFrame = () => {
            const sourceWidth = canvas.width;
            const sourceHeight = canvas.height;
            const { sx, sy, sw, sh } = getCenterCropRect(
              sourceWidth,
              sourceHeight,
              previewCanvas.width,
              previewCanvas.height,
            );
            previewContext.drawImage(canvas, sx, sy, sw, sh, 0, 0, previewCanvas.width, previewCanvas.height);
          };

          const cpuSubmissionMs: number[] = [];
          const previewCapture = await captureDeterministicVideo({
            signal:request.signal,
            canvas: previewCanvas,
            durationSeconds: request.durationSeconds,
            bitrate: renderProfile.bitrate,
            renderFrame: async (frame) => {
              if (frame.index % 8 === 0) request.onProgress?.('rendering', frame.index, request.durationSeconds * 24);
              await renderPeopleCaptureFrame(peopleCapture!, frame.timestampMicroseconds / 1_000_000,
                () => applyRoutePose(videoMotionProgress(frame.progress, request.cameraMotion)),
                () => new Promise<void>(resolve => requestAnimationFrame(() => resolve())),
                () => {
                  assertSharedGroundUnchanged(routeGroundSnapshot, sharedGroundRef.current);
                  assertStreetGroundReady(scene);
                  renderer.setRenderTarget(null);
                  const renderStarted = performance.now();
                  renderer.render(scene, camera);
                  cpuSubmissionMs.push(performance.now() - renderStarted);
                  drawPreviewFrame();
                });
            },
          });
          if (source.revision !== captureRevision()) {
            throw new Direct3DCaptureError('capture_failed', 'The design changed during capture. Capture the route again.');
          }
          const previewBlob = previewCapture.blob;
          const orderedSubmissionMs = cpuSubmissionMs.sort((a, b) => a - b);
          const previewVideoBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('The route preview could not be encoded.'));
            reader.readAsDataURL(previewBlob);
          });
          return {
            peopleCaptureCount: peopleCapture.count,
            renderStats: { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
              geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
              cpuSubmissionMedianMs: orderedSubmissionMs[Math.floor(orderedSubmissionMs.length * .5)] ?? 0,
              cpuSubmissionP95Ms: orderedSubmissionMs[Math.min(orderedSubmissionMs.length - 1, Math.floor(orderedSubmissionMs.length * .95))] ?? 0 },
            keyframesBase64,
            previewVideoBase64,
            previewVideoMimeType: previewBlob.type,
            routeProfile: { distanceMeters: routeDistanceMeters, averageSpeedMps: routeDistanceMeters / request.durationSeconds,
              ...(bicycleRide || peopleFollow ? {eyeHeightMeters: BICYCLE_CAMERA_HEIGHT_METERS} : streetWalkby ? {eyeHeightMeters: 1.7} : detailFlythrough ? {eyeHeightMeters: 6} : {}) },
            geometryCheckpoints,
            previewCaptureProfile: {
              encoder: previewCapture.encoder,
              frameCount: previewCapture.frameCount,
              fps: previewCapture.fps,
              width: previewCapture.width,
              height: previewCapture.height,
              renderWidth: renderProfile.renderWidth,
              renderHeight: renderProfile.renderHeight,
              tileWarmupFrameCount: warmupFrames.length,
              tileSetHeld: Boolean(unloadPlugin),
              fixedTimestep: true,
            },
            geometryPassProfile: videoGeometryPassProfile(geometryCheckpoints, previewCapture.frameCount),
            streetRenderReadiness,
          };
        } finally {
          releaseTileQueueHold?.();
          restoreTextureAnisotropy?.();
          camera.copy(editorCamera);
          camera.updateMatrixWorld(true);
          renderer.setRenderTarget(null);
          renderer.setPixelRatio(originalPixelRatio);
          renderer.setSize(originalRendererSize.x, originalRendererSize.y, false);
          tileRenderer?.setResolution?.(
            camera,
            originalDrawingBufferSize.x,
            originalDrawingBufferSize.y,
          );
          if (tileRenderer && previousTileErrorTarget !== null) {
            tileRenderer.errorTarget = previousTileErrorTarget;
          }
          if (tileRenderer && previousLoadSiblings !== null) {
            tileRenderer.loadSiblings = previousLoadSiblings;
          }
          if (tileCache && previousTileCache) {
            tileCache.minSize = previousTileCache.minSize;
            tileCache.maxSize = previousTileCache.maxSize;
            tileCache.minBytesSize = previousTileCache.minBytesSize;
            tileCache.maxBytesSize = previousTileCache.maxBytesSize;
          }
          if (unloadPlugin && previousUnloadDelay !== null) {
            unloadPlugin.delay = previousUnloadDelay;
          }
          if (controls?.pivotPoint && originalPivot) controls.pivotPoint.copy(originalPivot);
          if (previousControlsEnabled !== null) controlsTarget.enabled = previousControlsEnabled;
          controls?.update?.();
          setStreetRenderProfileActive(false);
          if (fadePlugin && previousFadeDuration !== null) fadePlugin.fadeDuration = previousFadeDuration;
          peopleCapture?.restore();
        }
    } finally {
      camera.copy(editorCamera);
      camera.updateMatrixWorld(true);
    }
  }, request.signal)), [captureRevision, projectProps, raycastSurfacePoint, waitForCurrentTiles, waitForMediaGround, withLiveMedia]);

  const exploreSource = useRef<() => import('@/features/presentationStudy/Explore360').ExploreSession | null>(() => null);
  exploreSource.current = () => {
    if (!rendererRef.current || !sceneRef.current) return null;
    return {
      scene: sceneRef.current, renderer: rendererRef.current,
      tiles: tilesRendererRef.current as import('3d-tiles-renderer').TilesRenderer | null,
      longitude: focusLongitude, latitude: focusLatitude,
      height: preparedSiteTerrainHeight ?? modelDatum, zones: allSiteZones,
      dropPin: () => { setWalkPickError(''); setWalkMode('pin'); },
    };
  };

  // Emit stable's {canvas, camera, terrainHeight} contract when all three refs
  // are populated. Gated on globeAIRenderViewport so we only fire once the
  // scene is ready (the viewport memo guards on sceneReady + both refs).
  useEffect(() => {
    if (!onGlobeReady || !globeAIRenderViewport) return;
    const canvas = canvasRef.current;
    const camera = cameraRef.current;
    if (!canvas || !camera) return;
    onGlobeReady({
      exploreSource: () => exploreSource.current(),
      clearBuildingSelection: () => setSelectedBuildingId(null),
      getMapCentre: globeAIRenderViewport.getCenter,
      canvas,
      camera,
      terrainHeight: terrainElevation,
      isSettled: isSceneSettled,
      isImageViewportReady: isInitialCameraApplied,
      waitForTilesSettled: waitForCurrentTiles,
      setBuildingModelsVisible,
      captureDirect3D,
      captureStreetDirect3D,
      captureVideoRouteControls,
      ...(import.meta.env.VITE_SHADOW_STUDY === '1' ? { captureShadowStudy, calculateShadowHours, shadowGroundLabel, shadowGroundReady } : {}),
      captureBeforeAfter: import.meta.env.VITE_BEFORE_AFTER === '1' ? captureBeforeAfter : undefined,
    });
    // Dev-only handle for e2e/console camera control (hidden browser pane
    // can't reach React state; see memory: e2e browser pane tricks).
    if (import.meta.env.DEV) {
      const dbg = ((window as unknown as Record<string, unknown>).__globeDebug ??= {});
      Object.assign(dbg as object, {
        canvas,
        camera,
        walkPose: () => walkPoseRef.current ? { ...walkPoseRef.current } : null,
        terrainHeight: terrainElevation,
        isSceneSettled,
        waitForTilesSettled: waitForCurrentTiles,
        captureDirect3D,
        sharedGround: sharedGroundState,
        groundingIssues: buildingGroundingIssues,
        streetGroundStatus: () => streetGroundCaptureStatus(sceneRef.current),
        renderInfo: () => {
          const info = rendererRef.current?.info;
          return info ? { render: { ...info.render }, memory: { ...info.memory } } : null;
        },
      });
    }
  }, [buildingGroundingIssues, calculateShadowHours, captureBeforeAfter, captureDirect3D, captureShadowStudy, captureStreetDirect3D, captureVideoRouteControls, globeAIRenderViewport, isInitialCameraApplied, isSceneSettled, onGlobeReady, shadowGroundLabel, shadowGroundReady, sharedGroundState, terrainElevation, waitForCurrentTiles]);

  // Prevent page scroll
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => { e.preventDefault(); };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof PointerEvent === 'undefined') return;

    const handlePointerDownCapture = (event: PointerEvent) => {
      if (isRedispatchingCtrlPointerRef.current || !shouldMirrorCtrlPointerAsShift(event)) {
        return;
      }

      const target = event.target;
      if (!(target instanceof EventTarget)) {
        return;
      }

      const mirroredEvent = new PointerEvent(event.type, {
        bubbles: true,
        cancelable: event.cancelable,
        composed: true,
        pointerId: event.pointerId,
        width: event.width,
        height: event.height,
        pressure: event.pressure,
        tangentialPressure: event.tangentialPressure,
        tiltX: event.tiltX,
        tiltY: event.tiltY,
        twist: event.twist,
        pointerType: event.pointerType,
        isPrimary: event.isPrimary,
        button: event.button,
        buttons: event.buttons,
        clientX: event.clientX,
        clientY: event.clientY,
        screenX: event.screenX,
        screenY: event.screenY,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: true,
      });

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();

      isRedispatchingCtrlPointerRef.current = true;
      try {
        target.dispatchEvent(mirroredEvent);
      } finally {
        isRedispatchingCtrlPointerRef.current = false;
      }
    };

    el.addEventListener('pointerdown', handlePointerDownCapture, { capture: true });
    return () => el.removeEventListener('pointerdown', handlePointerDownCapture, { capture: true });
  }, []);

  // Finish drawing
  const finishDrawing = useCallback(() => {
    // Keep the draft intact. The visible recovery action opens ground review;
    // repeated Enter/double-click attempts must not stack error toasts.
    if (streetPreparationProblem || showGroundReview) return;
    const sanitized = sanitizeCoords(drawingPointsRef.current);
    const pts = linear ? sanitized : normalizePolygonDrawing(sanitized);
    if (!activeSitePlannerTool || pts.length < minPointsForTool(activeSitePlannerTool)) return;
    const drawnTerrainElevation = getRepresentativeTerrainHeight(
      drawingPointHeightsRef.current,
      terrainElevation,
    );
    const zoneProperties = buildZoneCreateProperties(
      activeSitePlannerTool,
      activeToolProperties,
      drawnTerrainElevation,
    );

    let finalCoords: number[][];
    if (activeSitePlannerTool === 'road') {
      const road = streetDrawingGeometry(pts, zoneProperties, siteZones, {
        publicRoads: publicRoadSnapEnabled ? publicRoadContext.data : undefined, skipSnapping: skipStreetSnappingRef.current,
      });
      finalCoords = sanitizeCoords(road.coordinates);
      Object.assign(zoneProperties, road.properties);
    } else if (linear) {
      const width = (zoneProperties.width as number) || 10;
      const authored = zoneProperties.pick_place_street_section
        ? snapStreetEnds(pts, siteZones, undefined, width)
        : pts;
      const smoothed = smoothPolyline(authored);
      finalCoords = sanitizeCoords(bufferLineToPolygon(smoothed, width));
      if (zoneProperties.pick_place_street_section) {
        zoneProperties.plan_centerline = smoothed;
        zoneProperties.plan_route_controls = authored;
      }
    } else {
      finalCoords = [...pts];
    }

    if (finalCoords.length < 3) {
      console.warn('[Globe] Zone create skipped: not enough valid unique vertices', finalCoords.length);
      return;
    }

    if (onZoneCreated(finalCoords, activeSitePlannerTool, zoneProperties) === false) return;
    setDrawingPoints([]);
    setDrawingPointHeights([]);
    setCenterNearStartVertex(false);
    drawingPointsRef.current = [];
    drawingPointHeightsRef.current = [];
    if (isMobileDrawingViewport() || zoneProperties.pick_place_street_section || zoneProperties.pick_place_flexible_park) {
      setActiveSitePlannerTool(null);
    }
  }, [activeSitePlannerTool, activeToolProperties, linear, onZoneCreated, setActiveSitePlannerTool, terrainElevation, siteZones, publicRoadSnapEnabled, publicRoadContext.data, streetPreparationProblem, showGroundReview]);
  finishDrawingRef.current = finishDrawing;

  // Keyboard handler for drawing
  useEffect(() => {
    if (interactionPaused || showGroundReview) return;
    if (!hasDrawingTool) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.target as HTMLElement)?.isContentEditable) return;

      if (e.key === 'Enter' && drawingPointsRef.current.length > 0) {
        // Canvas clicks leave toolbar focus in place. Consume Enter so finishing
        // cannot also reopen Guide or toggle the active drawing tool off.
        e.preventDefault();
        e.stopImmediatePropagation();
        finishDrawing();
      }
      else if (e.key === 'Escape') {
        e.preventDefault();
        setDrawingPoints([]);
        setDrawingPointHeights([]);
        setCenterNearStartVertex(false);
        drawingPointsRef.current = [];
        drawingPointHeightsRef.current = [];
        if (isMobileDrawingViewport()) {
          setActiveSitePlannerTool(null);
        }
      }
      else if (
        (e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey)) &&
        drawingPointsRef.current.length > 0
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const newPts = drawingPointsRef.current.slice(0, -1);
        const newHeights = drawingPointHeightsRef.current.slice(0, -1);
        drawingPointsRef.current = newPts;
        drawingPointHeightsRef.current = newHeights;
        setDrawingPoints(newPts);
        setDrawingPointHeights(newHeights);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [finishDrawing, hasDrawingTool, interactionPaused, setActiveSitePlannerTool, showGroundReview]);

  // Keyboard handler for quick measuring
  useEffect(() => {
    if (interactionPaused) return;
    if (!measureModeActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        clearMeasurePoints();
        onMeasureModeChange?.(false);
      } else if (e.key === 'Backspace' && measurePointsRef.current.length > 0) {
        e.preventDefault();
        const newPts = measurePointsRef.current.slice(0, -1);
        const newHeights = measurePointHeightsRef.current.slice(0, -1);
        measurePointsRef.current = newPts;
        measurePointHeightsRef.current = newHeights;
        setMeasurePoints(newPts);
        setMeasurePointHeights(newHeights);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearMeasurePoints, interactionPaused, measureModeActive, onMeasureModeChange]);

  // Selection-mode keyboard shortcuts (delete, escape, copy/paste, zone nudging)
  useEffect(() => {
    if (interactionPaused) return;
    if (hasDrawingTool || measureModeActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      // Delete the selected generated 3D model, else the planning zone. Model
      // selection now co-selects its zone, so the model branch must win first —
      // Delete on a clicked model removes the model, never the zone under it.
      if (e.key === 'Delete' || (e.key === 'Backspace' && !e.metaKey && !e.ctrlKey)) {
        if (selectedBuildingId) {
          e.preventDefault();
          onBuildingDeleted?.(selectedBuildingId);
          setSelectedBuildingId(null);
        } else if (selectedZoneId) {
          e.preventDefault();
          _onZoneDeleted?.(selectedZoneId);
          onZoneSelected(null);
        }
        return;
      }

      // Escape â€” remove pegman or deselect zone
      if (e.key === 'Escape') {
        if (streetViewPegman?.position) {
          setStreetViewActive(false);
        } else if (referenceSelection || zoningInspection?.selected || policyMap?.selected || cityPolicyMaps?.selected) {
          setReferenceSelection(null);
          zoningInspection?.select(null);
          policyMap?.clearSelection();
          cityPolicyMaps?.clearSelection();
        } else if (selectedBuildingId) {
          setSelectedBuildingId(null);
        } else {
          onZoneSelected(null);
        }
        return;
      }

      // Arrow keys rotate street view pegman (when placed)
      if (streetViewPegman?.position) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setStreetViewAngle((streetViewPegman.angle - 45 + 360) % 360);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setStreetViewAngle((streetViewPegman.angle + 45) % 360);
          return;
        }
      }

      // Copy (Ctrl+C / Cmd+C)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (selectedZoneId && onCopyZone?.(selectedZoneId)) e.preventDefault();
        return;
      }

      // Paste (Ctrl+V / Cmd+V)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (canPasteZone) {
          e.preventDefault();
          onPasteZone?.();
        }
        return;
      }

      // Q/E rotate selected buildable zones around their centroid.
      const key = e.key.toLowerCase();
      if ((key === 'q' || key === 'e') && selectedZoneId) {
        const zone = siteZones.find(z => z.id === selectedZoneId);
        const coords = zone?.coordinates;
        if (zone && coords && coords.length >= 3 && isBuildingZoneType(zone.zone_type)) {
          e.preventDefault();
          markUserInteracted();
          const rotationDeg = key === 'e' ? 5 : -5;
          const newCoords = rotateCoordsAroundCentroid(
            coords,
            computeCentroid(coords),
            rotationDeg * DEG_TO_RAD,
          );
          onZoneUpdated(selectedZoneId, newCoords);
          return;
        }
      }

      // WASD / Arrow keys â€” nudge selected zone relative to the current view heading.
      const movement = getGlobeNavigationMovement(new Set([key]));
      if ((movement.forward !== 0 || movement.strafe !== 0) && selectedZoneId) {
        e.preventDefault();
        markUserInteracted();
        const zone = siteZones.find(z => z.id === selectedZoneId);
        if (zone) {
          const [centroidLng, centroidLat] = computeCentroid(zone.coordinates);
          const [lngDelta, latDelta] = getSelectedZoneKeyboardNudgeDelta(
            centroidLat,
            centroidLng,
            cameraRef.current,
            movement,
          );
          const newCoords = zone.coordinates.map(c => [c[0] + lngDelta, c[1] + latDelta]);
          onZoneUpdated(selectedZoneId, newCoords);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canPasteZone, hasDrawingTool, interactionPaused, markUserInteracted, measureModeActive, onBuildingDeleted, onCopyZone, onPasteZone, onZoneCreated, onZoneSelected, onZoneUpdated, selectedBuildingId, selectedZoneId, setStreetViewActive, setStreetViewAngle, siteZones, streetViewPegman?.angle, streetViewPegman?.position, _onZoneDeleted, referenceSelection, setReferenceSelection, zoningInspection, policyMap, cityPolicyMaps]);

  useEffect(() => {
    if (interactionPaused) return;
    if ((!hasDrawingTool && selectedZoneId) || streetViewPegman?.position) return;

    const navigationKeys = new Set([
      'w', 'a', 's', 'd',
      'arrowup', 'arrowdown', 'arrowleft', 'arrowright',
    ]);
    const keysDown = new Set<string>();
    let rafId = 0;

    const isEditableTarget = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      const tag = element?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!element?.isContentEditable;
    };

    const tick = () => {
      const camera = cameraRef.current;
      if (!camera || keysDown.size === 0) {
        rafId = 0;
        return;
      }

      const { forward, strafe, vertical } = getGlobeNavigationMovement(keysDown);

      const didMove = translateGlobeCamera(
        camera,
        globeControlsRef.current,
        terrainEllipsoidRef.current,
        { forward, strafe, vertical },
      );

      if (didMove) {
        markUserInteracted();
      }

      rafId = requestAnimationFrame(tick);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      const key = e.key.toLowerCase();
      if (!navigationKeys.has(key)) return;

      if (key.startsWith('arrow') || ['w', 'a', 's', 'd'].includes(key)) {
        e.preventDefault();
      }

      keysDown.add(key);
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!navigationKeys.has(key)) return;
      keysDown.delete(key);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [hasDrawingTool, interactionPaused, markUserInteracted, selectedZoneId, streetViewPegman?.position]);

  const updateCenterConnectionState = useCallback(() => {
    if (!hasDrawingTool || linear || !activeSitePlannerTool) {
      setCenterNearStartVertex(false);
      return;
    }

    const pts = drawingPointsRef.current;
    if (pts.length < minPointsForTool(activeSitePlannerTool)) {
      setCenterNearStartVertex(false);
      return;
    }

    const centerSurface = raycastSurfacePoint(0, 0);
    if (!centerSurface) {
      setCenterNearStartVertex(false);
      return;
    }

    setCenterNearStartVertex(isWithinPolygonCloseRadius(haversineDistance(centerSurface.lngLat, pts[0])));
  }, [activeSitePlannerTool, hasDrawingTool, linear, raycastSurfacePoint]);

  const addDrawingPointFromSurface = useCallback((surface: { lngLat: [number, number]; height: number }) => {
    if (!activeSitePlannerTool) return;
    const isStudy = activeToolProperties?.cartography_study === true;
    if (isStudy && drawingPointsRef.current.length >= 128) return;

    const point = isStudy && snapStudyVertex ? snapStudyVertex(surface.lngLat) : surface.lngLat;
    const newPts = appendStreetDrawingValue(drawingPointsRef.current, point, activeSitePlannerTool === 'road' ? activeToolProperties : null);
    const shouldFilterHeight = shouldFilterObjectTerrainHeight(activeSitePlannerTool);
    const tilesGroup = tilesRendererRef.current?.group;
    const drawingHeight = shouldFilterHeight && tilesGroup?.children?.length
      ? raycastObjectFilteredTerrainHeightAtLngLat(
        surface.lngLat[0],
        surface.lngLat[1],
        tilesGroup,
        new THREE.Raycaster(),
        surface.height,
      ) ?? surface.height
      : surface.height;
    const newHeights = appendStreetDrawingValue(drawingPointHeightsRef.current, drawingHeight, activeSitePlannerTool === 'road' ? activeToolProperties : null);

    drawingPointsRef.current = newPts;
    drawingPointHeightsRef.current = newHeights;
    setDrawingPoints(newPts);
    setDrawingPointHeights(newHeights);
    requestAnimationFrame(updateCenterConnectionState);
  }, [activeSitePlannerTool, activeToolProperties, snapStudyVertex, updateCenterConnectionState]);

  const placeCenterVertex = useCallback(() => {
    if (!activeSitePlannerTool) return;

    if (centerNearStartVertex && drawingPointsRef.current.length >= minPointsForTool(activeSitePlannerTool)) {
      finishDrawingRef.current?.();
      return;
    }

    const centerSurface = raycastSurfacePoint(0, 0);
    if (centerSurface) addDrawingPointFromSurface(centerSurface);
  }, [activeSitePlannerTool, addDrawingPointFromSurface, centerNearStartVertex, raycastSurfacePoint]);

  const undoDrawingPoint = useCallback(() => {
    if (drawingPointsRef.current.length === 0) return;
    const newPts = drawingPointsRef.current.slice(0, -1);
    const newHeights = drawingPointHeightsRef.current.slice(0, -1);
    drawingPointsRef.current = newPts;
    drawingPointHeightsRef.current = newHeights;
    setDrawingPoints(newPts);
    setDrawingPointHeights(newHeights);
    requestAnimationFrame(updateCenterConnectionState);
  }, [updateCenterConnectionState]);

  const cancelDrawing = useCallback(() => {
    setDrawingPoints([]);
    setDrawingPointHeights([]);
    setCenterNearStartVertex(false);
    drawingPointsRef.current = [];
    drawingPointHeightsRef.current = [];
    setActiveSitePlannerTool(null);
  }, [setActiveSitePlannerTool]);

  useEffect(() => {
    if (!hasDrawingTool) {
      setCenterNearStartVertex(false);
      return;
    }

    updateCenterConnectionState();
    const interval = window.setInterval(updateCenterConnectionState, 150);
    return () => window.clearInterval(interval);
  }, [drawingPoints.length, hasDrawingTool, updateCenterConnectionState]);

  // Canvas onPointerMissed â€” fires when click doesn't hit any R3F mesh
  // We use this + onCreated to handle globe clicks at the Canvas level
  const handleCanvasClick = useCallback((e: MouseEvent) => {
    if (cleanupPicking) {
      const canvas = canvasRef.current, camera = cameraRef.current, tiles = tilesRendererRef.current?.group;
      if (!canvas || !camera || !tiles || externalInteractionPaused) return;
      const rect = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1,
        -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
      const hit = ray.intersectObjects(tiles.children, true).find(item => isPlausibleTerrainAnchor(
        WGS84_ELLIPSOID.getPositionElevation(item.point), terrainElevationRef.current));
      if (!hit) return;
      const point = pointToCartographic(hit.point, terrainEllipsoidRef.current);
      setCleanupDraft({ id: crypto.randomUUID(), lng: point.lon * RAD_TO_DEG, lat: point.lat * RAD_TO_DEG,
        altitude: WGS84_ELLIPSOID.getPositionElevation(hit.point), width: 4, depth: 4, height: 3, yaw: 0, enabled: true });
      setCleanupPicking(false); ignoreNextCanvasClickRef.current = false; return;
    }
    if (detailInteraction && !detailInteraction.moving
      && !externalInteractionPaused && !hasDrawingTool && !placementDraft && !streetViewPegman && !walkMode && !entrancePick && !measureModeActive && !zoningInspection?.editing) {
      const canvas = canvasRef.current;
      if (canvas && cameraRef.current && sceneRef.current) {
        const rect = canvas.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1,
          -(e.clientY - rect.top) / rect.height * 2 + 1), cameraRef.current);
        const id = pickProjectDetail(sceneRef.current, ray, {camera:cameraRef.current,viewportHeight:rect.height});
        if (id) { onZoneSelected?.(null); detailInteraction.selectItem(id); return; }
      }
    }
    if (detailEditing) {
      if (externalInteractionPaused) return;
      const canvas = canvasRef.current ?? containerRef.current?.querySelector('canvas');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const hit = raycastSurfacePoint(((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1);
      if (hit) { markUserInteracted(); onPlaceDetail?.(hit.lngLat); }
      return;
    }
    if (entrancePick) {
      const candidate=entrancePointerHitRef.current;
      entrancePointerHitRef.current=null;
      ignoreNextCanvasClickRef.current=false;
      if (externalInteractionPaused) return;
      const zone = siteZones.find(z => z.id === entrancePick.zoneId);
      if (!zone || entrancePickZoneKey(zone) !== entrancePick.zoneKey) { entrancePick.finish(null); return; }
      if (zone.building_id !== candidate?.buildingId || !candidate?.hit) {
        setEntrancePickError('Choose the lowest entrance step on the selected catalogue house.'); return;
      }
      if (!sceneRef.current || entrancePickOccluded(sceneRef.current,candidate.hit)) {
        setEntrancePickError('Something is in front of that step. Move the camera until the step is clearly visible.'); return;
      }
      const prepared = sharedGroundRef.current.status === 'inactive'
        ? preparedEntranceGround(getActiveSiteBoundary(allSiteZones),
          resolvePreparedSiteTerrainForZone(zone, allSiteZones, terrainElevation)) : null;
      const selected = pickBuildingEntrance(candidate.hit, zone, allSiteZones, entrancePick.properties,
        siteZones.map(z => z.id), prepared ?? sharedGroundRef.current);
      if ('error' in selected) setEntrancePickError(selected.error);
      else entrancePick.finish(selected.result);
      return;
    }
    if (interactionPaused) return;
    markUserInteracted();
    if (ignoreNextCanvasClickRef.current) {
      ignoreNextCanvasClickRef.current = false;
      return;
    }

    // Get canvas rect for NDC calculation
    const canvas = canvasRef.current ?? containerRef.current?.querySelector('canvas');
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const clickSurface = raycastSurfacePoint(ndcX, ndcY);
    if (!clickSurface) return;
    const { lngLat: clickLngLat, height: clickHeight } = clickSurface;

    if (placementDraft) {
      // Touch users position the map under the preview, then confirm explicitly.
      if (rect.width >= 640 && !placementDraft.inputError) onPlaceAsset?.(clickLngLat, clickHeight);
      return;
    }

    if (measureModeActive) {
      const newPts = [...measurePointsRef.current, clickLngLat];
      const newHeights = [...measurePointHeightsRef.current, clickHeight];
      measurePointsRef.current = newPts;
      measurePointHeightsRef.current = newHeights;
      setMeasurePoints(newPts);
      setMeasurePointHeights(newHeights);
      return;
    }

    // Street view mode: place pegman on click
    if (!hasDrawingTool && streetViewPegman !== null) {
      setStreetViewPosition(clickLngLat, authoredCameraGround(terrainZonesRef.current, clickLngLat[0], clickLngLat[1], clickHeight));
      return;
    }

    // In select mode: check if click is inside any zone polygon using turf.js
    if (!hasDrawingTool) {
      const clickPt = turfPoint(clickLngLat);
      let hitZoneId: string | null = null;
      let hitZoneArea = Infinity;

      for (const zone of siteZones) {
        if (!zone.coordinates || zone.coordinates.length < 3) continue;
        try {
          const closed = [...zone.coordinates, zone.coordinates[0]];
          const poly = turfPolygon([closed]);
          if (booleanPointInPolygon(clickPt, poly)) {
            // Pick smallest zone if overlapping
            const area = geodesicArea(zone.coordinates);
            if (area < hitZoneArea) {
              hitZoneArea = area;
              hitZoneId = zone.id;
            }
          }
        } catch { /* skip invalid polygons */ }
      }

      if (hitZoneId) {
        // Zone selected
        onZoneSelected(hitZoneId);
      } else {
        onZoneSelected(null);
      }
      return;
    }

    // Zoning studies reuse the development-area drawing tool, but their
    // polygons must be drawable across existing buildings without selecting
    // those buildings and cancelling the unfinished zoning ring.
    if (isBuildingZoneType(activeSitePlannerTool) && activeToolProperties?.cartography_study !== true && !groundSurfaceFor({properties:activeToolProperties??{}})) {
      const clickPt = turfPoint(clickLngLat);
      let hitZoneId: string | null = null;
      let hitZoneArea = Infinity;

      for (const zone of siteZones) {
        if (!isBuildingZoneType(zone.zone_type) || !zone.coordinates || zone.coordinates.length < 3) continue;
        try {
          const closed = [...zone.coordinates, zone.coordinates[0]];
          const poly = turfPolygon([closed]);
          if (booleanPointInPolygon(clickPt, poly)) {
            const area = geodesicArea(zone.coordinates);
            if (area < hitZoneArea) {
              hitZoneArea = area;
              hitZoneId = zone.id;
            }
          }
        } catch { /* skip invalid polygons */ }
      }

      if (hitZoneId) {
        cancelDrawing();
        onZoneSelected(hitZoneId);
        return;
      }
    }

    // Clicking the visible first-vertex marker is the natural desktop gesture
    // for closing a polygon. Finish before appending another raycast point so
    // the stored ring cannot contain a tiny self-intersecting closing spike.
    if (
      !linear
      && drawingPointsRef.current.length >= minPointsForTool(activeSitePlannerTool)
      && isWithinPolygonCloseRadius(haversineDistance(clickLngLat, drawingPointsRef.current[0]))
    ) {
      finishDrawingRef.current?.();
      return;
    }

    addDrawingPointFromSurface({ lngLat: clickLngLat, height: clickHeight });
  }, [cleanupPicking, zoningInspection?.editing, detailInteraction, walkMode, detailEditing, onPlaceDetail, externalInteractionPaused, allSiteZones, entrancePick, placementDraft, onPlaceAsset, activeSitePlannerTool, activeToolProperties, addDrawingPointFromSurface, cancelDrawing, hasDrawingTool, interactionPaused, linear, markUserInteracted, measureModeActive, onZoneSelected, raycastSurfacePoint, setStreetViewPosition, siteZones, streetViewPegman, terrainElevation]);

  const handleZoneMeshClick = useCallback((zoneId: string) => {
    if (zoningInspection?.editing) return;
    if (placementDraft) return;
    if (interactionPaused) return;
    if (hasDrawingTool || measureModeActive) return;
    // Street View pegman-drop mode: let the click fall through to the canvas
    // handler so the pin drops on the zone instead of selecting it.
    if (streetViewPegman !== null) return;
    ignoreNextCanvasClickRef.current = true;
    setSelectedBuildingId(null);
    onZoneSelected(zoneId);
  }, [zoningInspection?.editing, placementDraft, hasDrawingTool, interactionPaused, measureModeActive, onZoneSelected, streetViewPegman]);

  const handleBuildingModelClick = useCallback((buildingId: string, hit?: NativeEntranceHit, phase?: 'pointerdown') => {
    if (zoningInspection?.editing) return;
    if (externalInteractionPaused) return;
    if (phase === 'pointerdown') {
      if (entrancePick) entrancePointerHitRef.current={buildingId,hit};
      return;
    }
    if (entrancePick) return;
    if (placementDraft) return;
    if (interactionPaused || hasDrawingTool || measureModeActive) return;
    // Street View pegman-drop mode owns the canvas click. Generated building
    // meshes must not select themselves and swallow placement when the user
    // intentionally drops a close-up camera on or beside the authored model.
    if (streetViewPegman !== null) return;
    ignoreNextCanvasClickRef.current = true;
    // A generated model is a first-class handle onto its zone: select both so
    // the properties panel (type/floors/Quick Regenerate) and the polygon
    // transform affordances (move/reshape/rotate) light up together.
    const owningZone = siteZones.find((zone) => zone.building_id === buildingId);
    onZoneSelected(owningZone ? owningZone.id : null);
    setSelectedBuildingId(buildingId);
  }, [zoningInspection?.editing, externalInteractionPaused, entrancePick, placementDraft, hasDrawingTool, interactionPaused, measureModeActive, onZoneSelected, siteZones, streetViewPegman]);

  useEffect(() => {
    if (!selectedBuildingId) return;
    if (!(buildings ?? []).some((building) => building.id === selectedBuildingId)) {
      setSelectedBuildingId(null);
    }
  }, [buildings, selectedBuildingId]);

  useEffect(() => {
    if (interactionPaused || hasDrawingTool || placementDraft || measureModeActive || streetViewPegman !== null || selectedBuildingId) setReferenceSelection(null);
  }, [interactionPaused, hasDrawingTool, placementDraft, measureModeActive, streetViewPegman, selectedBuildingId, setReferenceSelection]);

  // Keep ref updated so onCreated closure always calls latest version
  handleCanvasClickRef.current = handleCanvasClick;
  // Explicit reference pins take priority over design meshes beneath them.
  // Area/line maps remain behind authored geometry; drawing and drags win.
  handlePolicyClickRef.current = (event: MouseEvent) => {
    if (event.button !== 0 || !policyInspectionAllowed({
      enabled: Boolean(referenceLayers.some(layer=>layer.opacity>0) || zoningInspection || (policyMap?.enabled && policyMap.opacity > 0) || cityPolicyMaps?.layers.some(layer=>layer.enabled && layer.opacity>0)), opacity: 1, paused: interactionPaused,
      drawing: hasDrawingTool, placing: Boolean(placementDraft), measuring: measureModeActive,
      streetView: streetViewPegman !== null, dragged: draggedSincePointerDownRef.current,
    })) return false;
    const canvas = canvasRef.current, camera = cameraRef.current;
    if (!canvas || !camera) return false;
    const rect = canvas.getBoundingClientRect();
    const x=((event.clientX-rect.left)/rect.width)*2-1, y=-((event.clientY-rect.top)/rect.height)*2+1;
    zoningRaycaster.setFromCamera(new THREE.Vector2(x, y), camera);
    const referencePin = !zoningInspection?.editing && pickReferenceFeature(referenceOverlayGroup.current, zoningRaycaster, referenceLayers, {pointsOnly:true});
    if (referencePin) {
      setReferenceSelection(referencePin);
      ignoreNextCanvasClickRef.current=false; markUserInteracted(); setSelectedBuildingId(null); onZoneSelected(null);
      zoningInspection?.select(null); policyMap?.clearSelection(); cityPolicyMaps?.clearSelection(); return true;
    }
    // Reference-map inspection runs before R3F's click handlers. Resolve the
    // student's actual geometry first, otherwise even an elevated tower click
    // opens the district underneath it and clears the model selection.
    if (!zoningInspection?.editing && sceneRef.current) {
      const detailId = detailInteraction && !detailEditing && !entrancePick
        ? pickProjectDetail(sceneRef.current, zoningRaycaster, {camera,viewportHeight:rect.height}) : null;
      const zoneId = detailId ? null : pickEditableZoneBeforePolicy(sceneRef.current, zoningRaycaster, siteZones);
      if (detailId || zoneId) {
        setReferenceSelection(null);
        ignoreNextCanvasClickRef.current = false;
        markUserInteracted();
        zoningInspection?.select(null);
        policyMap?.clearSelection();
        cityPolicyMaps?.clearSelection();
        setSelectedBuildingId(siteZones.find(zone => zone.id === zoneId)?.building_id ?? null);
        onZoneSelected(zoneId);
        if (detailId) detailInteraction?.selectItem(detailId);
        return true;
      }
    }
    const referenceHit = zoningInspection?.editing ? null : pickReferenceFeature(referenceOverlayGroup.current, zoningRaycaster, referenceLayers);
    if (referenceHit) {
      setReferenceSelection(referenceHit);
      ignoreNextCanvasClickRef.current = false; markUserInteracted(); setSelectedBuildingId(null); onZoneSelected(null);
      zoningInspection?.select(null); policyMap?.clearSelection(); cityPolicyMaps?.clearSelection(); return true;
    }
    const id = policyMapRef.current?.pick(x,y,camera);
    const cityMapId = id ? null : cityPolicyMapsRef.current?.pick(x,y,camera);
    const zoningHit = !id && !cityMapId && zoningInspection ? pickZoningArea(referenceOverlayGroup.current, zoningRaycaster, zoningLabels, referenceLayers) : null;
    // Local plans, zoning and student work take precedence over the background community map.
    const communityHit = !id && !cityMapId && !zoningHit && !zoningInspection?.editing
      ? pickCommunityFeature(referenceOverlayGroup.current, zoningRaycaster, referenceLayers) : null;
    setReferenceSelection(communityHit);
    if (!id && !cityMapId && !zoningHit && !communityHit) { zoningInspection?.select(null); policyMap?.clearSelection(); cityPolicyMaps?.clearSelection(); return Boolean(zoningInspection?.editing); }
    ignoreNextCanvasClickRef.current = false;
    markUserInteracted();
    setSelectedBuildingId(null);
    onZoneSelected(null);
    zoningInspection?.select(zoningHit);
    if (id) { cityPolicyMaps?.clearSelection(); policyMap?.selectArea(id); }
    else if (cityMapId) { policyMap?.clearSelection(); cityPolicyMaps?.inspect(cityMapId); }
    else { policyMap?.clearSelection(); cityPolicyMaps?.clearSelection(); }
    return true;
  };
  useEffect(() => {
    if (zoningInspection?.selected && (interactionPaused || hasDrawingTool || placementDraft || measureModeActive || streetViewPegman !== null)) zoningInspection.select(null);
  }, [zoningInspection, interactionPaused, hasDrawingTool, placementDraft, measureModeActive, streetViewPegman]);
  useEffect(() => {
    if (policyMap?.selected && (interactionPaused || hasDrawingTool || placementDraft || measureModeActive || streetViewPegman !== null)) policyMap.clearSelection();
  }, [policyMap, interactionPaused, hasDrawingTool, placementDraft, measureModeActive, streetViewPegman]);
  useEffect(() => {
    if (cityPolicyMaps?.selected && (interactionPaused || hasDrawingTool || placementDraft || measureModeActive || streetViewPegman !== null)) cityPolicyMaps.clearSelection();
  }, [cityPolicyMaps, interactionPaused, hasDrawingTool, placementDraft, measureModeActive, streetViewPegman]);

  // Effects restart on Fast Refresh even when R3F keeps the same canvas.
  useEffect(() => {
    attachCanvasListenersRef.current?.();
    return () => {
      if (cleanupCanvasListenersRef.current) {
        cleanupCanvasListenersRef.current();
        cleanupCanvasListenersRef.current = null;
      }
    };
  }, []);

  const initialCameraPose = useMemo(
    () => preferredCameraPose ?? computeCameraPose(initialView.lat, initialView.lng, initialView.altitude, terrainElevation),
    [initialView, preferredCameraPose, terrainElevation],
  );
  initialCameraPoseRef.current = initialCameraPose;
  const initialThreeCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  if (!initialThreeCameraRef.current) {
    const camera = new THREE.PerspectiveCamera(75, 1, 1, 1e11);
    applyCameraPoseToCamera(camera, initialCameraPose);
    initialThreeCameraRef.current = camera;
  } else if (!cameraRef.current) {
    applyCameraPoseToCamera(initialThreeCameraRef.current, initialCameraPose);
  }
  const initialThreeCamera = initialThreeCameraRef.current;

  if (!API_KEY) {
    return (
      <div className="flex h-full items-center justify-center bg-gray-900 text-white">
        <p className="text-sm text-gray-400">Missing VITE_GOOGLE_MAPS_API_KEY</p>
      </div>
    );
  }

  return (
    <div ref={containerRef} data-walk-mode={walkMode ?? undefined}
      className="peer/globe relative h-full w-full bg-black" style={{ overflow: 'hidden' }}>
      <Canvas
        aria-label="3D city map"
        role="application"
        style={{ visibility: isInitialCameraApplied ? 'visible' : 'hidden', cursor: entrancePick ? 'crosshair' : undefined }}
        camera={initialThreeCamera}
        dpr={workingDpr}
        shadows
        gl={{ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true, stencil: true }}
        onPointerMissed={() => {
          if (!hasDrawingTool && !measureModeActive && !interactionPaused) {
            setSelectedBuildingId(null);
          }
        }}
        onCreated={({ gl, camera, scene }) => {
          canvasRef.current = gl.domElement;
          rendererRef.current = gl;
          sceneRef.current = scene;
          direct3DContextLostRef.current = gl.getContext().isContextLost();
          hideCanvasUntilPose();
          cameraRef.current = camera;
          applyCameraPoseToCamera(camera, initialCameraPoseRef.current ?? initialCameraPose, globeControlsRef.current);
          setSceneReady(true);

          // Attach pointer handlers directly to WebGL canvas for drawing
          const cvs = gl.domElement;
          cvs.setAttribute('role', 'application');
          cvs.setAttribute('aria-label', '3D city map');
          cvs.tabIndex = 0;

          // Remove previous listeners first (React StrictMode / hot-reload safety)
          if (cleanupCanvasListenersRef.current) {
            cleanupCanvasListenersRef.current();
            cleanupCanvasListenersRef.current = null;
          }

          const handlePolicyClickCapture = (event: MouseEvent) => {
            if (handlePolicyClickRef.current?.(event)) event.stopImmediatePropagation();
          };
          const handleClick = (e: MouseEvent) => {
            if (draggedSincePointerDownRef.current) {
              draggedSincePointerDownRef.current = false;
              entrancePointerHitRef.current=null;
              return;
            }
            // Every click adds a point â€” dblclick handler will pop the duplicate
            handleCanvasClickRef.current?.(e);
          };

          const handleDblClick = (e: MouseEvent) => {
            const isDrawingNow = useViewerStore.getState().activeSitePlannerTool !== null
              && drawingPointsRef.current.length > 0;
            if (!isDrawingNow) return;
            e.preventDefault();
            e.stopPropagation();
            // Bridge clicks already replace the endpoint; only ordinary drawings append a duplicate.
            if (drawingPointsRef.current.length > 0) {
              const drawingState = useViewerStore.getState();
              const properties = drawingState.activeSitePlannerTool === 'road' ? drawingState.activeToolProperties : null;
              drawingPointsRef.current = finishDoubleClickValues(drawingPointsRef.current, properties);
              drawingPointHeightsRef.current = finishDoubleClickValues(drawingPointHeightsRef.current, properties);
              setDrawingPoints(drawingPointsRef.current);
              setDrawingPointHeights(drawingPointHeightsRef.current);
            }
            finishDrawingRef.current?.();
          };

          const handlePointerDown = (e: PointerEvent) => {
            // Drawing shortcuts must return to the map after changing a form
            // control such as the public-road snapping checkbox.
            cvs.focus({ preventScroll: true });
            entrancePointerHitRef.current=null;
            markUserInteracted();
            pointerDownRef.current = { x: e.clientX, y: e.clientY };
            draggedSincePointerDownRef.current = false;
          };

          const handlePointerMove = (e: PointerEvent) => {
            const start = pointerDownRef.current;
            if (!start || draggedSincePointerDownRef.current) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if ((dx * dx + dy * dy) > 36) draggedSincePointerDownRef.current = true; // 6px threshold â€” forgiving for globe orbiting
          };

          const handlePointerUp = () => {
            pointerDownRef.current = null;
          };

          const handleTrackpadWheel = (e: WheelEvent) => {
            if (!applyTrackpadZoom(e, globeControlsRef.current)) return;
            markUserInteracted();
            e.preventDefault();
            e.stopImmediatePropagation();
          };

          const handleWebGlContextLost = () => {
            direct3DContextLostRef.current = true;
            // Never suppress the editable massing while the GPU context is
            // unavailable. A second photoreal globe tab can exhaust the
            // browser's WebGL budget and otherwise leave only labels/outlines.
            setModeledBuildingIds(new Set());
            setLegoBuildingIds(new Set());
            setSelectedBuildingId(null);
          };

          const handleWebGlContextRestored = () => {
            direct3DContextLostRef.current = false;
            // Force fresh scene clones so cached LEGO/GLB resources are
            // uploaded into the restored context rather than retaining a
            // logically mounted but visually blank layer.
            setBuildingLayerRecoveryGeneration((generation) => generation + 1);
          };

          attachCanvasListenersRef.current = () => {
          cleanupCanvasListenersRef.current?.();
          cvs.addEventListener('wheel', handleTrackpadWheel, { capture: true, passive: false });
          cvs.addEventListener('pointerdown', handlePointerDown, true);
          cvs.addEventListener('pointermove', handlePointerMove);
          cvs.addEventListener('pointerup', handlePointerUp);
          cvs.addEventListener('click', handleClick);
          cvs.addEventListener('click', handlePolicyClickCapture, true);
          cvs.addEventListener('dblclick', handleDblClick);
          cvs.addEventListener('webglcontextlost', handleWebGlContextLost);
          cvs.addEventListener('webglcontextrestored', handleWebGlContextRestored);

          cleanupCanvasListenersRef.current = () => {
            cvs.removeEventListener('wheel', handleTrackpadWheel, { capture: true });
            cvs.removeEventListener('pointerdown', handlePointerDown, true);
            cvs.removeEventListener('pointermove', handlePointerMove);
            cvs.removeEventListener('pointerup', handlePointerUp);
            cvs.removeEventListener('click', handleClick);
            cvs.removeEventListener('click', handlePolicyClickCapture, true);
            cvs.removeEventListener('dblclick', handleDblClick);
            cvs.removeEventListener('webglcontextlost', handleWebGlContextLost);
            cvs.removeEventListener('webglcontextrestored', handleWebGlContextRestored);
          };
          };
          attachCanvasListenersRef.current();
        }}
      >
        <GlobeDragProvider value={globeDragRef}>
        <CameraExposer cameraRef={cameraRef} />
        {import.meta.env.VITE_SHADOW_STUDY === '1' && designShadows?.studyActive &&
          <RefreshShadowCasters refresh={() => designShadows.shadowRig.current?.refresh()} />}
        {showPerformance && <WorkingViewStatsSampler onSample={setWorkingStats} />}
        {!gpuCheck && !gpuAdviceDismissed && <GpuAdviceSampler onResult={setGpuCheck} />}
        <PitchMonitor onPitchChange={setPitchAngle} />
        <FallbackPlaneSync controlsRef={globeControlsRef} />
        <color attach="background" args={['#dbeafe']} />
        {contextPresentation.visible === 'google' && <GlobeGroundBackdrop />}
        <ambientLight intensity={architecturalLighting.ambientIntensity} />
        <hemisphereLight args={['#f8fbff', '#5b6775', architecturalLighting.hemisphereIntensity]} />
        <directionalLight
          position={[8_000_000, 10_000_000, 7_000_000]}
          intensity={architecturalLighting.directionalIntensity}
          color="#fff7d6"
        />
        {fogArgs && <fog attach="fog" args={fogArgs} />}
        {/* IBL for placed GLB models (PBR materials only) — tiles and zone
            overlays are unlit basic materials, so they're unaffected. */}
        {hasPlaceableModels && (
          <GlobeModelEnvironment intensity={architecturalLighting.environmentIntensity} />
        )}
        <TilesRenderer>
          <GoogleContextVisibility visible={contextPresentation.visible === 'google'} />
          {/* autoRefreshToken: Google 3D Tiles sessions expire after a few hours;
              without it every tile fetch 400s (pale background polygons through
              the holes) until a full reload. Refreshes the session on 4xx. */}
          <TilesPlugin plugin={GoogleCloudAuthPlugin} args={{ apiToken: API_KEY, useRecommendedSettings: true, autoRefreshToken: true } as any} />
          <TilesPlugin plugin={TileCompressionPlugin} />
          <GlobeTileDecoder />
          <TilesPlugin plugin={UpdateOnChangePlugin} />
          <TilesPlugin ref={handleUnloadTilesPluginRef} plugin={UnloadTilesPlugin} />
          <TilesPlugin ref={handleTilesFadePluginRef} plugin={TilesFadePlugin} />
          <TilesExposer tilesRef={tilesRendererRef} />
          <GlobeControls
            ref={handleGlobeControlsRef}
            // The close project/preferred camera already owns a geodetic
            // height. Passive scene collision sees late Google tile meshes as
            // new ground and can lift that camera kilometres after framing.
            // A geocoded empty project also owns its camera before the first
            // boundary is drawn. Keep passive correction only for the
            // unlocated empty-city entry;
            // pointer/zoom raycasts remain enabled for normal navigation.
            adjustHeight={usePassiveGlobeHeightCorrection}
            maxAltitude={MAX_GLOBE_CAMERA_PITCH_DEGREES * DEG_TO_RAD}
            useFallbackPlane
          />
          <TilesAttributionOverlay />
          <SceneSettledMonitor
            onSettledChange={setIsSceneSettled}
            onDisplayReadyChange={setAreTilesDisplayReady}
          />
          {streetRenderProfileActive && <GlobeStreetRenderProfile latitude={focusLatitude} longitude={focusLongitude} terrainHeight={modelDatum} />}
          <SharedSiteGroundProvider zones={allSiteZones} onChange={handleSharedGroundChange} inspectPrepared={showGroundReview}>
          <StreetPreviewGroundProvider>
          <BuildingEntranceApproaches zones={connectedSceneZones} results={pedestrianConnections}>
          <SurveyGroundSurface visible={contextPresentation.visible === 'terrain'} />
          {projectBenches && <GlobeProjectBenches benches={projectBenches} trees={projectTrees} props={projectProps} editing={!captureOverlaysHidden && detailInteraction?.editing && !detailInteraction.moving ? {id:detailInteraction.editing.id,angle:detailInteraction.angle} : undefined} zones={allSiteZones} fallbackHeight={modelDatum}/>}
          {detailInteraction && !captureOverlaysHidden && <DetailMapPreview interaction={detailInteraction} zones={allSiteZones} surfaceAt={raycastSurfacePoint} fallbackHeight={modelDatum} />}
          {projectSurfaces && <GlobePavingSurfaces surfaces={projectSurfaces} zones={allSiteZones} fallbackHeight={modelDatum}
            publicRoadContext={publicRoadContext.data} benches={projectBenches} trees={projectTrees} props={projectProps}/>}
          {!captureOverlaysHidden && !interactionPaused && walkMode !== 'active' && selectedZoneId && (()=>{
            const zone=siteZones.find(z=>z.id===selectedZoneId);
            return zone && hasNativePark(zone) ? <GlobeParkParcelGuide zone={zone} zones={allSiteZones} fallbackHeight={modelDatum}/> : null;
          })()}
          <ParkAssemblyGroundProvider>
          <AutomaticParkGround zones={allSiteZones} paused={parkGroundPaused} onSave={onAutoParkTerrain} onChange={setParkAlignment} fallback={modelDatum}>
          <group ref={referenceOverlayGroup}><GlobeReferenceLayer layers={referenceLayers} terrainHeight={preparedSiteTerrainHeight ?? modelDatum}
            selection={selectedReference ? referenceSelection : null} selectedZone={zoningInspection?.selected} overhead={overheadMap} />
            {siteAssessment && <GlobeZoningLabels data={siteAssessment} terrainHeight={preparedSiteTerrainHeight ?? modelDatum}
              enabled labels lines={false} fill={false} fillOpacity={0} />}
            {streetNames?.enabled && streetNames.data && <GlobeMapLabels name="street-names" entries={streetNames.data} terrainHeight={preparedSiteTerrainHeight ?? modelDatum} />}
            {zoningLabels && <GlobeZoningLabels {...zoningLabels} terrainHeight={preparedSiteTerrainHeight ?? modelDatum}
              selectedId={zoningInspection?.selected?.layerId ? undefined : zoningInspection?.selected?.id} overhead={overheadMap} />}
            {policyMap && <GlobePolicyMap ref={policyMapRef} {...policyMap} terrainHeight={preparedSiteTerrainHeight ?? modelDatum}
              overhead={policyMap.riversMap ? cameraElevation >= 89 : overheadMap} />}
            {cityPolicyMaps && <GlobeCityPolicyMaps ref={cityPolicyMapsRef} {...cityPolicyMaps} overhead={overheadMap} terrainHeight={preparedSiteTerrainHeight ?? modelDatum} />}
          </group>
          <TileStencilPatcher zones={tileMaskZones} assemblyZones={allSiteZones} terrainHeight={modelDatum} cleanupBoxes={cleanupBoxes} />
          <GlobeTileMaskLayer zones={tileMaskZones} terrainHeight={modelDatum} />
          {!captureOverlaysHidden && showMapCleanup && <MapCleanupPreview box={cleanupDraft} />}
          {/* Camera starts at project location via Canvas camera prop */}

          {/* Editable fills/outlines/labels can hide for a clean AI capture,
              while a generated park orthophoto stays mounted as authored
              proposal ground (alongside models, street sections and props). */}
          <group name="siteforge-direct3d-ground" userData={direct3DProposalUserData('ground')}>
            <GlobeZoneLayer
              preparedGroundCutouts={preparedGroundCutouts}
              zones={roadSurfaceZones}
              selectedZoneId={interactionPaused ? null : selectedZoneId}
              terrainHeight={modelDatum}
              onZoneClick={handleZoneMeshClick}
              selectionEnabled={!interactionPaused && !hasDrawingTool && !measureModeActive}
              suppressedBuildingIds={suppressedBuildingIds}
              planningOverlaysVisible={!captureOverlaysHidden && zoneOverlaysVisible && walkMode !== 'active'}
              placementBoundaryVisible={!captureOverlaysHidden && (Boolean(placementDraft) || activeSitePlannerTool === 'road')}
            />
          </group>

          {/* The compiled site-boundary remainder is generated proposal
              content, not an editable polygon. Its classified ground lives on
              the prepared boundary surface; this layer adds the deterministic
              canopy placements that are safe outside every authored zone. */}
          <group name="siteforge-direct3d-landscape" userData={direct3DProposalUserData('landscape')}>
            {buildingModelsVisible && <GlobeBuildingPlotLandscape zones={connectedSceneZones} buildings={legoLayerBuildings} terrainHeight={modelDatum}/>}
            {siteZones.flatMap((zone) => {
              const recipe = getResidualLandscapeRecipe(zone);
              if (!recipe?.placements.length) return [];
              return [(
                <group
                  key={`${zone.id}-${recipe.source_hash}`}
                  name={`siteforge-direct3d-landscape-${zone.id}`}
                  userData={direct3DInstanceUserData(
                    direct3DZoneInstanceDescriptor(zone.id, 'landscape'),
                  )}
                >
                  <GlobeResidualLandscapeLayer
                    zones={[zone]}
                    accessZones={connectedSceneZones}
                    terrainHeight={modelDatum}
                  />
                </group>
              )];
            })}
          </group>

          {/* Generated street sections are proposal content, not planning
              overlays. Keep them in clean captures alongside building models
              and park props so mixed plans retain their exact lane geometry. */}
          <group name="siteforge-direct3d-street" userData={direct3DProposalUserData('street')}>
            <GlobeStreetDetailLayer zones={streetDetailZones} terrainHeight={modelDatum} />
            <GlobePedestrianConnections results={pedestrianConnections} zones={connectedSceneZones} terrainHeight={modelDatum} />
            <GlobeTerraces scene={terraceScene} zones={connectedSceneZones} />
          </group>

          {/* Park-program structures (playgrounds/pavilions/bridges) — sibling
              of the zone-overlay group like the building models. Trees and
              benches stay render-only so they cannot collide with paths. */}
          <group name="siteforge-direct3d-park" userData={direct3DProposalUserData('park')}>
            <StudioParks zones={connectedSceneZones} terrainHeight={modelDatum} capture={captureOverlaysHidden} />
            <GlobeParkKitLayer zones={terraceParkZones.filter(zone => !zone.properties?.studio_design && !publicRealmTrialAsset(zone) && !hasNativePark(zone))} terrainHeight={modelDatum} />
          </group>
          <GlobePublicRealmTrialLayer zones={siteZones} terrainHeight={modelDatum} />
          <NativeParkLayer zones={connectedSceneZones} terrainHeight={modelDatum} />

          {/* Generated 3D building models — sibling of the zone-overlay group
              on purpose: they're real massing and stay visible in AI-render
              captures. Conditional render (not `visible`) so toggling off
              unmounts the models and the prisms return automatically. */}
          <group name="siteforge-direct3d-building" userData={direct3DProposalUserData('building')}>
            <BuildingLandscapeSurfaceProvider zones={connectedSceneZones}>
            {buildingModelsVisible && reviewBuildingZones.map((zone) =>
              <GlobeReviewBuilding key={zone.id} zone={zone} zones={siteZones} terrainHeight={modelDatum}
                onGroundingIssue={handleReviewGroundingIssue} onBuildingClick={handleBuildingModelClick}/>)}
            {buildingModelsVisible && meshyBuildings.length > 0 && (
              <GlobeBuildingModelsLayer
                key={`meshy-models-${buildingLayerRecoveryGeneration}`}
                buildings={meshyBuildings}
                zones={siteZones}
                direct3DProposalBuildingIds={direct3DProposalBuildingIds}
                pinProposalDetail={capturing || pinned}
                terrainHeight={modelDatum}
                preparedSiteTerrainHeight={preparedSiteTerrainHeight}
                onLoadedIdsChange={handleModeledIdsChange}
                onGroundingIssuesChange={setModelGroundingIssues}
                selectedBuildingId={captureOverlaysHidden ? null : selectedRenderedBuildingId}
                selectionOutlineVisible={walkMode !== 'active'}
                onBuildingClick={handleBuildingModelClick}
              />
            )}

            {/* Saved LEGO recipes and family-pending planned masses at the real
                footprint. Shares the 3D Models toggle with Meshy; real GLBs and
                LEGO recipes retain priority when a fallback is upgraded. */}
            {buildingModelsVisible && legoLayerBuildings.length > 0 && (
              <GlobeLegoAssemblyLayer
                captureActive={captureOverlaysHidden}
                key={`lego-models-${buildingLayerRecoveryGeneration}`}
                buildings={legoLayerBuildings}
                zones={siteZones}
                direct3DProposalBuildingIds={direct3DProposalBuildingIds}
                terrainHeight={modelDatum}
                onLoadedIdsChange={handleLegoIdsChange}
                onGroundingIssuesChange={handleGroundingIssuesChange}
                onEntranceReviewsChange={setEntranceReviews}
                selectedBuildingId={captureOverlaysHidden ? null : selectedRenderedBuildingId}
                selectionOutlineVisible={walkMode !== 'active'}
                onBuildingClick={handleBuildingModelClick}
              />
            )}
            </BuildingLandscapeSurfaceProvider>
          </group>

          <group visible={!captureOverlaysHidden} name="siteforge-direct3d-editor-ui" userData={DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA}>
            {placementDraft && !placementDraft.inputError && !interactionPaused && !captureOverlaysHidden && <GlobePlacementPreview draft={placementDraft} zones={allSiteZones} onStatusChange={setPlacementProblemMessage} onRotationChange={rememberPlacementRotation} />}
            {/* Drawing preview dots */}
            {activeSitePlannerTool === 'road' && !interactionPaused && !captureOverlaysHidden && (
              <GlobeStreetDrawingPreview points={drawingPoints} pointHeights={drawingPointHeights}
                properties={activeToolProperties} zones={siteZones} terrainHeight={modelDatum}
                publicRoads={publicRoadSnapEnabled ? publicRoadContext.data : undefined} skipSnapping={skipStreetSnapping}
                raycastSurface={raycastSurfacePoint} onStatusChange={setStreetDrawingProblem}
                onApproachLabelChange={setStreetApproachLabel} />
            )}
            <DrawingDots
              points={drawingPoints}
              pointHeights={drawingPointHeights}
              terrainHeight={modelDatum}
              linear={linear}
              filterObjectHeights={shouldFilterObjectTerrainHeight(activeSitePlannerTool)}
            />

            <MeasurementOverlay
              points={measurePoints}
              pointHeights={measurePointHeights}
              terrainHeight={modelDatum}
            />

          {/* Edit mode â€” vertex handles when zone selected in Select mode */}
            {!placementDraft && !interactionPaused && !hasDrawingTool && !measureModeActive && !zoningInspection?.editing && selectedZoneId && (() => {
              const zone = siteZones.find(z => z.id === selectedZoneId);
              return zone ? (
                <GlobeEditMode
                  zone={zone}
                  allowFootprintResize={!importedModelIds.has(zone.building_id ?? '')}
                  zones={siteZones}
                  terrainHeight={modelDatum}
                  onZoneUpdated={onZoneUpdated}
                  globeControlsRef={globeControlsRef}
                  onInteractionStart={markUserInteracted}
                />
              ) : null;
            })()}
            {!interactionPaused && !hasDrawingTool && zoningInspection?.editing && studyOutline && (
              <GlobeEditMode
                key={studyOutline.id}
                zone={{ id: `study:${studyOutline.id}`, project_id: '', zone_type: 'development_area',
                  coordinates: studyOutline.points, color: '#c9ff3d', sort_order: 0, created_at: '', updated_at: '' }}
                verticesOnly
                terrainHeight={preparedSiteTerrainHeight ?? modelDatum}
                onZoneUpdated={(_, coordinates) => {
                  studyOutline.move(coordinates.map(([x, y]) => [x, y]));
                  return false;
                }}
                globeControlsRef={globeControlsRef}
                onInteractionStart={markUserInteracted}
              />
            )}

          {/* Street view pegman — hidden while a street capture is in flight
              (the marker + cone sit exactly where the capture camera stands) */}
            {streetViewPegman?.position && (
              <GlobePegman
                position={streetViewPegman?.position as [number, number]}
                angle={streetViewPegman.angle}
                terrainHeight={authoredCameraGround(siteZones, streetViewPegman.position[0], streetViewPegman.position[1], streetViewPegman.terrainHeight ?? modelDatum)}
              />
            )}
          </group>
          </AutomaticParkGround>
          </ParkAssemblyGroundProvider>
          </BuildingEntranceApproaches>
          </StreetPreviewGroundProvider>
          </SharedSiteGroundProvider>
        </TilesRenderer>

        {contextPresentation.loadCapture && contextPresentation.provider?.kind === '3d-tiles' && <AlternateContextLayer
          provider={contextPresentation.provider} zones={tileMaskZones} terrainHeight={terrainElevation}
          onReady={contextPresentation.onReady} onFailure={contextPresentation.onFailure} />}
        {import.meta.env.DEV && contextPresentation.provider?.kind === 'gaussian-splat' && <GaussianContextLayer
          zones={allSiteZones} enabled={contextPresentation.loadCapture} onReady={contextPresentation.onReady} onFailure={contextPresentation.onFailure} />}

        {/* Click handling is attached in onCreated (canvas click + dblclick listeners) */}
        </GlobeDragProvider>
      </Canvas>

      {walkMode === 'pick' && <div role="button" tabIndex={0} aria-label={viewMode === 'pin' ? 'Drop 360° pin' : 'Choose walk starting point'}
        className="absolute inset-0 z-10 cursor-crosshair"
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
          const y = 1 - ((event.clientY - rect.top) / rect.height) * 2;
          const hit = raycastWalkSurfacePoint(x, y);
          if (hit) enterWalkAt(hit);
          else setWalkPickError('No ground is loaded there yet. Choose another clear spot.');
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') setWalkMode(null);
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            const hit = raycastWalkSurfacePoint(0, 0);
            if (hit) enterWalkAt(hit);
            else setWalkPickError('No ground is loaded at the centre yet. Choose another clear spot.');
          }
        }}>
        <p role="status" className="pointer-events-none absolute bottom-24 left-1/2 max-w-[90vw] -translate-x-1/2 rounded-lg bg-slate-950/90 px-4 py-2 text-center text-sm font-semibold text-white shadow-lg">
          {walkPickError || (viewMode === 'pin' ? 'Drop a pin on a path or open space · Enter for map centre · Esc to cancel' : 'Click the ground to start · Walk through building entrances to explore · Esc to cancel')}
        </p>
      </div>}
      {viewMode === 'pin' && <button type="button" onClick={lookFromHere}
        className="absolute bottom-10 left-1/2 z-20 min-h-11 -translate-x-1/2 rounded-xl border-2 border-slate-900 bg-lime-300 px-4 text-sm font-bold text-slate-950 hover:bg-lime-200 focus-visible:outline-4">
        Look from current camera
      </button>}
      {pinned && pinRef.current && <PinnedView heading={pinRef.current.heading} pitch={pinRef.current.pitch}
        location={pinRef.current.location} onTurn={pinRef.current.turn}
        onMovePin={() => { leaveWalk(); setWalkMode('pin'); }} onClose={leaveWalk} />}
      {pinned && pinLoading !== 'ready' && <div role="status"
        className={`pointer-events-none absolute inset-x-0 z-30 flex items-center justify-center ${pinLoading === 'loading' ? 'inset-y-0 bg-slate-950/65 backdrop-blur-md' : 'top-16'}`}>
        <span className="max-w-[90%] rounded-xl bg-slate-950/90 px-4 py-3 text-center text-sm font-semibold text-white">
          {pinLoading === 'loading' ? 'Loading detailed buildings for 360°…' : 'Some 3D models are still missing. Simple shapes may appear.'}
        </span>
      </div>}
      {viewMode === 'active' && <>
        <div aria-label="Walk view" className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing"
          onPointerDown={event => {
            walkPointerRef.current = { x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            const previous = walkPointerRef.current;
            const pose = walkPoseRef.current;
            if (!previous || !pose) return;
            applyWalkPose(lookWalkPose(pose, event.clientX - previous.x));
            walkPointerRef.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerUp={() => { walkPointerRef.current = null; }}
          onPointerCancel={() => { walkPointerRef.current = null; }} />
        <div className="absolute bottom-20 left-1/2 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-950 bg-white/95 p-2 text-xs font-semibold text-slate-950 shadow-xl">
          {sliding ? <button type="button" onClick={stopSlide} className="min-h-11 rounded-lg border border-slate-700 px-3">Stop slide</button> : <>
          {walkSlide && <button type="button" onClick={rideCivicSlide} className="min-h-11 rounded-lg border border-teal-800 bg-teal-50 px-3">Ride {walkSlide}</button>}
          <span className="px-2">WASD move · Drag to turn · Shift faster · Esc exit</span>
          {walkPickError && <span role="alert" className="px-2 text-red-800">{walkPickError}</span>}
          {walkHasParkEntrance &&
            <button type="button" onClick={() => {
              const pose = walkPoseRef.current;
              const entrance = pose && nativeParkWalkEntrance(terrainZonesRef.current, pose);
              if (entrance) applyWalkPose(entrance);
            }} className="min-h-11 rounded-lg border border-slate-700 px-3">Return to park entrance</button>}
          {walkLiftLabel &&
            <button type="button" onClick={() => {
              const pose=walkPoseRef.current;
              const destination=pose&&(nativeParkLiftDestination(terrainZonesRef.current,pose)?.pose
                ??elevatedRailLiftDestination(terrainZonesRef.current,pose));
              if(destination)applyWalkPose(destination);
            }} className="min-h-11 rounded-lg border border-teal-800 bg-teal-50 px-3">{walkLiftLabel}</button>}
          {walkHasBuildingEntrance &&
            <button type="button" onClick={() => {
              const pose = walkPoseRef.current;
              const entrance = pose && buildingWalkEntrance(terrainZonesRef.current, pose);
              if (entrance) applyWalkPose(entrance);
            }} className="min-h-11 rounded-lg border border-slate-700 px-3">Return to building entrance</button>}
          <button type="button" onClick={renderWalkView} className="min-h-11 rounded-lg bg-lime-300 px-3 font-bold">Street view render…</button>
          </>}
          <button type="button" onClick={leaveWalk} className="min-h-11 rounded-lg border border-slate-700 px-3">Exit walk</button>
        </div>
      </>}

      {!isInitialCameraApplied && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black text-white">
          <div className="flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-gray-950/80 px-5 py-4 shadow-2xl backdrop-blur-sm">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-amber-400/25 border-t-amber-300" />
            <div className="text-center">
              <p className="text-sm font-semibold text-white">Preparing project view...</p>
              <p className="mt-1 text-xs text-white/55">
                {!isTerrainReady
                  ? 'Checking terrain height'
                  : !globeControlsReady
                    ? 'Starting globe controls'
                    : 'Loading nearby 3D tiles'}
              </p>
            </div>
          </div>
        </div>
      )}

      {!captureOverlaysHidden && !interactionPaused && selectedReference && <ReferenceFeatureDetails {...selectedReference} onClose={()=>setReferenceSelection(null)}/>}
      {entrancePick && <section aria-label="Choose entrance in 3D" className="absolute inset-x-3 bottom-3 z-50 rounded-xl border border-slate-400 bg-white p-3 text-sm text-slate-900 shadow-lg sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-28 sm:w-80">
        <p className="font-semibold">Pick the entrance edge</p>
        <p className="mt-1">Click the outer edge of the lowest step, or the end of its paved entrance path where it meets the ground. Drag or zoom to see it clearly.</p>
        {entrancePickError && <p role="alert" className="mt-2 text-amber-900">{entrancePickError}</p>}
        <button type="button" className="mt-2 min-h-11 rounded-lg border border-slate-600 px-3 font-semibold" onClick={()=>entrancePick.finish(null)}>Cancel pick</button>
      </section>}
      {!captureOverlaysHidden && <NativeBuildingRecoveryNotice zones={nativeRoutes.unavailableZones} onSelect={zone => {
        onZoneSelected(zone.id);
        void requestProjectFrame([{ ...zone, coordinates: zone.coordinates as [number, number][] }], 'manual');
      }}/>}
      {showEntranceReview&&<BuildingEntranceReviewPanel zones={siteZones} reviews={[...entranceReviews,...reviewEntranceReviews.values()]} issues={buildingGroundingIssues}
        groundRevision={sharedGroundState.status === 'inactive' && preparedReviewGround ? preparedReviewGround.revision : sharedGroundState.revision}
        groundCurrent={(sharedGroundState.status === 'inactive' && Boolean(preparedReviewGround))
          || (sharedGroundState.status==='ready'&&sharedGroundState.isCurrent?.()!==false&&!sharedGroundState.preview)}
        onClose={()=>setShowEntranceReview(false)} onSelect={zone=>{
          setShowEntranceReview(false);onZoneSelected(zone.id);
          void requestProjectFrame([{ ...zone, coordinates: zone.coordinates as [number, number][] }], 'manual');
        }}/>}
      {showBuildingGroundProblems && groundAlerts.length > 0 && <BuildingGroundProblems issues={groundAlerts} zones={siteZones}
        onClose={() => setShowBuildingGroundProblems(false)} onSelect={zone => {
          setShowBuildingGroundProblems(false); onZoneSelected(zone.id);
          void requestProjectFrame([{ ...zone, coordinates: zone.coordinates as [number, number][] }], 'manual');
        }} />}
      {!captureOverlaysHidden && showMapCleanup && mapCleanupAvailable && <MapCleanupControls
        boxes={cleanupBoxes} draft={cleanupDraft} picking={cleanupPicking} onDraft={setCleanupDraft}
        onPick={value => { setCleanupPicking(value); if (value) setCleanupDraft(null); }}
        onSave={boxes => onSaveMapCleanup(cleanupBoundary.id, boxes)}
        onClose={() => { setShowMapCleanup(false); setCleanupPicking(false); setCleanupDraft(null); }} />}
      {contextPresentation.provider &&
        <ContextControls requested={contextPresentation.requested} onChange={contextPresentation.select}
          geographic={contextPresentation.provider.registration === 'geographic-pilot'}
          loading={contextPresentation.loading} failed={contextPresentation.failed}>
        {contextPresentation.visible === 'capture' && <p className="mt-2 text-xs text-slate-700">
          {contextPresentation.provider.attribution} · <a className="underline" href={contextPresentation.provider.licenseUrl} target="_blank" rel="noreferrer">{contextPresentation.provider.groundAuthority === 'classified-lidar' ? 'Source and use terms' : 'CC BY 4.0'}</a>
        </p>}
        </ContextControls>}
      {showGroundReview && getActiveSiteBoundary(allSiteZones) && onPrepareGround && <GroundReviewPanel
        parks={allSiteZones.filter(z => z.zone_type === 'green_space')} onFollowParks={onFollowParkTerrain}
        boundary={getActiveSiteBoundary(allSiteZones)!} ground={sharedGroundState} onClose={() => setShowGroundReview(false)}
        onEditBoundary={() => {
          const boundary = getActiveSiteBoundary(allSiteZones);
          if (boundary) { setShowGroundReview(false); onZoneSelected(boundary.id); }
        }}
        onApply={(clear, height, edges) => onPrepareGround(getActiveSiteBoundary(allSiteZones)!.id, clear, height, edges)} />}
      {parkAlignment.pending&&<div role="status" className="absolute bottom-14 left-1/2 z-40 max-w-sm -translate-x-1/2 rounded-lg bg-white/95 px-3 py-2 text-sm text-slate-800 shadow">
        {parkAlignment.needsAttention?'Ground detail is difficult here. Your park is kept as a draft.':'Aligning park to ground… You can keep designing.'}
        {parkAlignment.needsAttention&&<button className="ml-2 min-h-11 underline" onClick={parkAlignment.retry}>Retry alignment</button>}
      </div>}
      {placementDraft && !interactionPaused && <>
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 text-3xl font-light text-white drop-shadow sm:hidden">+</div>
        <div className="absolute bottom-6 left-1/2 z-40 w-80 max-w-[90vw] -translate-x-1/2 rounded-xl bg-white p-3 text-center text-sm text-slate-900 shadow-xl sm:bottom-auto sm:left-auto sm:right-4 sm:top-28 sm:w-72 sm:translate-x-0">
          {onPlacementDraftChange && <PlacementControls key={placementDraft.assetId} draft={placementDraft} onChange={onPlacementDraftChange} getPreviewDegrees={getPlacementPreviewDegrees} />}
          {!placementDraft.inputError && (placementProblemMessage
            ? <p role="status" className="mt-2 text-xs text-red-700">{placementProblemMessage}</p>
            : <><p className="hidden sm:block">Click a clear space to place.</p><p className="sm:hidden">Move the map to position your object.</p></>)}
          <div className="mt-2 flex justify-center gap-2"><button disabled={Boolean(placementDraft.inputError)} className="min-h-11 rounded-lg bg-lime-200 px-3 disabled:opacity-40 sm:hidden" onClick={()=>{if(placementDraft.inputError) return;const surface=raycastSurfacePoint(0,0);if(surface) onPlaceAsset?.(surface.lngLat,surface.height);}}>Place at centre</button><button className="min-h-11 rounded-lg border px-3" onClick={onCancelPlacement}>Cancel</button></div>
        </div>
      </>}
      {measureModeActive && (
        <div className="absolute left-1/2 bottom-24 z-30 -translate-x-1/2 rounded-lg border border-sky-400/40 bg-gray-900/90 px-3 py-2 text-center text-xs text-white shadow-lg backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sky-200">Measure</span>
            <span className="text-white/75">
              {measurePoints.length >= 2
                ? `Total ${formatDistance(polylineLength(measurePoints))}`
                : measurePoints.length === 1
                  ? 'Place next point'
                  : 'Place first point'}
            </span>
            {measurePoints.length > 0 && (
              <button
                type="button"
                onClick={clearMeasurePoints}
                className="pointer-events-auto rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-white/80 hover:bg-white/20 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {activeSitePlannerTool === 'road' && !(modularBridgeProgramFor(activeToolProperties?.road_selected_variant_id)) && !interactionPaused && !captureOverlaysHidden && <aside aria-label="Public road suggestions"
        className="absolute right-3 top-28 z-40 max-w-64 rounded-lg border border-cyan-500 bg-white p-3 text-xs text-slate-900 shadow-lg">
        <label className="flex min-h-8 items-center gap-2 font-semibold"><input type="checkbox" checked={publicRoadSnapSupported && publicRoadSnapEnabled} disabled={!publicRoadSnapSupported}
          onChange={event => setPublicRoadSnapEnabled(event.target.checked)} />Snap to nearby public roads</label>
        {!publicRoadSnapSupported ? <p>This design does not connect automatically to public motor roads. Connections to your own streets and paths still snap.</p>
          : !publicRoadSnapEnabled ? <p>Public-road snapping off. Site-edge snapping remains available.</p>
          : publicRoadContext.isFetching ? <p role="status">Loading nearby roads… You can keep drawing.</p>
          : publicRoadContext.isError ? <><p>Nearby roads could not load. Keep drawing or try again.</p><button className="min-h-9 underline"
            onClick={() => void publicRoadContext.refetch()}>Retry nearby roads</button></>
          : <p>{publicRoadContext.data?.roads.length ? 'Draw within 10 m of a mapped road edge. A cyan preview shows the suggested connection; finish to accept. Hold Alt while finishing to skip.'
            : 'No eligible nearby roads mapped. You can still draw and connect manually.'}</p>}
        {publicRoadSnapSupported && publicRoadSnapEnabled && publicRoadContext.data && <p className="mt-1 text-slate-600">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">© OpenStreetMap contributors</a>
          {' · Estimated road edges. Check imagery before accepting.'}</p>}
      </aside>}

      {activeSitePlannerTool === 'road' && streetDrawingNotice && !interactionPaused && !captureOverlaysHidden && !showGroundReview &&
        <div role="status" className="absolute left-1/2 bottom-44 z-40 max-w-[min(34rem,90vw)] -translate-x-1/2 rounded-lg border border-amber-500 bg-amber-50 px-4 py-2 text-center text-sm text-amber-950 sm:bottom-40">
          <p>{streetDrawingNotice}</p>
          {streetPreparationProblem && getActiveSiteBoundary(allSiteZones) && onPrepareGround &&
            <button type="button" onClick={() => setShowGroundReview(true)} className="mt-2 min-h-11 rounded-lg border border-amber-800 bg-white px-3 font-semibold">Review ground for this street</button>}
        </div>}

      {hasDrawingTool && (() => {
        const n = drawingPoints.length;
        const tool = activeSitePlannerTool!;
        const min = minPointsForTool(tool);
        const isLineTool = isLinearTool(tool);
        const bridge = tool === 'road' && modularBridgeProgramFor(activeToolProperties?.road_selected_variant_id);
        const canFinish = n >= min && !streetPreparationProblem;
        const canConnect = !isLineTool && canFinish && centerNearStartVertex;
        const isStudy = activeToolProperties?.cartography_study === true;
        const placeLabel = canConnect
          ? 'Connect & Finish'
          : n === 0
            ? bridge ? 'Place bridge start' : 'Place First Vertex'
            : isLineTool
              ? bridge ? n === 1 ? 'Set bridge end' : 'Adjust bridge end' : 'Place Waypoint'
              : 'Place Vertex';

        return (
          <>
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-40 -translate-x-1/2 -translate-y-1/2 sm:hidden">
              <div className={`h-8 w-8 rounded-full border-2 ${canConnect ? 'border-emerald-300 bg-emerald-400/20' : 'border-white/90 bg-black/15'} shadow-[0_0_0_1px_rgba(0,0,0,0.35),0_8px_24px_rgba(0,0,0,0.35)]`}>
                <div className="absolute left-1/2 top-[-10px] h-8 w-px -translate-x-1/2 bg-white/90" />
                <div className="absolute left-[-10px] top-1/2 h-px w-8 -translate-y-1/2 bg-white/90" />
              </div>
            </div>
            <div className="absolute inset-x-3 bottom-4 z-50 mx-auto max-w-[34rem] sm:hidden">
              <div
                className="grid grid-cols-3 gap-2 rounded-2xl border border-white/15 bg-gray-950/80 p-2 shadow-2xl backdrop-blur-md"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
              >
                {isStudy && <p role="status" className="col-span-3 text-center text-xs text-white">{n} {n === 1 ? 'corner' : 'corners'}</p>}
                <button
                  type="button"
                  onClick={placeCenterVertex}
                  disabled={isStudy && n >= 128 && !canConnect}
                  className={`col-span-3 min-h-12 rounded-xl px-3 py-2 text-sm font-black shadow-lg disabled:opacity-50 ${canConnect ? 'bg-emerald-400 text-slate-950 shadow-emerald-500/25' : 'bg-amber-500 text-slate-950 shadow-amber-500/25'}`}
                >
                  {placeLabel}
                </button>
                <button
                  type="button"
                  onClick={undoDrawingPoint}
                  disabled={n === 0}
                  className="min-h-11 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-slate-950 shadow-lg disabled:cursor-not-allowed disabled:bg-slate-600 disabled:text-white/50"
                >
                  {isStudy ? 'Undo last corner' : 'Undo'}
                </button>
                <button
                  type="button"
                  onClick={cancelDrawing}
                  className="min-h-11 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-white shadow-lg ring-1 ring-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={finishDrawing}
                  disabled={!canFinish}
                  className="min-h-11 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-amber-500/25 disabled:cursor-not-allowed disabled:bg-slate-600 disabled:text-white/50 disabled:shadow-none"
                >
                  Finish
                </button>
              </div>
            </div>
          </>
        );
      })()}

      {/* Context-sensitive hints bar */}
      {hasDrawingTool && (() => {
        const n = drawingPoints.length;
        const tool = activeSitePlannerTool!;
        const label = activeToolProperties?.parking_layout_version === 1 ? 'Parking lot' : activeToolProperties?.ground_surface_material ? 'Ground surface' : activeToolProperties?.cartography_study ? 'Land-use zone' : getToolDisplayLabel(tool);
        const min = minPointsForTool(tool);
        const linear = isLinearTool(tool);
        const bridge = tool === 'road' && modularBridgeProgramFor(activeToolProperties?.road_selected_variant_id);
        const isStudy = activeToolProperties?.cartography_study === true;

        let measurement = '';
        if (n >= 2 && linear) {
          measurement = formatDistance(polylineLength(fitBridgeDrawingSpan(drawingPoints, activeToolProperties)));
        } else if (n >= 3 && !linear) {
          measurement = formatDrawingArea(polygonAreaM2(drawingPoints));
        }

        let mobileHint: string;
        if (n === 0) {
          mobileHint = bridge ? 'Center the crosshair, then tap Place bridge start' : 'Center the crosshair, then tap Place First Vertex';
        } else if (n < min) {
          mobileHint = bridge ? 'Move the crosshair toward the other side. The span fits automatically.' : linear
            ? `${n} waypoint${n > 1 ? 's' : ''} - need ${min} min - move under crosshair`
            : `${n} point${n > 1 ? 's' : ''} - need ${min} min - move under crosshair`;
        } else if (!linear && centerNearStartVertex) {
          mobileHint = `${n} points${measurement ? ` - ${measurement}` : ''} - near start vertex - connect to finish`;
        } else if (linear) {
          mobileHint = `${n} waypoint${n > 1 ? 's' : ''}${measurement ? ` - ${measurement}` : ''} - tap Finish when ready`;
        } else {
          mobileHint = `${n} points${measurement ? ` - ${measurement}` : ''} - move crosshair near start or tap Finish`;
        }

        let desktopHint: string;
        if (n === 0) {
          desktopHint = `Click to place first ${label} point | Drag to pan | Right-drag to orbit | Scroll to zoom`;
        } else if (n < min) {
          desktopHint = `${n} point${n > 1 ? 's' : ''} - need ${min} min - Drag to pan - Backspace to undo`;
        } else {
          desktopHint = `${n} points${measurement ? ` - ${measurement}` : ''} - Drag to pan - Double-click or Enter to finish - Esc to cancel`;
        }
        if (streetPreparationProblem) {
          mobileHint = `${n} points kept · Review ground to enable the detailed street`;
          desktopHint = `${n} points${measurement ? ` - ${measurement}` : ''} · Review ground to enable 3D and finish · Esc to cancel`;
        } else if (tool === 'road' && streetApproachLabel) {
          mobileHint = `${mobileHint} · ${streetApproachLabel}`;
          desktopHint = `${desktopHint} · ${streetApproachLabel}`;
        }

        return (
          <>
            <div className={`${streetDrawingNotice ? 'hidden' : ''} pointer-events-none absolute left-1/2 bottom-40 z-30 max-w-[90vw] -translate-x-1/2 rounded-lg bg-gray-900/90 px-4 py-2 text-center text-xs text-white backdrop-blur-sm border border-amber-500/30 sm:hidden`}>
              {mobileHint}
            </div>
            {isStudy ? <div className="absolute bottom-24 left-1/2 z-30 hidden -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg bg-gray-900/90 px-3 py-2 text-xs text-white sm:flex"
              onPointerDown={event=>event.stopPropagation()} onPointerUp={event=>event.stopPropagation()}>
              <p role="status" className="px-2">{n} {n === 1 ? 'corner' : 'corners'}</p>
              <button type="button" disabled={n===0} onClick={undoDrawingPoint} className="min-h-11 rounded-lg bg-white px-3 font-semibold text-slate-950 disabled:opacity-50">Undo last corner</button>
              <button type="button" disabled={n<min} onClick={finishDrawing} className="min-h-11 rounded-lg bg-[#c9ff3d] px-3 font-bold text-slate-950 disabled:opacity-50">Finish</button>
              <button type="button" onClick={cancelDrawing} className="min-h-11 rounded-lg bg-slate-700 px-3 font-semibold">Cancel</button>
            </div> : <div className="pointer-events-none absolute left-1/2 bottom-24 z-30 hidden -translate-x-1/2 rounded-lg bg-gray-900/90 px-4 py-2 text-center text-xs text-white backdrop-blur-sm border border-amber-500/30 sm:block">
              {desktopHint}
              {drawingPoints.length >= min && (
                <button type="button" onClick={finishDrawing} disabled={Boolean(streetPreparationProblem)} className="pointer-events-auto ml-3 rounded bg-[#c9ff3d] px-3 py-1 font-bold text-black disabled:opacity-40">
                  Finish drawing
                </button>
              )}
            </div>}
          </>
        );
      })()}

      {!hasDrawingTool && streetViewPegman && (
        <div className="absolute left-1/2 top-28 z-30 max-w-[min(38rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl border-2 border-[#151515] bg-[#fff9ec]/95 px-3 py-1.5 text-center text-xs font-semibold text-[#151515] shadow-[4px_4px_0_0_#151515] backdrop-blur-xl">
          {streetViewPegman?.position
            ? 'Arrow keys to rotate view | Esc to remove pegman'
            : 'Click to place street view camera'}
        </div>
      )}

      {/* 3D Globe badge + pitch + LOD status â€” offset below back button */}
      {!walkMode && !entrancePick && !hasDrawingTool && !streetViewPegman && !measureModeActive && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 hidden max-w-[min(38rem,calc(100%-36rem))] -translate-x-1/2 rounded-xl border border-slate-300 bg-white/95 px-3 py-2 text-center text-xs font-medium text-slate-700 shadow-lg backdrop-blur-xl select-none lg:block">
          {detailEditing ? (detailInteraction?.moving ? 'Click the map to move this item · Esc to cancel' : detailInteraction?.editing ? 'Use Move, Rotate or Delete in the panel · Click another item to select it' : 'Choose an item to place · Click a placed item to edit · Drag to pan · Scroll to zoom')
            : selectedInspectionZone && importedModelIds.has(selectedRenderedBuildingId ?? '')
            ? 'Imported GLB | Drag the Move handle to reposition | Drag the amber handle or Q/E to rotate | Esc to deselect'
            : selectedEditLabel
            ? `Drag to move | Use the panel to change ${selectedEditLabel} or rotate | Esc to deselect`
            : siteZones.some(zone => zone.id === selectedZoneId && isFixedNativeScene(zone.properties))
            ? 'Fixed-size model | Drag to move | Use the reshape panel to rotate | Esc to deselect'
            : siteZones.some(zone => zone.id === selectedZoneId && hasFixedBuildingFootprint(assetForZone(zone)))
            ? 'Drag the Move handle to move | Use Rotation to turn the fixed footprint | Esc to deselect'
            : siteZones.some(zone => zone.id === selectedZoneId && zone.properties?.native_home_plot === true)
            ? 'Drag the Move handle to reposition this house | Use the reshape panel to resize or rotate | Esc to deselect'
            : siteZones.some(zone => zone.id === selectedZoneId && zone.properties?.pick_place_asset)
            ? 'Drag to move | Use the reshape panel to resize or rotate | 3D updates automatically after saving | Esc to deselect'
            : selectedBuildingId && selectedZoneId
            ? '3D model selected | Edit type/floors in the panel, then Regenerate | Drag body/vertices or amber handle to move/reshape/rotate | Delete removes the model | Esc to deselect'
            : selectedBuildingId
            ? '3D model selected | Delete/Backspace to remove | Esc to deselect'
            : selectedZoneId
            ? 'Drag body to move | Drag vertices to reshape | Drag amber handle or Q/E to rotate buildings | WASD/Arrows to nudge relative to view | Ctrl+C/Ctrl+V or toolbar Copy/Paste | Delete to remove'
            : 'Click to select · Drag to pan · Right-drag to orbit · Scroll to zoom · Arrow keys to move'}
        </div>
      )}

      {!captureOverlaysHidden && !interactionPaused && !hasDrawingTool && gpuAdviceNeeded(gpuCheck, gpuAdviceDismissed) && gpuCheck && <div className="pointer-events-none absolute left-4 right-4 top-48 z-40 sm:left-1/2 sm:right-auto sm:top-28 sm:-translate-x-1/2">
        <GpuAdviceNotice check={gpuCheck} quality={workingQuality} onDismiss={dismissGpuAdvice}
          onEconomy={() => { setWorkingStats(null); changeWorkingQuality('economy'); }} />
      </div>}
      <div className={pinned ? 'hidden' : 'pointer-events-none absolute top-32 left-4 right-4 z-20 flex items-center gap-2 overflow-x-auto [&>*]:pointer-events-auto [&>*]:shrink-0 sm:top-16 sm:right-4'}>
        <div className="rounded-full border-2 border-[#151515] bg-[#c9ff3d] px-3 py-1.5 shadow-[3px_3px_0_0_#151515] backdrop-blur-xl">
          <span className="text-[11px] font-black uppercase text-[#151515]">3D Globe</span>
        </div>
        <WorkingViewPerformance quality={workingQuality} onQuality={quality => {setWorkingStats(null); changeWorkingQuality(quality);}} onOpen={open => {setWorkingStats(null); setShowPerformance(open);}} stats={workingStats} />
        <div className={`rounded-full border-2 border-[#151515] bg-[#fff9ec]/95 px-3 py-1.5 text-[11px] font-black uppercase shadow-[3px_3px_0_0_#151515] backdrop-blur-xl ${cameraElevationBadge.textClass}`}>
          {cameraElevation}° {cameraElevationBadge.label}
        </div>
        <button
          type="button"
          disabled={walkMode !== null}
          onClick={() => {
            const camera = cameraRef.current;
            const hit = focusedSiteAnchorRef.current ?? raycastSurfacePoint(0, 0);
            if (!camera || !hit) return;
            markUserInteracted();
            const [lng, lat] = hit.lngLat;
            const surface = new THREE.Vector3();
            WGS84_ELLIPSOID.getCartographicToPosition(lat * DEG_TO_RAD, lng * DEG_TO_RAD, hit.height, surface);
            const planView = cameraElevation < 85;
            const nextPitch = planView ? 0 : DEFAULT_INITIAL_CAMERA_PITCH_DEGREES;
            const currentFov = camera instanceof THREE.PerspectiveCamera ? camera.fov : WORKING_VIEW_FOV_DEGREES;
            const nextDistance = distanceForFieldOfView(camera.position.distanceTo(surface), currentFov,
              planView ? PLAN_VIEW_FOV_DEGREES : WORKING_VIEW_FOV_DEGREES);
            const height = Math.max(20, nextDistance * Math.cos(nextPitch * DEG_TO_RAD));
            applyCameraPose({ ...computeCameraPose(lat, lng, height, hit.height, nextPitch), planView });
            hasAppliedSettledViewRef.current = true;
            setIsInitialCameraApplied(true);
            revealCanvasAfterPose();
          }}
          className="rounded-full border-2 border-[#151515] bg-[#fff9ec]/95 px-3 py-1.5 text-[11px] font-black uppercase shadow-[3px_3px_0_0_#151515] hover:bg-white"
          title={cameraElevation >= 85 ? 'See your community from an angle' : 'Look straight down to draw and resize footprints'}
        >
          {cameraElevation >= 85 ? '3D view' : 'Top view'}
        </button>
        {walkControlTarget !== undefined ? (walkControlTarget && createPortal(
          <div className="grid gap-2" data-exploring-360={pinned ? '' : undefined}>
          <button type="button" disabled={Boolean(!isInitialCameraApplied || detailEditing || entrancePick || placementDraft || hasDrawingTool || streetViewPegman || measureModeActive || viewMode === 'active' || viewMode === 'pick')}
            onClick={() => {
              if (pinned) leaveWalk();
              else if (viewMode === 'pin') cancelWalkPick();
              else {
                markUserInteracted();
                onZoneSelected(null);
                const source = exploreSource.current();
                if (onExplore360 && source) onExplore360(source);
                else { setWalkPickError(''); setWalkMode('pin'); }
              }
            }}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-slate-900 bg-white px-3 py-2 text-sm font-bold text-slate-950 hover:bg-lime-100 disabled:opacity-50"
            title={onExplore360 ? 'Compare before and after with a Documentary 360° render' : 'Drop a pin to look around in live 3D for free'}>
            <MapPin size={18} aria-hidden="true" />{pinned ? 'Return to map' : viewMode === 'pin' ? 'Cancel 360° pin' : '360° view'}
          </button>
          <button type="button" data-tour="walk-btn"
            disabled={Boolean(pinned || viewMode === 'pin' || detailEditing || entrancePick || placementDraft || hasDrawingTool || streetViewPegman || measureModeActive)}
            onClick={() => {
              if (walkMode === 'active') leaveWalk();
              else if (walkMode === 'pick') setWalkMode(null);
              else { onZoneSelected(null); setWalkPickError(''); setWalkMode('pick'); }
            }}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 py-2 text-sm font-bold text-slate-950 hover:bg-lime-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            title="Explore your community at walking height">
            <Footprints size={20} aria-hidden="true" />
            {viewMode === 'active' ? 'Exit walk' : viewMode === 'pick' ? 'Cancel walk' : 'Walk'}
          </button></div>, walkControlTarget)) : (!walkMode && !entrancePick && !placementDraft && !hasDrawingTool && !streetViewPegman && !measureModeActive && (
          <button type="button" onClick={() => { onZoneSelected(null); setWalkPickError(''); setWalkMode('pick'); }}
            className="rounded-full border-2 border-[#151515] bg-[#c9ff3d] px-3 py-1.5 text-[11px] font-black uppercase text-[#151515] shadow-[3px_3px_0_0_#151515] hover:bg-[#dcff81]"
            title="Explore the development at walking height">Walk</button>
        ))}
        {!areTilesDisplayReady && (
          <div className="flex items-center gap-1.5 rounded-full border-2 border-[#151515] bg-[#fff9ec]/95 px-3 py-1.5 shadow-[3px_3px_0_0_#151515] backdrop-blur-xl">
            <div className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-[10px] font-black uppercase text-[#151515]/70">Loading tiles...</span>
          </div>
        )}
        {selectedInspectionZone && !groundSurfaceFor(selectedInspectionZone) && isBuildingZoneType(selectedInspectionZone.zone_type) && (
          <button
            type="button"
            onClick={() => {
              setZoneOverlaysVisible(false);
              void requestProjectFrame([{ ...selectedInspectionZone, coordinates: selectedInspectionZone.coordinates as [number, number][] }], 'manual');
            }}
            className="rounded-full border-2 border-[#151515] bg-[#c9ff3d] px-3 py-1.5 text-[11px] font-black uppercase text-[#151515] shadow-[3px_3px_0_0_#151515] backdrop-blur-xl transition hover:bg-[#d8ff72]"
            title="Hide planning polygons and focus on the selected building"
          >
            Focus building
          </button>
        )}
        {!walkMode && selectedInspectionZone && buildingGroundingIssues.some(issue =>
          isBuildingAccessAdvisory(issue.reason) && (selectedInspectionZone.building_id === issue.buildingId
            || selectedInspectionZone.building_ids?.includes(issue.buildingId))) && (
          <button type="button" onClick={() => setShowEntranceReview(true)}
            className="min-h-11 rounded-full border-2 border-[#151515] bg-[#fff9ec] px-3 py-1.5 text-[11px] font-bold text-slate-900">
            Review entrances
          </button>
        )}
        {!walkMode && selectedInspectionZone?.zone_type === 'green_space' && (
          <button type="button" onClick={() => {
            let start = nativeParkWalkStartForZone(terrainZonesRef.current, selectedInspectionZone.id);
            if (!start && !selectedInspectionZone.properties?.green_space_native_layout) {
              const [lng, lat] = computeCentroid(selectedInspectionZone.coordinates);
              const height = authoredCameraGround(terrainZonesRef.current, lng, lat, terrainElevation);
              start = { lng, lat, groundHeight: height, heading: 0 };
            }
            if (start) { onZoneSelected(null); setSelectedBuildingId(null); activateWalkAtPose(start); }
            else { setWalkPickError('The park’s detailed model and ground must finish loading before walking.'); setWalkMode('pick'); }
          }} className="rounded-full border-2 border-[#151515] bg-[#c9ff3d] px-3 py-1.5 text-[11px] font-black uppercase text-[#151515] shadow-[3px_3px_0_0_#151515] hover:bg-[#dcff81]"
            title="Start on a dry park path">
            Walk in park
          </button>
        )}
        {siteZones.length > 0 && (
          <button
            type="button"
            onClick={() => {
              void requestProjectFrame(siteZones.map(zone => ({ ...zone, coordinates: zone.coordinates as [number, number][] })), 'manual');
            }}
            className="rounded-full border-2 border-[#151515] bg-[#fff9ec]/95 px-3 py-1.5 text-[11px] font-black uppercase text-[#151515] shadow-[3px_3px_0_0_#151515] backdrop-blur-xl transition hover:bg-white"
            title="Focus the camera on this development"
          >
            Focus plan
          </button>
        )}
        {mapToolsTarget && createPortal(<>
        {hasPlaceableModels && (
          <button
            type="button"
            onClick={handleBuildingModelsVisibilityToggle}
            aria-pressed={buildingModelsVisible}
            className={`min-h-11 w-full rounded-lg border-2 border-[#151515] px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
              buildingModelsVisible
                ? 'bg-[#c9ff3d] text-[#151515]'
                : 'bg-[#fff9ec]/95 text-[#151515]/50'
            }`}
            title={buildingModelsVisible ? 'Hide generated 3D models' : 'Show generated 3D models'}
          >
            {buildingModelsVisible ? '3D Models On' : 'Show 3D Models'}
          </button>
        )}
        {siteZones.some((zone) => zone.zone_type !== 'site_boundary') && (
          <button
            type="button"
            onClick={() => setZoneOverlaysVisible((visible) => !visible)}
            className={`min-h-11 w-full rounded-lg border-2 border-[#151515] px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
              zoneOverlaysVisible
                ? 'bg-[#fff9ec]/95 text-[#151515]'
                : 'bg-[#c9ff3d] text-[#151515]'
            }`}
            title={zoneOverlaysVisible ? 'Hide planning polygons for a clean 3D view' : 'Show editable planning polygons'}
          >
            {zoneOverlaysVisible ? 'Plan Overlay' : 'Clean 3D'}
          </button>
        )}
        {getActiveSiteBoundary(allSiteZones) && onPrepareGround && <button className="min-h-11 w-full rounded-lg border-2 border-[#151515] bg-white px-3 text-sm font-semibold hover:bg-[#fff9ec] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={() => setShowGroundReview(true)}>Review ground</button>}
        {mapCleanupAvailable && (
          <button
            type="button"
            className="min-h-11 w-full rounded-lg border-2 border-[#151515] bg-white px-3 text-sm font-semibold"
            disabled={Boolean(interactionPaused || placementDraft || hasDrawingTool || measureModeActive)}
            onClick={() => { onZoneSelected(null); setShowMapCleanup(true); }}
          >
            Map cleanup
          </button>
        )}
        </>, mapToolsTarget)}
        {(sharedGroundState.status === 'sampling' || sharedGroundState.status === 'unavailable' || Boolean(sharedGroundState.snapshot?.excludedCells?.length)) && (
          <span role="status" className="max-w-sm rounded-xl border-2 border-[#151515] bg-[#fff9ec]/95 px-3 py-1.5 text-[11px] font-bold text-[#151515]">
            {groundReadinessMessage(sharedGroundState)}
          </span>
        )}
        {sharedGroundState.status === 'ready' && groundAlerts.length > 0 && (
          <button type="button" onClick={() => setShowBuildingGroundProblems(true)} className="min-h-11 rounded-full border-2 border-amber-700 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-slate-900">
            Check building ground
          </button>
        )}
      </div>
    </div>
  );
}
