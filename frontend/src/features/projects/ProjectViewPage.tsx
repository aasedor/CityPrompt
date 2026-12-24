import { customStreetProperties, readCustomSection } from '@/features/pickPlace/customStreetSection';
import { useStreetNames } from '@/features/referenceLayers/useStreetNames';
import { StreetNamesControl } from '@/features/referenceLayers/StreetNamesControl';
import { StreetTypesControl } from '@/features/referenceLayers/StreetTypesControl';
import { useStreetTypes } from '@/features/referenceLayers/useStreetTypes';
import { fitCoordinates } from '@/features/pickPlace/DesignFitControls';
import { nativeParkEditProperties, nativeParkFitProblem } from '@/features/parks/nativeParkRegistry';
import {ProjectDetailEditor,useProjectDetails} from '@/features/parks/ProjectDetailEditor';
import { DetailPlacementPanel } from '@/features/parks/DetailPlacementPanel';
import { useDetailPlacement } from '@/features/parks/useDetailPlacement';
import { detailPlacementSupport } from '@/features/parks/safetyPlacement';
import type { ProjectDetails } from '@/features/parks/projectBenches';
import { api } from '@/services/api';
import { readBrowserPreference, writeBrowserPreference } from '@/utils/browserPreferences';
import { canonicalParkAsset } from '@/features/pickPlace/canonicalParkPlacement';
import { canonicalBuildingAsset } from '@/features/pickPlace/canonicalBuildingPlacement';
import { canonicalStreetAsset } from '@/features/pickPlace/canonicalStreetPlacement';
import { streetFacingDegrees } from '@/features/pickPlace/streetFacing';
import { catalogueZoneForBuilding } from '@/features/pickPlace/catalogueDeletion';
import { lazy, Suspense, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeft, Camera, CheckCircle, FileDown, Layers3, MapPin, Share2, Sparkles, Trash2, Trees, Video, Wand2, X } from 'lucide-react';
import { buildingsApi, projectsApi, rendersApi, resolveApiFileUrl, siteZonesApi, videoRenderApi } from '@/services/api';
import { withParkSite, fittedSite } from '@/features/designCreator/parkSite';
import { parkFrame, type ParkFrame } from '@/features/designCreator/parkFrame';
import type { SavedRender, SiteZone } from '@/types';
import { AIGenerateModal } from '@/components/buildings/AIGenerateModal';
import { LegoAssemblyPreview } from '@/features/legoAssembly/LegoAssemblyPreview';
import { AddBuildingModal } from '@/components/buildings/AddBuildingModal';
import { ShareModal } from '@/components/sharing/ShareModal';
import { SiteMenuSections } from '@/features/projects/SiteMenuSections';
import { TeammateChangesBanner, VersionsPanel } from '@/features/projectVersions/VersionsPanel';
import { describeTeammateChanges, useTeammateChanges } from '@/features/projectVersions/teammateChanges';
import { useDailyVersion, versionBeforeBulkChange } from '@/features/projectVersions/automaticVersions';
import { SitePlannerToolbar } from '@/components/viewer/SitePlannerToolbar';
import { PlacementPalette } from '@/features/pickPlace/PlacementPalette';
import { ReshapePanel } from '@/features/pickPlace/ReshapePanel';
import { validDesign } from '@/features/designCreator/design';
import { GenericPlanningInformation } from '@/features/pickPlace/GenericPlanningInformation';
import { selectionDistrict } from '@/features/pickPlace/selectionDistrict';
import { reportSelections } from '@/features/studentReports/selectionSchedules';
import { zoningBounds, zoningCoverageProblem } from '@/features/referenceLayers/zoningLabels';
import { buildingOnlySelectionCoordinates } from '@/features/pickPlace/buildingOnlySelection';
import { parkOutlineProblem } from '@/features/pickPlace/parkOutline';
import { flexibleParkFitProblem, isFlexiblePark } from '@/features/parks/flexibleParkFit';
import { StreetRoutePanel } from '@/features/pickPlace/StreetRoutePanel';
import { duplicateStreet } from '@/features/pickPlace/duplicateStreet';
import { streetConnectionProblem } from '@/features/pickPlace/streetConnectionProblem';
import { publicRoadConnectionFits } from '@/features/pickPlace/publicRoadConnection';
import { ConnectionEditor } from '@/features/pickPlace/ConnectionEditor';
import {NEW_GROUND_SURFACE_PROPERTIES,groundSurfaceFor,groundSurfaceProblem,isUnassignedGroundSurface,chooseGroundSurface,offsetGroundSurface} from '@/features/groundSurfaces/groundSurfaces';
import {GroundSurfacePanel} from '@/features/groundSurfaces/GroundSurfacePanel';
import { DrawnParkingPanel } from '@/features/parks/DrawnParkingPanel';
import { drawnParkingProperties, isDrawnParking, parkingOutlineProblem } from '@/features/parks/drawnParking';
import type { EntrancePickRequest } from '@/features/pickPlace/pickBuildingEntrance';
import { TerraceEditor } from '@/features/pickPlace/TerraceEditor';
import { saveAutomaticParkGround } from '@/features/pickPlace/saveAutomaticParkGround';
import { TerraceSummary } from '@/features/pickPlace/TerraceSummary';
import { CALGARY_LOCAL_PLACEMENT, isFixedSectionStreet, streetCoordinateUpdate, streetRouteProblem, streetSectionWidth } from '@/features/pickPlace/streetPlacement';
import { assetForZone, placeAsset, placementProperties, type PlaceAssetId } from '@/features/pickPlace/catalogue';
import { placementProblem, rectangleAt } from '@/features/pickPlace/geometry';
import { nativeStreetRouteProblem } from '@/components/viewer/globe/nativeStreetPilot';
import { brtConnectionProblem } from '@/features/pickPlace/brtConnections';
import { specialistConnectionProblem } from '@/features/pickPlace/specialistConnections';
import { snapConnectedStreetEdit, streetEditConnectionCheck } from '@/features/pickPlace/streetEditConnections';
import { isAxiosError } from 'axios';
import { snapPlacement } from '@/features/pickPlace/snapPlacement';
import { snapStreetBoundaryPlacement, streetBoundaryEditCoordinates } from '@/features/pickPlace/streetBoundaryPlacement';
import { useAutomatic3D } from '@/features/pickPlace/useAutomatic3D';
import type { PlacementDraft } from '@/features/pickPlace/GlobePlacementPreview';
import { generatedPlacementDraft, parkPlacementDraft, placementDraftProperties } from '@/features/pickPlace/generatedPlacement';
import { HistoryPanel } from '@/components/viewer/HistoryPanel';
import { GlobeAIRenderPanel } from '@/components/viewer/globe/GlobeAIRenderPanel';
import { VideoGeneratePanel, type VideoAttempt } from '@/components/viewer/VideoGeneratePanel';
import { buildPeopleDirection } from '@/features/people/peopleActions';
import { captureCompleteVideoFrame, type VideoCaptureScene } from '@/components/viewer/videoCaptureInventory';
import type { VideoRouteCaptureRequest, VideoRouteCaptureResult } from '@/components/viewer/videoRouteControls';
import { nearestAspectRatio } from '@/components/viewer/globe/useGlobeAIRender';
import type { StreetCaptureResult } from '@/components/viewer/useStreetViewRender';
import { useGlobeCamera } from '@/components/viewer/globe/useGlobeCamera';
import { ZonePropertiesPanel, useZonePropertiesReload } from '@/components/viewer/ZonePropertiesPanel';
import { AIRenderPanel } from '@/components/viewer/AIRenderPanel';
import { RenderResultModal } from '@/components/viewer/RenderResultModal';
import { RenderEditModal } from '@/components/viewer/RenderEditModal';
import { StreetViewPanel } from '@/components/viewer/StreetViewPanel';
import { ProjectPdfDownloadButton } from './ProjectPdfDownloadButton';
import { StudioControls, StudioDialog, StudioSaveStatus, StudioToolSheet } from './StudioControls';
import { polygonOutlineProblem } from '@/utils/polygonOutline';
import { useViews360 } from '@/features/presentationStudy/useViews360';
import { pinNumber, type Saved360, type Job360 } from '@/features/presentationStudy/viewRecords';
import { ReadOnlyProject } from './ReadOnlyProject';
import { StudentWorkflowNav, StudentStepPanel, studentLandscapeNeedsRefresh, studentStreetAccessNotice, type StudentStep } from './StudentWorkflow';
import {
  currentShadowHours, minuteLabel, useShadowTool, type CalculateShadowHours,
  type CaptureDesignShadows, type ShadowArea,
} from '@/features/presentationStudy/shadowStudySettings';
import { computeCentroid } from '@/components/viewer/mapEngine/geoUtils';
import type { EditorFrame } from '@/components/viewer/globe/direct3dCapture';
import { defaultStudentStep } from './studentNavigation';
import { StudentPlanningReport } from '@/features/studentReports/StudentPlanningReport';
import { collectPolicyMapEvidence } from '@/features/studentReports/policyMapEvidence';
import { resolveManualParkAccess } from '@/components/viewer/globe/parkAccessConnections';
import { useReferenceLayers } from '@/features/referenceLayers/useReferenceLayers';
import { ZoningLabelsControls } from '@/features/referenceLayers/ZoningLabelsControls';
import { SiteAssessmentPanel, useSiteAssessment } from '@/features/referenceLayers/SiteAssessmentPanel';
import { ZoningStudyPanel } from '@/features/referenceLayers/ZoningStudyPanel';
import { useStudyMapDrawing } from '@/features/referenceLayers/useStudyMapDrawing';
import { studyMetadata } from '@/features/referenceLayers/zoningStudy';
import { useZoningLabels } from '@/features/referenceLayers/useZoningLabels';
import { useMapExploration } from '@/features/referenceLayers/useMapExploration';
import { useLocalAreaPolicy } from '@/features/policyPlans/useLocalAreaPolicy';
import { LocalAreaPlanPanel } from '@/features/policyPlans/LocalAreaPlanPanel';
import { PolicyDetailsCard } from '@/features/policyPlans/PolicyDetailsCard';
import { useCityPolicyMaps } from '@/features/policyPlans/useCityPolicyMaps';
import { CityPolicyMapsPanel, POLICY_MAP_GROUPS, TRANSIT_MAP_GROUPS } from '@/features/policyPlans/CityPolicyMapsPanel';
import { CityPolicyDetailsCard } from '@/features/policyPlans/CityPolicyDetailsCard';
import { ZoningCatalogueCard } from '@/features/zoningCatalogue/ZoningCatalogueCard';
import { resolveZoneInspection } from '@/features/zoningCatalogue/zoningInspection';
import type { ZoneInspection } from '@/features/zoningCatalogue/types';
import { existingTransport } from '@/features/referenceLayers/existingTransport';
import { ReferenceLayersPanel } from '@/features/referenceLayers/ReferenceLayersPanel';
import { usePublicDataLayers } from '@/features/publicData/usePublicDataLayers';
import { COMMUNITY_LAYER_ID } from '@/features/publicData/communityProfile';
import type { ReferenceSelection } from '@/features/referenceLayers/referenceInspection';
import { CITY_DATASET_IDS, CITY_REFERENCE_IDS, DEMOGRAPHIC_DATASET_IDS, DEMOGRAPHIC_REFERENCE_IDS, PublicDataLayersPanel } from '@/features/publicData/PublicDataLayersPanel';
import { SiteElevation } from '@/features/referenceLayers/SiteElevation';
import { ShapefileImportButton } from './ShapefileImportButton';
import { ProjectExportButton } from '@/features/projectExport/ProjectExportButton';
import { LayersPanel } from './LayersPanel';
import { OnboardingTour } from '@/components/viewer/OnboardingTour';
import type { AIRenderResult } from '@/components/viewer/useAIRender';
import { useViewerStore } from '@/store';
import { useSiteZones } from '@/hooks/useSiteZones';
import { useUndoRedoKeyboard } from '@/hooks/useUndoRedoKeyboard';
import { parsePersistedCenterline, rebufferRoadOnUpdate } from '@/utils/roadGeometry';
import { ImageLightbox } from '@/components/ui/ImageLightbox';
import { getRenderImageKey, saveRenderedImage } from '@/utils/renderPersistence';
import { savedRenderNotice } from '@/utils/renderPresentation';
import { SavedRenderCard } from './SavedRenderCard';
import { AnimateRenderButton } from '@/components/viewer/AnimateRenderButton';
import { isTextEntryTarget } from '@/utils/domEvents';
import { getActiveSiteBoundary, siteBoundaryForFootprint } from '@/utils/siteBoundary';
import { applyStreetCameraProjection } from '@/components/viewer/globe/streetRenderProfile';
import { authoredCameraGround } from '@/components/viewer/globe/authoredCameraGround';
import { isPersistedZoneId } from '@/utils/zoneIdentity';
import {
  deriveCityPromptWorkflow,
} from '@/features/workflow/cityPromptWorkflow';
import { withModeledBuildingRenderZones } from '@/components/viewer/globe/modelRenderZones';
import { filterBuildingsForVisibleCommunity3DScope } from '@/features/community3d/community3d';
import type {
  Direct3DCaptureBundle,
  Direct3DCaptureOptions,
} from '@/components/viewer/globe/direct3dCapture';

const PLAN_LAYER_PREFIX = 'Plan — ';
const DesignCreator = lazy(()=>import('../designCreator/DesignCreator').then(m=>({default:m.DesignCreator})));
const SitePlannerMap = lazy(() => import('@/components/viewer/SitePlannerMap').then((module) => ({ default: module.SitePlannerMap })));
const GlobeSitePlannerMap = lazy(() => import('@/components/viewer/globe/GlobeSitePlannerMap').then((module) => ({ default: module.GlobeSitePlannerMap })));
const ShadowStudyPanel = import.meta.env.VITE_SHADOW_STUDY === '1'
  ? lazy(() => import('@/features/presentationStudy/ShadowStudyPanel')) : null;
const ShadowHoursControls = import.meta.env.VITE_SHADOW_STUDY === '1'
  ? lazy(() => import('@/features/presentationStudy/ShadowHoursControls')) : null;
const ViewPicker = lazy(() => import('@/features/presentationStudy/ViewPicker'));
const SavedView360 = lazy(() => import('@/features/presentationStudy/SavedView360'));
const Explore360 = lazy(() => import('@/features/presentationStudy/Explore360'));
const BeforeAfterPanel = import.meta.env.VITE_BEFORE_AFTER === '1'
  ? lazy(() => import('@/features/presentationStudy/BeforeAfterPanel')) : null;

function useEnabledShadowProposal(siteZones: SiteZone[], visibleZones: SiteZone[], visibleBuildings: unknown, renderDetailsRevision: number | undefined) {
  const shadowDesign = useMemo(() => JSON.stringify([visibleZones, visibleBuildings, renderDetailsRevision]),
  [visibleZones, visibleBuildings, renderDetailsRevision]);
  const shadowAreas = useMemo<ShadowArea[]>(() => {
    const boundary = getActiveSiteBoundary(siteZones);
    const area = (zone: SiteZone, id: string, label: string): ShadowArea => ({
      id, label, coordinates: zone.coordinates.map(([longitude, latitude]) => [longitude, latitude] as const),
    });
    return [
      ...(boundary ? [area(boundary, 'site', 'Site boundary')] : []),
      ...visibleZones.filter(zone => zone.zone_type === 'green_space').map((zone, index) =>
        area(zone, zone.id, zone.properties?.map_label || zone.name || 'Park or open space ' + (index + 1))),
    ];
  }, [siteZones, visibleZones]);
  return { shadowDesign, shadowAreas };
}
const inactiveShadowProposal = { shadowDesign: '', shadowAreas: [] as ShadowArea[] };
const useShadowProposal = import.meta.env.VITE_SHADOW_STUDY === '1'
  ? useEnabledShadowProposal : () => inactiveShadowProposal;

function MapLoadingFallback({ mode }: { mode: '2D' | '3D' }) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-slate-950 text-sm font-semibold text-white" role="status">
      Loading {mode} site…
    </div>
  );
}

function planLayerStorageKey(projectId: string): string {
  return `cityprompt:active-plan-layer:${projectId}`;
}

export function ProjectViewPage() {
  const { id } = useParams<{ id: string }>();
  const { data: project, isLoading, error: projectError, refetch: reloadProject } = useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsApi.get(id!),
    enabled: !!id,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const hasGenerating = data.buildings?.some(
        (b: { generation_status?: string }) => b.generation_status === 'generating'
      );
      return hasGenerating ? 3000 : 10 * 60 * 1000;
    },
  });
  const [placementDraft, setPlacementDraft] = useState<PlacementDraft | null>(null);
  const [drawnPark,setDrawnPark]=useState<{project:string;coordinates:number[][];height?:number;parcel:ParkFrame}|null>(null);
  const [creatorZone,setCreatorZone]=useState<string|null>(null);
  const [advancedZoneId, setAdvancedZoneId] = useState<string | null>(null);
  const placementPending = useRef(false);
  const [showAddBuilding, setShowAddBuilding] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const shadowTool = useShadowTool(id);
  const setShadowOpen = import.meta.env.VITE_SHADOW_STUDY === '1' ? shadowTool?.setShadowOpen : undefined;
  const shadowSettings = shadowTool?.shadowSettings;
  const shadowRun = shadowTool?.shadowRun;
  const [explore, setExplore] = useState<import('@/features/presentationStudy/Explore360').ExploreSession | null>(null);
  const [showBeforeAfter, setShowBeforeAfter] = useState(false);
  const closeBeforeAfter = useCallback(() => setShowBeforeAfter(false), []);
  const [showReferenceLayers, setShowReferenceLayers] = useState(false);
  const [showPlanningReport, setShowPlanningReport] = useState(false);
  const [editingBenchDetails, setEditingBenchDetails] = useState(false);
  const [editingProjectDetails,setEditingProjectDetails]=useState(false);
  const [showDetailCatalogue, setShowDetailCatalogue] = useState(false);
  const projectDetails=useProjectDetails(id);
  const detailPlacement = useDetailPlacement(projectDetails.data, async next => {
    const response = await api.put<ProjectDetails>(`/api/v1/projects/${id}/details`, {
      expected_revision: next.revision, benches: next.benches, trees: next.trees,
      props: next.props, surfaces: next.surfaces,
    });
    queryClient.setQueryData(['project-details', id], response.data);
    return response.data;
  }, id, (asset,pose)=>detailPlacementSupport(asset,pose,siteZones.map(zone=>zone.id)));
  const closePlanningReport = useCallback(() => setShowPlanningReport(false), []);
  const references = useReferenceLayers(id);
  const transportContext = useMemo(() => existingTransport(references.legacyTransportLayers), [references.legacyTransportLayers]);
  const [aiGenerateBuildingId, setAiGenerateBuildingId] = useState<string | null>(null);
  const [aiGenerateInitialPrompt, setAiGenerateInitialPrompt] = useState<string | undefined>();
  const [aiGenerateInitialTab, setAiGenerateInitialTab] = useState<'image' | undefined>();
  const [legoZone, setLegoZone] = useState<SiteZone | null>(null);
  const [savedRenders, setSavedRenders] = useState<SavedRender[]>([]);
  const [savedVideos, setSavedVideos] = useState<VideoAttempt[]>([]);
  const [renderLightbox, setRenderLightbox] = useState<SavedRender | null>(null);
  const [videoLightbox, setVideoLightbox] = useState<VideoAttempt | null>(null);
  const [renderEditTarget, setRenderEditTarget] = useState<SavedRender | null>(null);
  const [showProjectRenders, setShowProjectRenders] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);
  const [walkControlTarget, setWalkControlTarget] = useState<HTMLDivElement | null>(null);
  const [mapToolsTarget, setMapToolsTarget] = useState<HTMLDivElement | null>(null);
  const [studentStep, setStudentStep] = useState<StudentStep | null>(null);
  const [showGlobeRender, setShowGlobeRender] = useState(false);
  const [showVideoRender, setShowVideoRender] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [measureActive, setMeasureActive] = useState(false);
  const [aiPanelLightboxOpen, setAiPanelLightboxOpen] = useState(false);
  const [globeRefs, setGlobeRefs] = useState<{
    exploreSource?: () => import('@/features/presentationStudy/Explore360').ExploreSession | null;
    clearBuildingSelection?: () => void;
    getMapCentre?: () => { lng: number; lat: number };
    canvas: HTMLCanvasElement;
    camera: any;
    terrainHeight: number;
    isSettled?: boolean;
    isImageViewportReady?: boolean;
    waitForTilesSettled?: () => Promise<boolean>;
    setBuildingModelsVisible?: (visible: boolean) => void;
    captureDirect3D?: (options?: {
      landscapeBoundary?: number[][];
      skipTileWait?: boolean;
      videoSource?: boolean;
      includeGeometryPasses?: boolean;
      maxLongEdge?: number;
      lockViewport?: boolean;
      designShadowTime?: NonNullable<Direct3DCaptureOptions['designShadowTime']>;
    }) => Promise<Direct3DCaptureBundle>;
    captureStreetDirect3D?: (options?: Direct3DCaptureOptions, captureCamera?: import('three').Camera) => Promise<Direct3DCaptureBundle | null>;
    captureVideoRouteControls?: (request: VideoRouteCaptureRequest) => Promise<VideoRouteCaptureResult>;
    captureShadowStudy?: CaptureDesignShadows;
    calculateShadowHours?: CalculateShadowHours;
    shadowGroundLabel?: string;
    shadowGroundReady?: boolean;
    captureBeforeAfter?: (signal: AbortSignal) => Promise<{ existing: EditorFrame; proposed: EditorFrame }>;
  } | null>(null);
  // Buildings whose generated GLB is currently placed on the globe — the
  // render panel keys "render with 3D models" behavior off this set.
  const [modeledBuildingIds, setModeledBuildingIds] = useState<Set<string>>(() => new Set());
  const videoCaptureSceneRef = useRef<VideoCaptureScene>({ projectId: id, zones: [], buildings: [] });
  const queryClient = useQueryClient();
  const prevStatusMap = useRef<Record<string, string>>({});

  // Globe street view capture
  const { flyToStreetLevel } = useGlobeCamera();
  const handleGlobeStreetCapture = useCallback(async (
    options: Pick<Direct3DCaptureOptions, 'allowEmptyProposal' | 'designShadowTime'> = {},
  ): Promise<StreetCaptureResult | null> => {
    const pegman = useViewerStore.getState().streetViewPegman;
    if (!pegman?.position || !globeRefs?.isImageViewportReady || !globeRefs.captureStreetDirect3D || !globeRefs.camera) {
      throw new Error('Place the street camera and wait for the 3D editor to load.');
    }
    const camera = globeRefs.camera.clone();
    applyStreetCameraProjection(camera);
    const [lng, lat] = pegman.position;
    const ground = authoredCameraGround(videoCaptureSceneRef.current.zones, lng, lat, pegman.terrainHeight ?? globeRefs.terrainHeight);
    flyToStreetLevel(lat, lng, pegman.angle, ground, camera);
    const captured = await globeRefs.captureStreetDirect3D(options, camera);
    if (!captured) throw new Error('The street view could not be captured. Try again after the site and surrounding streets load.');
    const raw = (url: string) => url.slice(url.indexOf(',') + 1);
    return { imageBase64: raw(captured.beautyImageBase64), kind: 'model3d',
      aspectRatio: nearestAspectRatio(captured.width, captured.height),
      semanticBase64: raw(captured.classIdImageBase64), direct3d: captured };
  }, [globeRefs, flyToStreetLevel]);

  const captureVideoAerialFrame = useCallback(async (): Promise<string | null> => {
    const capture = globeRefs?.captureDirect3D;
    if (!capture) throw new Error('Wait for your 3D scene to finish loading, then capture your video again.');
    return captureCompleteVideoFrame(() => capture({ lockViewport: true, videoSource: true }), () => videoCaptureSceneRef.current);
  }, [globeRefs]);

  const captureVideoRouteControls = useCallback(async (
    request: VideoRouteCaptureRequest,
  ): Promise<VideoRouteCaptureResult> => {
    if (!globeRefs?.captureVideoRouteControls) {
      throw new Error('Route control capture is unavailable until the 3D globe has finished starting.');
    }
    return globeRefs.captureVideoRouteControls(request);
  }, [globeRefs]);

  // Register Ctrl+Z / Ctrl+Shift+Z keyboard shortcuts for undo/redo
  useUndoRedoKeyboard(editingBenchDetails || editingProjectDetails);

  // Site planner store + zone CRUD + workflow
  const {
    setSitePlannerActive,
    setActiveSitePlannerTool,
    selectedZoneId,
    selectZone,
    mapInstance,
    workflowStep,
    setWorkflowStep,
    settings,
    activeSitePlannerTool, activeToolProperties,
    lightboxImageUrl,
  } = useViewerStore();

  const closeObjectProperties = useCallback(() => {
    globeRefs?.clearBuildingSelection?.();
    selectZone(null);
  }, [globeRefs, selectZone]);

  const {
    siteZones,
    siteZonesLoading,
    siteZonesError, reloadZones, pendingDrafts, retryDraft, isSaving, draftsPersistOnDevice, discardableDrafts, discardDraft, saveError,
    updateZone,
    createZone,
    deleteZone,
    handleZoneCreated,
    handleZoneUpdated,
  } = useSiteZones(id);
  const [surfaceClipboard,setSurfaceClipboard] = useState<Pick<SiteZone,'project_id'|'zone_type'|'coordinates'|'properties'> | null>(null);
  const nextSurfaceOffset = useRef(4);
  const canPasteSurface = references.canEdit && surfaceClipboard !== null && surfaceClipboard.project_id === id;
  const copySurface = useCallback((zoneId: string) => {
    const zone = siteZones.find(item => item.id === zoneId);
    if (!references.canEdit || !zone || !groundSurfaceFor(zone) || isDrawnParking(zone)) return false;
    setSurfaceClipboard(structuredClone({
      project_id: zone.project_id, zone_type: zone.zone_type, coordinates: zone.coordinates, properties: zone.properties,
    }));
    nextSurfaceOffset.current = 4;
    toast.success('Ground surface copied.');
    return true;
  }, [references.canEdit,siteZones]);
  const pasteSurface = useCallback(() => {
    if (!canPasteSurface || !surfaceClipboard) return;
    const coordinates = offsetGroundSurface(surfaceClipboard.coordinates,siteBoundaryForFootprint(siteZones, surfaceClipboard.coordinates),nextSurfaceOffset.current);
    if (!coordinates) {
      toast.error('There is no room to offset this surface inside the site boundary.');
      return;
    }
    nextSurfaceOffset.current += 4;
    handleZoneCreated(coordinates,surfaceClipboard.zone_type,surfaceClipboard.properties);
  }, [canPasteSurface,handleZoneCreated,siteZones,surfaceClipboard]);
  const readMapCentre = useMemo(() => globeRefs?.getMapCentre ?? (mapInstance ? () => mapInstance.getCenter() : undefined), [globeRefs?.getMapCentre, mapInstance]);
  const exploration = useMapExploration(id, readMapCentre,
    project?.location?.longitude, project?.location?.latitude, !getActiveSiteBoundary(siteZones));
  const projectStreetSections = useMemo(() => {
    const unique = new Map<string, NonNullable<ReturnType<typeof readCustomSection>>>();
    for (const zone of siteZones) {
      const section = readCustomSection(zone.properties);
      if (section) unique.set(JSON.stringify(section), section);
    }
    return [...unique.values()];
  }, [siteZones]);
  const siteAssessment = useSiteAssessment(siteZones, id);
  const streetNames = useStreetNames(id, siteZones, exploration);
  const streetTypes = useStreetTypes(id, siteZones, exploration);
  const zoningLabels = useZoningLabels(id, siteZones, exploration);
  const publicData = usePublicDataLayers(id, siteZones);
  const [referenceSelection, setReferenceSelection] = useState<ReferenceSelection | null>(null);
  const localPolicy = useLocalAreaPolicy(id, siteZones, exploration);
  const cityPolicyMaps = useCityPolicyMaps(id, getActiveSiteBoundary(siteZones)?.coordinates);
  const [zoningSelection, setZoningSelection] = useState<{ projectId?: string; zone: ZoneInspection | null; overlay: typeof zoningLabels.data } | null>(null);
  const selectZoning = useCallback((zone: ZoneInspection | null) => setZoningSelection({ projectId: id, zone, overlay: zoningLabels.data }), [id, zoningLabels.data]);
  const inspectZoningLegend = (zoneId: string) => {
    setShowReferenceLayers(false);
    setReferenceSelection(null);
    localPolicy.clearSelection(); cityPolicyMaps.clearSelection();
    selectZone(null);
    selectZoning({ id: zoneId, label: '', source: '' });
  };
  // City feature IDs are scoped to a query result. Panning must never retarget
  // an open catalogue card to a different district with the same row index.
  const selectedZoning = useMemo(() => resolveZoneInspection(zoningSelection && zoningSelection.projectId === id
    && (zoningSelection.zone?.layerId || zoningSelection.overlay === zoningLabels.data) ? zoningSelection.zone : null,
    zoningLabels, references.visibleLayers), [id, zoningSelection, zoningLabels, references.visibleLayers]);
  const localPolicyPanel = { ...localPolicy, selectCategory: (category: string) => {
    setShowReferenceLayers(false); selectZone(null); setReferenceSelection(null);
    selectZoning(null); cityPolicyMaps.clearSelection(); localPolicy.selectCategory(category);
  } };
  const cityPolicyPanel = { ...cityPolicyMaps, inspect: (mapId: string) => {
    setShowReferenceLayers(false); selectZone(null); setReferenceSelection(null);
    selectZoning(null); localPolicy.clearSelection(); cityPolicyMaps.inspect(mapId);
  } };
  const studyMap = useStudyMapDrawing(id);
  const communityLayer = publicData.states.find(state => state.dataset.id === 'community')?.layer;
  useEffect(() => {
    if (referenceSelection?.layerId === COMMUNITY_LAYER_ID && (studyMap.editing || selectedZoneId ||
      !communityLayer || referenceSelection.revision !== (communityLayer.content_hash ?? communityLayer.created_at))) setReferenceSelection(null);
  }, [referenceSelection, communityLayer, studyMap.editing, selectedZoneId]);
  const inspectCommunity = (selection: ReferenceSelection) => {
    setShowReferenceLayers(false); selectZone(null); selectZoning(null);
    localPolicy.clearSelection(); cityPolicyMaps.clearSelection(); setReferenceSelection(selection);
  };
  useEffect(() => { if (studyMap.editing) selectZone(null); }, [studyMap.editing, selectZone]);
  useEffect(() => {
    if (zoningSelection?.zone && (!selectedZoning || studyMap.editing || selectedZoneId)) selectZoning(null);
  }, [zoningSelection, selectedZoning, studyMap.editing, selectedZoneId, selectZoning]);
  const { savedVersionReload, reloadSavedVersion } = useZonePropertiesReload(id, selectedZoneId, reloadZones);
  const navigate = useNavigate();
  const teammateChanges = useTeammateChanges(id, siteZones, isSaving || pendingDrafts.length > 0, projectDetails.data?.revision);
  useDailyVersion(id, Boolean(project && project.permission !== 'viewer'));

  const initializedSiteToolProjectRef = useRef<string | null>(null);

  const selectedZone = siteZones.find((z) => z.id === selectedZoneId) || null;
  const selectedDesign=import.meta.env.VITE_DESIGN_CREATOR==='1' && validDesign(selectedZone?.properties?.studio_design)
    ? selectedZone.properties.studio_design : null;
  const [connectionZoneId, setConnectionZoneId] = useState<string | null>(null);
  const [entrancePick,setEntrancePick] = useState<EntrancePickRequest|null>(null);
  const connectionZone = siteZones.find(zone=>zone.id===connectionZoneId);
  const [terraceZoneId,setTerraceZoneId]=useState<string|null>(null);
  const terraceZone=siteZones.find(zone=>zone.id===terraceZoneId);
  const cancelPlacement = useCallback(() => setPlacementDraft(null), []);
  const pickObject = (assetId: PlaceAssetId, width?: number, depth?: number, degrees = 0) => {
    const asset = placeAsset(assetId);
    setActiveSitePlannerTool(null); selectZone(null); setMeasureActive(false);
    useViewerStore.getState().setStreetViewActive(false);
    if (isFlexiblePark(asset.properties)) {
      cancelPlacement();
      setActiveSitePlannerTool('green_space', placementProperties(asset));
      return;
    }
    setPlacementDraft({ assetId, width: width ?? asset.width, depth: depth ?? asset.depth, degrees,
      faceStreet: asset.zoneType === 'building' });
  };
  useEffect(() => {
    if (!placementDraft) return;
    const cancel = (event: KeyboardEvent) => { if(event.key === 'Escape' && !isTextEntryTarget(event.target)) cancelPlacement(); };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [placementDraft, cancelPlacement]);
  useEffect(() => { setPlacementDraft(null); setAdvancedZoneId(null); setEntrancePick(null); setConnectionZoneId(null); }, [id]);
  const placeObject = async (point: [number, number], height: number) => {
    if (!placementDraft || placementDraft.inputError || placementPending.current || isSaving) return;
    const asset=placementDraft.generatedModel||placementDraft.park?null:placeAsset(placementDraft.assetId);
    const degrees = placementDraft.faceStreet ? streetFacingDegrees(point, siteZones, placementDraft.degrees) : placementDraft.degrees;
    const proposed = rectangleAt(point, placementDraft.width, placementDraft.depth, degrees);
    const { coordinates, problem } = snapPlacement(
      proposed, siteZones, siteBoundaryForFootprint(siteZones, proposed), undefined,
      placementDraftProperties(placementDraft), placementDraft.park?'green_space':undefined,
    );
    if(problem) { toast.error(problem, { position: 'top-center' }); return; }
    placementPending.current = true;
    try {
      const zone = await createZone.mutateAsync({ coordinates, zone_type: placementDraft.park?'green_space':asset?.zoneType??'building',
        properties: placementDraftProperties(placementDraft, height, coordinates) });
      setPlacementDraft(null); setAdvancedZoneId(null); selectZone(zone.id);
    } catch {
      // Retrying uses the saved draft's idempotency key, not a second placement.
      setPlacementDraft(null);
    }
    finally { placementPending.current = false; }
  };
  const reshapeObject = (zoneId: string, coordinates: number[][], mode: 'snap' | 'exact' = 'snap'): boolean => {
    if (siteZones.find(zone => zone.id === zoneId)?.zone_type === 'site_boundary') {
      const problem = polygonOutlineProblem(coordinates, 'site boundary');
      if (problem) { toast.error(problem, {id:'boundary-outline-validation',position:'top-center'}); return false; }
    }
    const zone = siteZones.find(item => item.id === zoneId);
    if (zone && groundSurfaceFor(zone)) {
      const problem=groundSurfaceProblem(coordinates,siteBoundaryForFootprint(siteZones, coordinates));
      if(problem){toast.error(problem,{position:'top-center'});return false;}
      if (isDrawnParking(zone)) {
        const outlineProblem = parkingOutlineProblem(coordinates);
        if (outlineProblem) { toast.error(outlineProblem, { position: 'top-center' }); return false; }
      }
      if(isSaving)return false;
    }
    if (zone && isFixedSectionStreet(zone)) coordinates = snapConnectedStreetEdit(zone, coordinates, siteZones);
    if (zone?.zone_type === 'road') {
      const snapped = snapStreetBoundaryPlacement({ ...zone, ...streetCoordinateUpdate(zone, coordinates) }, siteZones, siteBoundaryForFootprint(siteZones, coordinates));
      if (snapped.problem) { toast.error(snapped.problem, { position: 'top-center' }); return false; }
      coordinates = streetBoundaryEditCoordinates(zone, snapped);
    }
    if (zone && ['building', 'residential', 'green_space'].includes(zone.zone_type)) {
      const snapped = snapPlacement(coordinates, siteZones, siteBoundaryForFootprint(siteZones, coordinates), zoneId, zone.properties, zone.zone_type, mode);
      if (snapped.problem) { toast.error(snapped.problem, { position: 'top-center' }); return false; }
      coordinates = snapped.coordinates;
    }
    if (zone?.properties?.studio_park_outline) {
      const frame=parkFrame(coordinates);
      const problem=typeof frame==='string'?frame:placementProblem(coordinates, siteZones, siteBoundaryForFootprint(siteZones,coordinates),zoneId);
      if(problem){toast.error(problem,{position:'top-center'});return false;}
    }
    if (zone && (assetForZone(zone) || isFixedSectionStreet(zone))) {
      if (isSaving) { toast.error('Wait for this edit to save.'); return false; }
      const streetUpdate = isFixedSectionStreet(zone) ? streetCoordinateUpdate(zone, coordinates) : null;
      const footprint = streetUpdate?.coordinates ?? coordinates;
      const problem = specialistConnectionProblem({...zone,...(streetUpdate??{coordinates})},siteZones)
        ?? brtConnectionProblem({...zone,...(streetUpdate??{coordinates})},siteZones)
        ?? streetConnectionProblem({...zone,...(streetUpdate??{coordinates})},siteZones)
        ?? nativeStreetRouteProblem({...zone,...(streetUpdate??{coordinates})},siteBoundaryForFootprint(siteZones, coordinates))
        ?? nativeParkFitProblem({...zone,coordinates,properties:nativeParkEditProperties(zone,coordinates)}) ?? (zone.zone_type === 'green_space' ? parkOutlineProblem(coordinates) ?? flexibleParkFitProblem(coordinates,zone.properties)
        : assetForZone(zone)?.reshapeMode === 'authored_footprint' ? parkOutlineProblem(coordinates)?.replace(/park/g, 'building') : null)
        ?? (isFixedSectionStreet(zone) ? streetRouteProblem(coordinates, streetSectionWidth(zone),
          parsePersistedCenterline(streetUpdate?.properties?.plan_route_controls) ?? undefined, streetUpdate?.properties ?? zone.properties) : null)
        ?? placementProblem(footprint, siteZones,
          publicRoadConnectionFits(zone, footprint, siteBoundaryForFootprint(siteZones, coordinates)) ? null : siteBoundaryForFootprint(siteZones, coordinates), zoneId,
          { allowStreetIntersections: isFixedSectionStreet(zone), properties:streetUpdate?.properties ?? zone.properties });
      if(problem) { toast.error(problem, { position: 'top-center' }); return false; }
    }
    return handleZoneUpdated(zoneId, coordinates) !== false;
  };

  // --- Imported shapefile "layers" (zones grouped by properties._imported_from) ---
  const [hiddenLayers, setHiddenLayers] = useState<Set<string>>(new Set());
  const [deletingLayer, setDeletingLayer] = useState<string | null>(null);

  const toggleLayer = useCallback((name: string) => {
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const visibleZones = useMemo(() => {
    if (hiddenLayers.size === 0) return siteZones;
    return siteZones.filter((z) => {
      const src = z.properties?._imported_from;
      return !(typeof src === 'string' && hiddenLayers.has(src));
    });
  }, [siteZones, hiddenLayers]);

  const selectionIsCalgary = Boolean(selectedZone && !zoningCoverageProblem(zoningBounds(selectedZone.coordinates)));
  const districtFor = useCallback((zone: SiteZone) => {
    if (!selectionIsCalgary || zone.zone_type === 'road') return;
    return selectionDistrict(zone.coordinates, zoningLabels.enabled ? zoningLabels.data?.districts ?? [] : [], references.visibleLayers);
  }, [selectionIsCalgary, zoningLabels.enabled, zoningLabels.data, references.visibleLayers]);
  const district = useMemo(() => selectedZone ? districtFor(selectedZone) : undefined, [selectedZone, districtFor]);
  const parkAccessFor = useCallback((candidate: SiteZone) => {
    if (candidate.zone_type !== 'green_space') return;
    const streets = visibleZones.filter(zone => zone.zone_type === 'road').map(zone => zone.id);
    const zones = siteZones.map(zone => zone.id === candidate.id ? candidate : zone);
    return resolveManualParkAccess(zones, {}, streets, transportContext).parks.find(park => park.parkZoneId === candidate.id);
  }, [visibleZones, siteZones, transportContext]);
  const selectedParkAccess = useMemo(() => selectedZone ? parkAccessFor(selectedZone) : undefined, [selectedZone, parkAccessFor]);

  const visiblePlanLayers = useMemo(() => [...new Set(visibleZones.flatMap((zone) => {
    const source = zone.properties?._imported_from;
    return typeof source === 'string' && source.startsWith(PLAN_LAYER_PREFIX) ? [source] : [];
  }))], [visibleZones]);

  // Multiple Master Planner alternatives are comparison layers, not one
  // physical community. Restore the last active alternative after refresh;
  // on an older project with no saved choice, select the most recently drawn
  // layer. Users can still choose All for 2D comparison, but compilation below
  // will require them to return to one physical scenario.
  const initializedPlanVisibilityProjectRef = useRef<string | null>(null);
  useEffect(() => {
    if (!id || siteZones.length === 0 || initializedPlanVisibilityProjectRef.current === id) return;
    const grouped = new Map<string, SiteZone[]>();
    for (const zone of siteZones) {
      const source = zone.properties?._imported_from;
      if (typeof source !== 'string' || !source.startsWith(PLAN_LAYER_PREFIX)) continue;
      grouped.set(source, [...(grouped.get(source) ?? []), zone]);
    }
    if (grouped.size < 2) {
      initializedPlanVisibilityProjectRef.current = id;
      return;
    }
    const stored = readBrowserPreference(planLayerStorageKey(id));
    const active = stored && grouped.has(stored)
      ? stored
      : [...grouped.entries()].sort(([, left], [, right]) => {
        const newest = (zones: SiteZone[]) => Math.max(...zones.map((zone) => (
          Date.parse(zone.updated_at || zone.created_at) || 0
        )));
        return newest(right) - newest(left);
      })[0][0];
    initializedPlanVisibilityProjectRef.current = id;
    writeBrowserPreference(planLayerStorageKey(id), active);
    setHiddenLayers((previous) => {
      const next = new Set(previous);
      for (const layer of grouped.keys()) {
        if (layer === active) next.delete(layer);
        else next.add(layer);
      }
      return next;
    });
  }, [id, siteZones]);

  useEffect(() => {
    if (!id || initializedPlanVisibilityProjectRef.current !== id || visiblePlanLayers.length !== 1) return;
    writeBrowserPreference(planLayerStorageKey(id), visiblePlanLayers[0]);
  }, [id, visiblePlanLayers]);

  // Height-framework layers are reference overlays (LAP-style storey bands
  // covering whole blocks) — visible by default they bury the actual plan
  // under one giant polygon. Hide each ONCE on first sight; a user re-show
  // from the Layers panel sticks because we never auto-hide the same layer twice.
  const autoHiddenFrameworksRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const frameworks = siteZones
      .map((z) => z.properties?._imported_from)
      .filter((src): src is string => typeof src === 'string' && src.startsWith('Height framework — '));
    const fresh = frameworks.filter((name) => !autoHiddenFrameworksRef.current.has(name));
    if (fresh.length === 0) return;
    fresh.forEach((name) => autoHiddenFrameworksRef.current.add(name));
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      fresh.forEach((name) => next.add(name));
      return next;
    });
  }, [siteZones]);

  // Solo one scenario's plan on the globe (dispatched by SiteIntelligencePanel,
  // which sits two components down inside ZonePropertiesPanel). Only plan and
  // height-framework layers are touched; shapefile-layer hiding is preserved.
  useEffect(() => {
    // Solo manages ONLY drawn plan layers. Height-framework overlays are owned
    // by the auto-hide effect above and must stay hidden — including through
    // "All" (a null label). Treating frameworks as "planish" here previously
    // stripped them out of hiddenLayers on every solo/All, and the auto-hide
    // effect (one-shot per name) never re-hid them, flooding the plan with
    // giant storey-band polygons.
    const isPlanLayer = (name: string) => name.startsWith(PLAN_LAYER_PREFIX);
    const onSolo = (event: Event) => {
      const label = (event as CustomEvent<{ label?: string | null }>).detail?.label;
      if (id) {
        writeBrowserPreference(planLayerStorageKey(id), label ? `${PLAN_LAYER_PREFIX}${label}` : null);
      }
      setHiddenLayers((prev) => {
        const next = new Set([...prev].filter((n) => !isPlanLayer(n)));
        if (!label) return next; // "All" — show every plan (frameworks untouched)
        for (const zone of siteZones) {
          const src = zone.properties?._imported_from;
          if (typeof src === 'string' && isPlanLayer(src) && src !== `${PLAN_LAYER_PREFIX}${label}`) {
            next.add(src);
          }
        }
        return next;
      });
    };
    window.addEventListener('cityprompt:solo-plan-layer', onSolo);
    return () => window.removeEventListener('cityprompt:solo-plan-layer', onSolo);
  }, [id, siteZones]);

  const deleteLayer = useCallback(async (name: string) => {
    const zones = siteZones.filter((z) => {
      const src = z.properties?._imported_from;
      return typeof src === 'string' && src === name;
    });
    if (zones.length === 0) return;
    setDeletingLayer(name);
    const toastId = toast.loading(`Deleting layer "${name}"…`);
    if (id && !(await versionBeforeBulkChange(id, `deleting layer “${name}”`))) {
      toast.error('An automatic version could not be saved first, so nothing was deleted. Try again.', { id: toastId });
      setDeletingLayer(null);
      return;
    }
    try {
      for (const z of zones) await siteZonesApi.delete(z.id);
      await queryClient.invalidateQueries({ queryKey: ['site-zones', id] });
      setHiddenLayers((prev) => {
        const next = new Set(prev);
        next.delete(name);
        return next;
      });
      toast.success(
        `Deleted "${name}" (${zones.length} feature${zones.length === 1 ? '' : 's'})`,
        { id: toastId },
      );
    } catch (e) {
      toast.error(`Failed to delete layer: ${(e as Error).message}`, { id: toastId });
    } finally {
      setDeletingLayer(null);
    }
  }, [siteZones, queryClient, id]);

  const renderDetailsRevision = [projectDetails.data?.benches, projectDetails.data?.trees,
    projectDetails.data?.props, projectDetails.data?.surfaces].some(items => Boolean(items?.length))
    ? projectDetails.data?.revision : undefined;

  const cityPromptWorkflow = useMemo(
    () => deriveCityPromptWorkflow(
      visibleZones,
      savedRenders.length > 0 || savedVideos.length > 0,
      projectDetails.data,
    ),
    [savedRenders.length, savedVideos.length, visibleZones, projectDetails.data],
  );
  const streetAccessNotice = useMemo(
    () => studentStreetAccessNotice(siteZones, cityPromptWorkflow.activeBoundary),
    [siteZones, cityPromptWorkflow.activeBoundary],
  );

  useEffect(() => {
    if (!siteZonesLoading && workflowStep === 2 && !cityPromptWorkflow.canRender) {
      setWorkflowStep(1);
    }
  }, [cityPromptWorkflow.canRender, setWorkflowStep, siteZonesLoading, workflowStep]);

  // A project opens in selection mode. Late responses from a previous project
  // must not replace this project's media tray after navigation.
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setSavedRenders([]); setSavedVideos([]); setRenderLightbox(null); setVideoLightbox(null);
    rendersApi.list(id).then((items) => { if (!cancelled) setSavedRenders(items); }).catch(() => {});
    videoRenderApi.list(id).then((result) => {
      const state = result as { attempts?: VideoAttempt[] };
      if (!cancelled) setSavedVideos((state.attempts ?? []).filter((attempt) => attempt.status === 'complete' && attempt.video_url));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    setSitePlannerActive(true);
    setActiveSitePlannerTool(null);
    setWorkflowStep(1);
    return () => {
      setSitePlannerActive(false);
      setActiveSitePlannerTool(null);
      selectZone(null);
    };
  }, [setSitePlannerActive, setActiveSitePlannerTool, selectZone, setWorkflowStep, id]);

  useEffect(() => {
    if (!id || siteZonesLoading || initializedSiteToolProjectRef.current === id) return;
    initializedSiteToolProjectRef.current = id;
    selectZone(null);
    setActiveSitePlannerTool(null);
  }, [id, selectZone, setActiveSitePlannerTool, siteZones, siteZonesLoading]);

  const handleZoneSelected = useCallback((zoneId: string | null) => {
    selectZone(zoneId);
  }, [selectZone]);

  const handleMeasureModeChange = useCallback((active: boolean) => {
    setMeasureActive(active);
    if (active) {
      setShowGlobeRender(false);
      selectZone(null);
      setActiveSitePlannerTool(null);
    }
  }, [selectZone, setActiveSitePlannerTool]);

  const handleToggleHistory = useCallback(() => {
    setShowGlobeRender(false);
    setShowVideoRender(false);
    setMeasureActive(false);
    setShowHistory((open) => !open);
  }, []);

  // Master Plan tool: open Site Intelligence on the site boundary (or start drawing one).
  // Must clear every state that hides ZonePropertiesPanel (history, measure, step 2),
  // or the click is invisible and the button reads as dead.
  const handleMasterPlan = useCallback(() => {
    setMeasureActive(false);
    setShowHistory(false);
    setWorkflowStep(1);
    const boundary = getActiveSiteBoundary(siteZones);
    if (boundary) {
      setActiveSitePlannerTool(null);
      selectZone(boundary.id);
    } else {
      selectZone(null);
      setActiveSitePlannerTool('site_boundary');
      toast('Draw your site boundary first — the Master Plan tool analyzes everything inside it.', { icon: '🧠' });
    }
  }, [siteZones, selectZone, setActiveSitePlannerTool, setWorkflowStep]);

  const handleSiteBoundary = useCallback(() => {
    setMeasureActive(false);
    setShowHistory(false);
    setWorkflowStep(1);
    const boundary = getActiveSiteBoundary(siteZones);
    if (boundary) {
      setActiveSitePlannerTool(null);
      selectZone(boundary.id);
      return;
    }
    selectZone(null);
    setActiveSitePlannerTool('site_boundary');
  }, [siteZones, selectZone, setActiveSitePlannerTool, setWorkflowStep]);

  const handleAddSiteBoundary = useCallback(() => {
    const boundary = getActiveSiteBoundary(siteZones);
    if (!boundary || !isPersistedZoneId(boundary.id)) return;
    setMeasureActive(false);
    setShowHistory(false);
    setWorkflowStep(1);
    selectZone(null);
    setActiveSitePlannerTool('site_boundary', { site_boundary_role: 'additional' });
  }, [siteZones, selectZone, setActiveSitePlannerTool, setWorkflowStep]);

  const masterPlanActive =
    workflowStep === 1 && !showHistory && selectedZone?.zone_type === 'site_boundary';

  const handleOpenGlobeRender = useCallback(() => {
    if (!cityPromptWorkflow.canRender) {
      toast(cityPromptWorkflow.renderReason, { icon: '🧱' });
      return;
    }
    setShowHistory(false);
    setMeasureActive(false);
    if (import.meta.env.VITE_SHADOW_STUDY === '1') setShadowOpen?.(false);
    setShowBeforeAfter(false);
    setShowVideoRender(false);
    setShowGlobeRender(true);
    setShowProjectRenders(false);
  }, [cityPromptWorkflow, setShadowOpen]);

  const handleOpenVideoRender = useCallback(() => {
    if (!cityPromptWorkflow.canRender) {
      toast(cityPromptWorkflow.renderReason, { icon: '🧱' });
      return;
    }
    setShowHistory(false);
    setMeasureActive(false);
    if (import.meta.env.VITE_SHADOW_STUDY === '1') setShadowOpen?.(false);
    setShowBeforeAfter(false);
    setShowGlobeRender(false);
    selectZone(null);
    setShowVideoRender(true);
  }, [cityPromptWorkflow, selectZone, setShadowOpen]);


  // Presentation navigation is transient UI state; the saved design and camera stay authoritative.
  const activeStudentStep = studentStep ?? defaultStudentStep(cityPromptWorkflow);
  useEffect(() => {
    if (import.meta.env.VITE_SHADOW_STUDY === '1' && activeStudentStep !== 'present') setShadowOpen?.(false);
    if (activeStudentStep !== 'present') setExplore(null);
  }, [activeStudentStep, setShadowOpen]);
  useEffect(() => { setExplore(null); }, [id]);

  const changeStudentStep = (step: StudentStep) => {
    cancelPlacement();
    selectZone(null);
    setReferenceSelection(null);
    selectZoning(null);
    localPolicy.clearSelection();
    cityPolicyMaps.clearSelection();
    setActiveSitePlannerTool(null);
    useViewerStore.getState().setStreetViewActive(false);
    setMeasureActive(false);
    setShowHistory(false);
    setShowGlobeRender(false);
    setShowVideoRender(false);
    setShowReferenceLayers(false);
    if (import.meta.env.VITE_SHADOW_STUDY === '1') setShadowOpen?.(false);
    setShowBeforeAfter(false);
    setStudentStep(step);
  };

  const returnToGlobe = () => {
    changeStudentStep(activeStudentStep);
    setWorkflowStep(1);
    setGlobeRefs(null);
    useViewerStore.getState().updateSettings({ mapMode: 'globe' });
  };

  const prepareForAIRenderCapture = useCallback(async () => {
    const tilesSettled = await globeRefs?.waitForTilesSettled?.();
    if (tilesSettled === false) {
      throw new Error('Google 3D detail is still loading. Keep this view still for a few seconds, then try the render again. No credits were used.');
    }
    if (useViewerStore.getState().selectedZoneId) {
      selectZone(null);
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }, [globeRefs, selectZone]);

  const prepareForVideoCapture = useCallback(async () => {
    if (useViewerStore.getState().selectedZoneId) selectZone(null);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }, [selectZone]);

  // ── AI Render state ────────────────────────────────────────────────
  const [aiRenderResult, setAiRenderResult] = useState<AIRenderResult | null>(null);
  const [showRenderModal, setShowRenderModal] = useState(false);
  const [renderPreviews, setRenderPreviews] = useState<AIRenderResult[]>([]);
  const [renderModalSelectedIdx, setRenderModalSelectedIdx] = useState<number | null>(null);
  const [isGeneratingFull, setIsGeneratingFull] = useState(false);
  const [fullRenderResult, setFullRenderResult] = useState<AIRenderResult | null>(null);
  const [renderProgressMessage, setRenderProgressMessage] = useState('');
  const [activeAIStyle, setActiveAIStyle] = useState('photorealistic');
  const autoSavedRenderKeysRef = useRef<Set<string>>(new Set());

  const rememberSavedRender = useCallback((render: SavedRender) => {
    setSavedRenders((current) => [render, ...current.filter((item) => item.id !== render.id)]);
    // The render panel already shows the result. The gallery badge updates
    // without opening another floating panel over the tablet controls.
  }, []);

  const rememberSavedVideo = useCallback((attempt: VideoAttempt) => {
    if (!attempt.video_url || attempt.status !== 'complete') return;
    setSavedVideos((current) => [attempt, ...current.filter((item) => item.id !== attempt.id)]);
    setShowProjectRenders(true);
  }, []);

  const handleEditRender = useCallback((render: SavedRender) => {
    setRenderEditTarget(render);
    setRenderLightbox(null);
  }, []);

  const refreshSavedRenders = useCallback(() => {
    if (!id) return;
    rendersApi.list(id).then(setSavedRenders).catch(() => {});
  }, [id]);

  const autoSaveAIRenders = useCallback((renders: AIRenderResult[], style: string) => {
    if (!id || renders.length === 0) return;

    const unsaved = renders.map((render, index) => ({ render, index, key: getRenderImageKey(render) })).filter(({ key }) => {
      if (autoSavedRenderKeysRef.current.has(key)) return false;
      autoSavedRenderKeysRef.current.add(key);
      return true;
    });

    if (unsaved.length === 0) return;

    Promise.allSettled(
      unsaved.map(({ render, index }) => saveRenderedImage(
        id,
        render,
        renders.length > 1 ? `${style} preview ${index + 1}` : style,
      )),
    ).then((results) => {
      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          autoSavedRenderKeysRef.current.delete(unsaved[index].key);
        }
      });
      const saved = results
        .filter((result): result is PromiseFulfilledResult<SavedRender> => result.status === 'fulfilled')
        .map((result) => result.value);

      if (saved.length === 0) return;
      setSavedRenders((current) => [
        ...saved,
        ...current.filter((item) => !saved.some((render) => render.id === item.id)),
      ]);
      setShowProjectRenders(true);
    }).catch(() => undefined);
  }, [id]);

  /** Handle AI render result — overlay on map */
  const handleAIRenderComplete = useCallback((result: AIRenderResult) => {
    setAiRenderResult(result);
    console.log('[AIRender] Render complete:', result.imageUrl);

    if (mapInstance) {
      const map = mapInstance as any;
      try {
        if (map.getLayer('ai-render-overlay')) map.removeLayer('ai-render-overlay');
        if (map.getSource('ai-render-source')) map.removeSource('ai-render-source');

        map.addSource('ai-render-source', {
          type: 'image',
          url: result.imageUrl,
          coordinates: result.bounds,
        });
        map.addLayer({
          id: 'ai-render-overlay',
          type: 'raster',
          source: 'ai-render-source',
          paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 300 },
        });
      } catch (err) {
        console.warn('[AIRender] Could not overlay on map:', err);
      }
    }
  }, [mapInstance]);

  /** Clear AI render overlay */
  const handleClearAIOverlay = useCallback(() => {
    setAiRenderResult(null);
    if (mapInstance) {
      const map = mapInstance as any;
      try {
        if (map.getLayer('ai-render-overlay')) map.removeLayer('ai-render-overlay');
        if (map.getSource('ai-render-source')) map.removeSource('ai-render-source');
      } catch { /* ignore */ }
    }
  }, [mapInstance]);

  /** When AIRenderPanel produces previews, persist them and return to the project workspace. */
  const handlePreviewsReady = useCallback((previews: AIRenderResult[]) => {
    setRenderPreviews(previews);
    setRenderModalSelectedIdx(null);
    setFullRenderResult(null);
    setShowRenderModal(false);
    autoSaveAIRenders(previews, activeAIStyle);
    setWorkflowStep(1);
  }, [activeAIStyle, autoSaveAIRenders, setWorkflowStep]);

  /** When user selects a preview in the modal */
  const handleModalSelectPreview = useCallback(async (index: number) => {
    setRenderModalSelectedIdx(index);
    const preview = renderPreviews[index];
    if (!preview?.seed || !mapInstance) return;

    setIsGeneratingFull(true);
    setRenderProgressMessage('Rendering full quality from current view...');
    try {
      setFullRenderResult(preview);
    } finally {
      setIsGeneratingFull(false);
      setRenderProgressMessage('');
    }
  }, [renderPreviews, mapInstance]);

  /** Close the render modal */
  const handleCloseRenderModal = useCallback(() => {
    setShowRenderModal(false);
    setRenderPreviews([]);
    setRenderModalSelectedIdx(null);
    setFullRenderResult(null);
    setRenderProgressMessage('');
  }, []);

  const handleAIRenderCompleteWithModal = useCallback((result: AIRenderResult) => {
    handleAIRenderComplete(result);
    if (showRenderModal) {
      setFullRenderResult(result);
      setIsGeneratingFull(false);
      setRenderProgressMessage('');
    }
  }, [handleAIRenderComplete, showRenderModal]);

  const renderViewerActive = showRenderModal || showGlobeRender || showVideoRender || !!renderLightbox || !!renderEditTarget || !!lightboxImageUrl || aiPanelLightboxOpen;

  const stepRenderLightbox = useCallback((direction: -1 | 1) => {
    setRenderLightbox((current) => {
      if (!current || savedRenders.length < 2) return current;
      const sequence = current.variant === 'provider_original' ? savedRenders
        : savedRenders.filter((render) => render.variant !== 'provider_original');
      const currentIndex = sequence.findIndex((render) => render.id === current.id);
      const startIndex = currentIndex >= 0 ? currentIndex : 0;
      const nextIndex = (startIndex + direction + sequence.length) % sequence.length;
      return sequence[nextIndex] ?? current;
    });
  }, [savedRenders]);


  useEffect(() => {
    if (!renderLightbox) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't hijack keys while typing in a field (e.g. the Edit Render box).
      if (isTextEntryTarget(e.target)) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setRenderLightbox(null);
        return;
        }

        if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          stepRenderLightbox(-1);
          return;
        }

        if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          stepRenderLightbox(1);
          return;
        }

        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      };

      window.addEventListener('keydown', handleKeyDown, true);
      return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [renderLightbox, stepRenderLightbox]);

  const visibleBuildings = useMemo(
    () => filterBuildingsForVisibleCommunity3DScope(
      project?.buildings ?? [],
      siteZones,
      visibleZones,
    ),
    [project?.buildings, siteZones, visibleZones],
  );
  const views360 = useViews360(id, visibleZones, visibleBuildings, renderDetailsRevision);
  const [regenerating, setRegenerating] = useState<Saved360>();
  const automatic3D = useAutomatic3D(project && project.permission !== 'viewer' ? id : undefined, visibleZones, isSaving,
    { hiddenLayers, comparingPlans: visiblePlanLayers.length > 1 });
  videoCaptureSceneRef.current = { projectId: id, zones: visibleZones, buildings: visibleBuildings, detailsRevision: renderDetailsRevision };
  const { shadowDesign, shadowAreas } = useShadowProposal(siteZones, visibleZones, visibleBuildings, renderDetailsRevision);
  const hoursRun = shadowRun?.projectId === id ? shadowRun?.value ?? null : null;
  const hoursGrid = import.meta.env.VITE_SHADOW_STUDY === '1' && shadowSettings
    && currentShadowHours(hoursRun, shadowSettings, shadowDesign) ? hoursRun?.grid : undefined;

  const deleteModeledBuilding = useMutation({
    mutationFn: async (buildingId: string) => {
      const owner = catalogueZoneForBuilding(buildingId, project?.buildings ?? [], siteZones);
      if (owner) {
        await deleteZone.mutateAsync(owner.id);
        return 'catalogue';
      }
      try { await buildingsApi.delete(buildingId); } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status !== 404) throw error;
        const latest = await projectsApi.get(id!);
        if (latest.buildings?.some(building => building.id === buildingId)) throw error;
        queryClient.setQueryData(['project', id], latest);
      }
      return 'model';
    },
    onSuccess: async (_result, buildingId) => {
      setModeledBuildingIds((previous) => {
        const next = new Set(previous);
        next.delete(buildingId);
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: ['project', id] });
      await queryClient.invalidateQueries({ queryKey: ['site-zones', id] });
      if (_result === 'model') toast.success('3D model deleted');
    },
    onError: (error: Error) => toast.error(`Failed to delete 3D model: ${error.message}`),
  });

  // Toast when document processing completes or fails
  useEffect(() => {
    if (!project?.documents) return;
    for (const doc of project.documents) {
      const prev = prevStatusMap.current[doc.id];
      if (prev && prev !== doc.processing_status) {
        if (doc.processing_status === 'completed') {
          toast.success(`"${doc.filename}" processed - buildings extracted`);
        } else if (doc.processing_status === 'failed') {
          toast.error(`"${doc.filename}" processing failed`);
        }
      }
      prevStatusMap.current[doc.id] = doc.processing_status;
    }
  }, [project?.documents]);

  if (isLoading) return <div className="text-center text-primary-950/50">Loading project...</div>;
  const accessUnavailable = isAxiosError(projectError) && [403, 404].includes(projectError.response?.status ?? 0);
  if (!project) return <div role="alert" className="mx-auto max-w-lg space-y-4 rounded-xl bg-white p-6 text-slate-800">
    <h1 className="text-xl font-semibold">{accessUnavailable ? 'This project is not available to this account' : projectError ? 'Your project could not load' : 'Project not found'}</h1>
    <p>{accessUnavailable ? 'Your access may have changed, or the project may have been removed. Ask the owner for a new invitation or sign in with the invited account.' : projectError ? 'Check your connection and try again. A loading problem does not mean your saved work has been deleted.' : 'The project may have been removed or your access may have changed.'}</p>
    <button onClick={() => { void reloadProject(); }} className="btn-primary min-h-11">Try again</button>
    <Link to="/projects" className="ml-4 underline">Your projects</Link>
  </div>;

  if (project.permission === 'viewer') return <>
    <ReadOnlyProject project={project} zones={siteZones} renders={savedRenders} videos={savedVideos}
      views={views360.views} onView={views360.open} />
    {views360.selected && <Suspense fallback={<p role="status">Opening 360°…</p>}>
      <SavedView360 item={views360.selected} number={pinNumber(views360.views, views360.selected)}
        stale={Boolean(views360.design && views360.selected.design !== views360.design)}
        onClose={()=>views360.setSelected(undefined)}/>
    </Suspense>}
  </>;

  const globeRenderZones = withModeledBuildingRenderZones(
    visibleZones,
    visibleBuildings,
    modeledBuildingIds,
    project.id,
  );

  // Site menu (S1): one definition shared by the Site step and the Map layers drawer.
  const siteMenuSections = {
    'site-context': [
      <StreetNamesControl key="street-names" state={streetNames} />,
      <StreetTypesControl key="street-types" state={streetTypes} />,
      <CityPolicyMapsPanel key="transit" state={cityPolicyPanel} groups={TRANSIT_MAP_GROUPS} title="Calgary Transit" intro="Service routes and stops near your site." />,
      <PublicDataLayersPanel key="demographics" state={publicData} title="Demographic Data" datasetIds={DEMOGRAPHIC_DATASET_IDS} referenceIds={DEMOGRAPHIC_REFERENCE_IDS} onInspectCommunity={inspectCommunity} />,
      <PublicDataLayersPanel key="city-data" state={publicData} title="City Data" datasetIds={CITY_DATASET_IDS} referenceIds={CITY_REFERENCE_IDS} />,
      <SiteAssessmentPanel key="assessment" zones={siteZones} projectId={id} state={siteAssessment} />,
      <div key="gis-import" className="w-80 max-w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-900">
        <p className="mb-2 text-sm font-semibold">Your own GIS data</p>
        <ShapefileImportButton projectId={project.id} label="Import GIS layer (zipped Shapefile or GeoJSON)" />
        <p className="mt-2 text-xs text-slate-600">Shows as a reference layer. It never changes your design.</p>
      </div>,
    ],
    'land-use': [
      <ZoningLabelsControls key="land-use-map" state={zoningLabels} onInspect={inspectZoningLegend} />,
      <ZoningStudyPanel key="land-use-studio" projectId={project.id} projectName={project.name} zones={siteZones} layers={references.layers} canEdit={references.canEdit} isLoading={references.isLoading} zoningData={zoningLabels.data} hiddenIds={references.hiddenIds} onToggle={references.toggleLayer} mapDrawing={studyMap.controls}/>,
    ],
    policy: [
      <LocalAreaPlanPanel key="laps" state={localPolicyPanel} />,
      <CityPolicyMapsPanel key="city-plans" state={cityPolicyPanel} groups={POLICY_MAP_GROUPS} />,
    ],
  };

  // --- Globe mode: full-screen Google 3D Tiles ---
  if (settings.mapMode === 'globe') {
    const shadowAvailable = import.meta.env.VITE_SHADOW_STUDY === '1'
      && Boolean(project.location) && activeStudentStep === 'present';
    const shadowPanelOpen = shadowAvailable && shadowTool?.shadowOpen && !showGlobeRender && !showVideoRender && !showBeforeAfter;
    const shadowsVisible = shadowPanelOpen && !automatic3D.sceneError;
    const [shadowLongitude, shadowLatitude] = shadowPanelOpen
      ? shadowAreas[0]?.id === 'site'
        ? computeCentroid(shadowAreas[0].coordinates.map(coordinate => [...coordinate]))
        : [project.location?.longitude ?? 0, project.location?.latitude ?? 0]
      : [0, 0];
    const shadowToggle = shadowAvailable && <button type="button" aria-pressed={shadowPanelOpen}
      className={'min-h-11 w-full rounded-lg border border-slate-900 px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-teal-800 ' +
        (shadowPanelOpen ? 'bg-[#c9ff3d]' : 'bg-white')}
      onClick={() => {
        setShowGlobeRender(false);
        setShowVideoRender(false);
        setShowBeforeAfter(false);
        setShadowOpen?.(!shadowPanelOpen);
      }}>Shadows from your design</button>;
    return (
      <div className="fixed inset-x-0 bottom-0 top-16 z-50 flex flex-col bg-black md:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1">
        <Suspense fallback={<MapLoadingFallback mode="3D" />}>
          <GlobeSitePlannerMap
            {...(import.meta.env.VITE_SHADOW_STUDY === '1' && shadowTool && shadowSettings ? {
              shadowStudy: shadowsVisible && shadowSettings.mode === 'time' ? shadowSettings.time : null,
              shadowHoursView: shadowsVisible && shadowSettings.mode === 'hours' && hoursGrid
                ? { grid: hoursGrid, threshold: shadowSettings.threshold, cell: shadowTool.shadowCell, onInspect: shadowTool.setShadowCell } : null,
            } : {})}
            walkControlTarget={walkControlTarget}
            onExplore360={session => {
              if (import.meta.env.VITE_SHADOW_STUDY === '1') setShadowOpen?.(false);
              setShowBeforeAfter(false);
              views360.setLive(false);
              setRegenerating(undefined);
              views360.setNotice(undefined);
              setShowProjectRenders(false);
              setExplore(session);
            }}
            mapToolsTarget={mapToolsTarget}
            entrancePick={entrancePick}
            placementDraft={placementDraft}
            onPlacementDraftChange={setPlacementDraft}
            parkGroundPaused={isSaving || automatic3D.busy}
            onAutoParkTerrain={(zone, profile) => saveAutomaticParkGround(queryClient, project.id, zone, profile)}
            onFollowParkTerrain={async profiles => {
              // Save each measured park first. Only remove the whole-site plane
              // once every dependent surface has been confirmed by the API.
              for (const [zoneId, profile] of Object.entries(profiles)) {
                const park = siteZones.find(z => z.id === zoneId);
                if (!park) throw new Error('Park no longer exists');
                await updateZone.mutateAsync({ zoneId, data: { properties: { ...park.properties,
                  park_terrain: profile, proposed_terrace: null, community_3d_mask_existing_tiles: true,
                } }, previousData: { properties: park.properties } });
              }
              const boundary = getActiveSiteBoundary(siteZones);
              if (!boundary) throw new Error('Site no longer exists');
              await updateZone.mutateAsync({ zoneId: boundary.id, data: { properties: { ...boundary.properties,
                terrain_strategy: 'landscape', community_3d_mask_existing_tiles: false,
              } }, previousData: { properties: boundary.properties } });
            }}
            onPrepareGround={async (zoneId, clear, height, edges) => {
              const boundary = siteZones.find(zone => zone.id === zoneId);
              if (!boundary) throw new Error('Site boundary no longer exists');
              await updateZone.mutateAsync({ zoneId, data: { properties: { ...boundary.properties,
                community_3d_mask_existing_tiles: clear,
                terrain_strategy: null,
                ...(height !== undefined ? { terrain_elevation_m: height } : {}),
                ...(edges !== undefined ? { terrain_edge_profile: edges } : {}),
              } }, previousData: { properties: boundary.properties } });
            }}
            onSaveMapCleanup={async (zoneId, boxes) => {
              await updateZone.mutateAsync({ zoneId, data: {}, mapCleanupBoxes: boxes });
            }}
            onPlaceAsset={placeObject}
            onCancelPlacement={cancelPlacement}
            latitude={project.location?.latitude}
            longitude={project.location?.longitude}
            projectBenches={projectDetails.data?.benches}
            detailEditing={showDetailCatalogue}
            detailInteraction={{ ...detailPlacement, selectItem: itemId => { setShowDetailCatalogue(true); detailPlacement.selectItem(itemId); } }}
            onPlaceDetail={detailPlacement.place}
            projectTrees={projectDetails.data?.trees}
            projectProps={projectDetails.data?.props}
            projectSurfaces={projectDetails.data?.surfaces}
            siteZones={visibleZones}
            allSiteZones={siteZones}
            referenceLayers={[...(studyMap.layer ? [...references.visibleLayers.filter(layer=>!studyMetadata(layer)),studyMap.layer] : references.visibleLayers), ...publicData.layers, ...(streetTypes.layer && !studyMap.editing ? [streetTypes.layer] : [])]}
            referenceSelection={referenceSelection} onSelectReference={setReferenceSelection}
            siteAssessment={siteAssessment.mapData}
            streetNames={studyMap.editing ? { ...streetNames, enabled: false } : streetNames}
              zoningLabels={studyMap.editing ? {...zoningLabels,enabled:false} : zoningLabels}
            zoningInspection={studyMap.editing
              ? { editing: true, selected: null, select: zone => studyMap.select(zone?.id ?? null) }
              : { selected: selectedZoning, select: selectZoning }}
            studyOutline={studyMap.outline}
            snapStudyVertex={studyMap.snap}
            policyMap={studyMap.editing ? { ...localPolicy, enabled: false } : localPolicy}
            cityPolicyMaps={studyMap.editing ? { ...cityPolicyMaps, layers: [] } : cityPolicyMaps}
            transportContext={transportContext}
            buildings={visibleBuildings}
            onZoneCreated={(coordinates, type, properties) => {
              if (properties?.cartography_study) return references.canEdit && studyMap.complete(coordinates);
              if (type === 'site_boundary') {
                const problem = polygonOutlineProblem(coordinates, 'site boundary');
                if (problem) {
                  toast.error(`${problem} Use Backspace to remove the last corner, or Esc to clear the drawing.`, {id:'boundary-outline-validation',position:'top-center'});
                  return false;
                }
              }
              if (groundSurfaceFor({properties})) {
                const problem=groundSurfaceProblem(coordinates,siteBoundaryForFootprint(siteZones, coordinates));
                if(problem){toast.error(problem,{position:'top-center'});return false;}
                if (isDrawnParking({ properties })) {
                  const outlineProblem = parkingOutlineProblem(coordinates);
                  if (outlineProblem) { toast.error(outlineProblem, { position: 'top-center' }); return false; }
                }
              }
              if (['building', 'residential', 'green_space'].includes(type)) {
                const snapped = snapPlacement(coordinates, siteZones, siteBoundaryForFootprint(siteZones, coordinates), undefined, properties, type);
                if (snapped.problem) { toast.error(snapped.problem, { position: 'top-center' }); return false; }
                coordinates = snapped.coordinates;
              }
              if (type === 'road') {
                const snapped = snapStreetBoundaryPlacement({
                  id: 'boundary-street-preview', zone_type: type, project_id: id ?? '', color: '',
                  sort_order: 0, created_at: '', updated_at: '', coordinates, properties,
                }, siteZones, siteBoundaryForFootprint(siteZones, coordinates));
                if (snapped.problem) { toast.error(snapped.problem, { position: 'top-center' }); return false; }
                coordinates = snapped.coordinates; properties = snapped.properties;
              }
              if (type === 'green_space' && properties?.studio_park_outline && id) {
                const parcel=parkFrame(coordinates);
                if(typeof parcel==='string'){toast.error(parcel,{position:'top-center'});return false;}
                const problem=placementProblem(coordinates,siteZones,siteBoundaryForFootprint(siteZones,coordinates),undefined);
                if(problem){toast.error(problem,{position:'top-center'});return false;}
                setActiveSitePlannerTool(null);
                setDrawnPark({project:id,coordinates,height:Number(properties.terrain_elevation_m),parcel});
                return true;
              }
              if (type === 'green_space' && isFlexiblePark(properties)) {
                const problem = parkOutlineProblem(coordinates)
                  ?? flexibleParkFitProblem(coordinates, properties)
                  ?? placementProblem(coordinates, siteZones, siteBoundaryForFootprint(siteZones, coordinates), undefined);
                if (problem) { toast.error(problem, {position:'top-center'}); return false; }
              }
              if (isFixedSectionStreet({zone_type:type, properties})) {
                const problem = specialistConnectionProblem({coordinates,properties},siteZones)
                  ?? brtConnectionProblem({coordinates,properties},siteZones)
                  ?? streetConnectionProblem({coordinates,properties},siteZones)
                  ?? nativeStreetRouteProblem({coordinates,properties},siteBoundaryForFootprint(siteZones, coordinates))
                  ?? streetRouteProblem(coordinates, streetSectionWidth({zone_type:type, properties}),
                  parsePersistedCenterline(properties?.plan_route_controls) ?? undefined, properties)
                  ?? placementProblem(coordinates, siteZones,
                    publicRoadConnectionFits({ zone_type: type, properties }, coordinates, siteBoundaryForFootprint(siteZones, coordinates))
                      ? null : siteBoundaryForFootprint(siteZones, coordinates), undefined, { allowStreetIntersections: true, properties });
                if (problem) { toast.error(problem, {id:'street-route-validation',position:'top-center'}); return false; }
              }
              handleZoneCreated(coordinates, type, properties);
            }}
            onZoneUpdated={reshapeObject}
            onCopyZone={copySurface}
            onPasteZone={pasteSurface}
            canPasteZone={canPasteSurface}
            onZoneSelected={(zoneId) => { if (zoneId) selectZone(zoneId); else selectZone(null); }}
            onZoneDeleted={(zoneId) => deleteZone.mutate(zoneId)}
            onBuildingDeleted={(buildingId) => deleteModeledBuilding.mutate(buildingId)}
            onGlobeReady={setGlobeRefs}
            onModeledBuildingsChange={setModeledBuildingIds}
            measureModeActive={measureActive}
            interactionPaused={Boolean(explore || views360.selected || (drawnPark && drawnPark.project===id)) || editingProjectDetails || editingBenchDetails || renderViewerActive || showPlanningReport || showShare || showVersions || showTour || (showReferenceLayers && !studyMap.editing) || showCatalogue || Boolean(connectionZone && !entrancePick)}
            onMeasureModeChange={handleMeasureModeChange}
          />
        </Suspense>

        {/* On narrow screens the workflow sheet shares the space used by the Walk controls. */}
        <div
          style={entrancePick ? {display:'none'} : undefined}
          className={`pointer-events-none absolute inset-x-3 bottom-3 z-30 min-h-0 max-h-[42dvh] overflow-y-auto overscroll-contain max-lg:peer-data-[walk-mode=active]/globe:hidden lg:inset-x-auto lg:left-4 lg:top-28 lg:bottom-16 lg:w-64 lg:max-h-none lg:overflow-y-auto lg:pr-2 ${activeSitePlannerTool || placementDraft || showDetailCatalogue || (selectedZone && (assetForZone(selectedZone) || isFixedSectionStreet(selectedZone))) ? 'hidden lg:block' : ''}`}
        >
          <StudioToolSheet navigation={<StudentWorkflowNav step={activeStudentStep} onChange={changeStudentStep} />}
            notice={(pendingDrafts.length > 0 || saveError || siteZonesError) && <StudioSaveStatus
              saving={isSaving} draftCount={pendingDrafts.length} draftsPersistOnDevice={draftsPersistOnDevice}
              loadError={Boolean(siteZonesError)} onRetry={() => pendingDrafts.forEach(retryDraft)} onReload={() => { void reloadSavedVersion(); }}
              discardableCount={discardableDrafts.length} onDiscardRejected={() => discardableDrafts.forEach(discardDraft)} saveError={saveError} />}>
            {showGlobeRender && shadowToggle}
            {activeStudentStep !== 'design' && !showGlobeRender && !showVideoRender && <StudentStepPanel
              siteOptions={null}
              walkControls={<div ref={setWalkControlTarget} />}
              presentTools={<>
                {!showBeforeAfter && shadowToggle}
                {ShadowStudyPanel && shadowPanelOpen && shadowTool && shadowSettings && <div className="lg:fixed lg:bottom-16 lg:right-4 lg:top-28 lg:w-[21rem] lg:overflow-y-auto lg:overscroll-contain">
                  {automatic3D.sceneError ? <section aria-label="Design shadow analysis" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                    <h3 className="font-bold">Shadows from your design</h3>
                    <div role="alert">
                      <p className="font-semibold">Update the 3D design before studying shadows.</p>
                      {cityPromptWorkflow.canRender && <p>{automatic3D.sceneError}</p>}
                    </div>
                  </section> : <Suspense fallback={<p role="status">Loading shadows…</p>}>
                  <ShadowStudyPanel time={shadowSettings.time} onChange={time => shadowTool.setShadowSettings({ ...shadowSettings, time })}
                    mode={shadowSettings.mode} onModeChange={mode => shadowTool.setShadowSettings({ ...shadowSettings, mode })}
                    latitude={shadowLatitude} longitude={shadowLongitude}
                    capture={globeRefs?.shadowGroundReady ? globeRefs.captureShadowStudy : undefined}
                    projectName={project.name} groundLabel={globeRefs?.shadowGroundLabel}
                    hoursLegend={hoursGrid && hoursRun ? hoursRun.area.label + ' · ' + minuteLabel(shadowSettings.start) + '–' +
                      minuteLabel(shadowSettings.end) + ' Alberta Time · ' + (hoursGrid.daylightMinutes / 60).toFixed(2) + ' h daylight' : undefined}
                    hoursControls={ShadowHoursControls && <ShadowHoursControls areas={shadowAreas} settings={shadowSettings}
                      updateSettings={shadowTool.setShadowSettings} design={shadowDesign}
                      calculate={globeRefs?.shadowGroundReady ? globeRefs.calculateShadowHours : undefined}
                      comparisonKey={shadowTool.comparisonKey}
                      run={hoursRun} onRun={value => shadowTool.setShadowRun({ projectId: id, value })}
                      cell={shadowTool.shadowCell} onInspect={shadowTool.setShadowCell} />} />
                  </Suspense>}
                </div>}
              </>}
              step={activeStudentStep} hasSite={Boolean(cityPromptWorkflow.activeBoundary && isPersistedZoneId(cityPromptWorkflow.activeBoundary.id))}
              drawingSite={activeSitePlannerTool === 'site_boundary'} location={project.location?.address}
              canRender={cityPromptWorkflow.canRender} renderReason={cityPromptWorkflow.renderReason}
              streetAccessNotice={streetAccessNotice}
              landscapeNeedsRefresh={studentLandscapeNeedsRefresh(cityPromptWorkflow.activeBoundary)}
              automatic3DStatus={automatic3D.status} automatic3DMessage={automatic3D.message}
              unassignedSurfaceCount={siteZones.filter(isUnassignedGroundSurface).length}
              onUseGrassForAll={() => siteZones.filter(isUnassignedGroundSurface).forEach(zone => updateZone.mutate({ zoneId: zone.id, data: { properties: chooseGroundSurface(zone.properties, 'grass') }, previousData: { properties: zone.properties } }))}
              onSite={() => { setStudentStep('site'); handleSiteBoundary(); }}
              onAddSiteBoundary={handleAddSiteBoundary}
              onDesign={() => changeStudentStep('design')}
              onImage={handleOpenGlobeRender} onVideo={handleOpenVideoRender} onRefreshLandscape={automatic3D.retry} onRetry3D={automatic3D.retry} />}
            {activeStudentStep === 'site' && <div className="mt-3 space-y-3">
              <SiteMenuSections onOpen={{ policy: () => { void cityPolicyMaps.prefetch(); } }} sections={siteMenuSections} />
            </div>}
            <div hidden={activeStudentStep !== 'design'}>
            <SitePlannerToolbar
              streetPlacement={CALGARY_LOCAL_PLACEMENT}
              streetInPlacement
              groundSurfaceInPlacement
              advancedSlot={<div ref={setMapToolsTarget} className="grid gap-2" aria-label="3D viewing tools" />}
              placementSlot={<PlacementPalette projectId={id} projectZones={siteZones}
                onPickPark={park=>{
                  setActiveSitePlannerTool(null);selectZone(null);setMeasureActive(false);
                  useViewerStore.getState().setStreetViewActive(false);
                  setPlacementDraft(parkPlacementDraft(park));
                  toast('Click to place your park.');
                }} primaryAction={<div className="grid gap-2">
                <button type="button" aria-pressed={activeSitePlannerTool === 'development_area'}
                  onClick={() => {
                    cancelPlacement(); useViewerStore.getState().setStreetViewActive(false);
                    handleMeasureModeChange(false);
                    setActiveSitePlannerTool('development_area', NEW_GROUND_SURFACE_PROPERTIES);
                  }}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 py-2 text-sm font-bold text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  title="Draw a ground surface">
                  <Layers3 size={20} aria-hidden="true" /> Ground surface
                </button>
                {canPasteSurface && <button type="button"
                  onClick={pasteSurface} disabled={isSaving||Boolean(activeSitePlannerTool||placementDraft)}
                  className="min-h-11 rounded-lg border-2 border-slate-900 bg-white px-3 text-sm font-bold disabled:opacity-50">
                  Paste surface
                </button>}
                <button type="button"
                  onClick={async () => {
                    const result = await projectDetails.refetch();
                    if (result.data) {
                      cancelPlacement(); setActiveSitePlannerTool(null); selectZone(null);
                      setShowDetailCatalogue(true);
                    } else toast.error('Details could not load. Please try again.');
                  }}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-slate-900 bg-white px-3 py-2 text-sm font-bold text-slate-950 hover:bg-lime-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  title="Add and arrange benches, trees and other small objects">
                  <Trees size={20} aria-hidden="true" /> Add details
                </button>
              </div>} selected={placementDraft?.assetId ?? null} onPick={pickObject} onCancel={cancelPlacement}
                status={automatic3D.status} message={automatic3D.message} onRetry={automatic3D.retry} canRefreshDetail={automatic3D.canRefreshDetail}
                onBrowseChange={open => { setShowCatalogue(open); if (open) { setShowDetailCatalogue(false); detailPlacement.choose(null); } }}
                onDrawPark={() => {
                  cancelPlacement(); selectZone(null); handleMeasureModeChange(false);
                  useViewerStore.getState().setStreetViewActive(false);
                  detailPlacement.choose(null); setShowDetailCatalogue(false);
                  setActiveSitePlannerTool('green_space',{studio_park_outline:true});
                  toast('Draw 3–32 corners. Finish the outline to open Create park.');
                }}
                onDrawParkingLot={() => {
                  cancelPlacement(); selectZone(null); handleMeasureModeChange(false);
                  useViewerStore.getState().setStreetViewActive(false);
                  detailPlacement.choose(null); setShowDetailCatalogue(false);
                  setActiveSitePlannerTool('parking', drawnParkingProperties());
                }}
                onPickGenerated={model => {
                  setActiveSitePlannerTool(null); selectZone(null); setMeasureActive(false);
                  useViewerStore.getState().setStreetViewActive(false);
                  setPlacementDraft(generatedPlacementDraft(model));
                  toast('Click to place your saved model. No generation credits are used.');
                }}
                onPickCanonical={selection => {
                  if (selection.choice.domain !== 'street_pathway') {
                    pickObject((selection.choice.domain === 'building' ? canonicalBuildingAsset(selection) : canonicalParkAsset(selection)).id);
                    return;
                  }
                  cancelPlacement(); selectZone(null); setMeasureActive(false);
                  useViewerStore.getState().setStreetViewActive(false);
                  const drawing = { type: 'road' as const, properties: canonicalStreetAsset(selection).properties };
                  setActiveSitePlannerTool(drawing.type, drawing.properties);
                }}
                activeStreetVariant={activeSitePlannerTool === 'road' ? String(activeToolProperties?.road_selected_variant_id ?? '') : undefined}
                projectSections={projectStreetSections}
                onCustomStreet={section => {
                  cancelPlacement(); selectZone(null); setMeasureActive(false);
                  useViewerStore.getState().setStreetViewActive(false);
                  setActiveSitePlannerTool('road', customStreetProperties(section));
                }}
                onPickStreet={asset => {
                  cancelPlacement(); selectZone(null); setMeasureActive(false);
                  useViewerStore.getState().setStreetViewActive(false);
                  setActiveSitePlannerTool('road', asset.properties);
                }} />}
              onLeavePlacement={cancelPlacement}
              layout="sidebar"
              isGlobeMode
              onShowGuide={() => setShowTour(true)}
              onToggleHistory={handleToggleHistory}
              historyOpen={showHistory}
              measureActive={measureActive}
              onMeasureModeChange={handleMeasureModeChange}
              onMasterPlan={handleMasterPlan}
              masterPlanActive={masterPlanActive}
              onSiteBoundary={handleSiteBoundary}
              bottomSlot={
                !showGlobeRender && !showVideoRender ? (
                  <div className="flex flex-col gap-1">
                    {pendingDrafts.length === 0 && !saveError && !siteZonesError && <StudioSaveStatus saving={isSaving} draftCount={0} draftsPersistOnDevice={draftsPersistOnDevice} loadError={false} onRetry={() => pendingDrafts.forEach(retryDraft)} onReload={() => { void reloadSavedVersion(); }}
                      discardableCount={discardableDrafts.length} onDiscardRejected={() => discardableDrafts.forEach(discardDraft)} saveError={saveError} />}
                    <ProjectExportButton key={project.id} projectName={project.name} zones={siteZones} layers={references.layers}
                      buildings={project.buildings} details={projectDetails.data}
                      fallbackOrigin={project.location?[project.location.longitude,project.location.latitude]:undefined}
                      blockedReason={isSaving||pendingDrafts.length||saveError?'Save your changes before exporting.':
                        projectDetails.isLoading?'Loading saved project details…':projectDetails.isError?'Reload the project to restore its saved details.':undefined} />
                  </div>
                ) : null
              }
            />
            </div>
          </StudioToolSheet>
        </div>

        <div className="absolute right-3 top-16 z-40 max-w-[calc(100vw-1.5rem)] sm:right-4 sm:top-2">
          <StudioControls layersOpen={showReferenceLayers} onLayers={() => { selectZone(null); setShowReferenceLayers((open) => !open); }}
            onReport={() => { setActiveSitePlannerTool(null); setShowPlanningReport(true); }} onTeam={() => setShowShare(true)} onVersions={() => { setActiveSitePlannerTool(null); setShowVersions(true); }} onHelp={() => setShowTour(true)} />
          {teammateChanges.summary && !showVersions && <div className="mt-2 max-w-md"><TeammateChangesBanner description={describeTeammateChanges(teammateChanges.summary)}
            onReload={() => { teammateChanges.dismiss(); void Promise.all([reloadZones(), reloadProject(), references.refetch(), projectDetails.refetch()]); }} onDismiss={teammateChanges.dismiss} /></div>}
        </div>
        {showReferenceLayers && !showPlanningReport && <aside aria-label="Map layers" className={`absolute bottom-20 right-3 top-32 z-40 max-w-[calc(100vw-1.5rem)] flex-col gap-3 overflow-y-auto rounded-xl bg-white/95 p-3 shadow-xl sm:right-4 sm:top-20 ${studyMap.editing?'hidden':'flex'}`}>
          <div className="sticky -top-3 z-10 flex items-center justify-between bg-white py-1"><h2 className="font-semibold text-slate-900">Map layers</h2><button onClick={() => setShowReferenceLayers(false)} aria-label="Close layers" className="flex h-11 w-11 items-center justify-center"><X size={18} /></button></div>
          <SiteMenuSections onOpen={{ policy: () => { void cityPolicyMaps.prefetch(); } }} sections={siteMenuSections} className="rounded-xl border border-slate-200 bg-white p-2" />
          <h3 className="pt-1 text-sm font-bold text-slate-900">Project layers</h3>
          <ReferenceLayersPanel layers={references.layers} hiddenIds={references.hiddenIds} onToggle={references.toggleLayer}
            onDelete={references.canEdit ? references.removeLayer : undefined} deletingId={references.deletingId}
            isLoading={references.isLoading} error={references.error} onRetry={() => { void references.refetch(); }} />
          <LayersPanel siteZones={siteZones} hiddenLayers={hiddenLayers} onToggleLayer={toggleLayer} onDeleteLayer={deleteLayer} deletingLayer={deletingLayer} />
          <SiteElevation lat={project.location?.latitude} lon={project.location?.longitude} />
        </aside>}
        {!studyMap.editing && !localPolicy.selected && !cityPolicyMaps.selected && <ZoningCatalogueCard zone={selectedZoning} onClose={() => selectZoning(null)} />}
        {!studyMap.editing && <PolicyDetailsCard selected={localPolicy.selected} onClose={localPolicy.clearSelection} />}
        {!studyMap.editing && !localPolicy.selected && <CityPolicyDetailsCard map={cityPolicyMaps.selected} feature={cityPolicyMaps.selectedFeature} snapshot={cityPolicyMaps.selectedSnapshot} onClose={cityPolicyMaps.clearSelection} />}
        {showPlanningReport && <StudioDialog title="Planning report" onClose={closePlanningReport}>
          <TerraceSummary zones={siteZones}/>
          <StudentPlanningReport projectId={project.id} zoneIds={visibleZones.filter((zone) => isPersistedZoneId(zone.id)).map((zone) => zone.id)}
            getPolicyMapEvidence={() => collectPolicyMapEvidence(getActiveSiteBoundary(siteZones)?.coordinates ?? [], siteZones, references.layers)}
            getSelections={access => reportSelections(visibleZones.filter(zone => isPersistedZoneId(zone.id)),
              zoningLabels.enabled ? zoningLabels.data?.districts ?? [] : [], references.visibleLayers, access)}
            getParkAccessSnapshot={() => siteZones.every(zone => isPersistedZoneId(zone.id) && zone.updated_at)
              ? resolveManualParkAccess(siteZones, {}, visibleZones.filter(zone => zone.zone_type === 'road').map(zone => zone.id), transportContext)
              : undefined}
            planChangeToken={siteZones.map((zone) => `${zone.id}:${zone.updated_at}`).join('|')} canEdit
            onSelectZone={(zoneId) => { closePlanningReport(); selectZone(zoneId); }} />
        </StudioDialog>}
        {showShare && <ShareModal projectId={project.id} projectName={project.name} onClose={() => setShowShare(false)} />}
        {views360.selected && <Suspense fallback={<p role="status">Opening 360°…</p>}>
          <SavedView360 item={views360.selected}
            number={pinNumber(views360.views, views360.selected)}
            stale={Boolean(views360.design && views360.selected.design !== views360.design)}
            onClose={()=>views360.setSelected(undefined)}
            regenerate={globeRefs?.exploreSource ? ()=>{
              const source=globeRefs.exploreSource?.();
              if(!source)return;
              changeStudentStep('present');
              setRegenerating(views360.selected);
              setExplore(source);
              views360.setLive(false);
              views360.setSelected(undefined);
            }:undefined} />
        </Suspense>}
        {explore && !views360.selected && !views360.live && activeStudentStep === 'present' &&
          <Suspense fallback={<p role="status">Opening viewpoint map…</p>}>
            <ViewPicker source={explore} title={project.name} data={views360} initial={regenerating}
              buildings={visibleBuildings} zones={visibleZones}
              canEdit
              reason={isSaving || pendingDrafts.length || saveError ? 'Wait for your design to save.'
                : automatic3D.busy || automatic3D.sceneError || !globeRefs?.isImageViewportReady
                  ? 'Finish the 3D update before generating.' : ''}
              onClose={()=>{setExplore(null);setRegenerating(undefined);views360.setNotice(undefined)}}/>
          </Suspense>}
        {!explore && !views360.selected && !showProjectRenders && (views360.job || views360.notice) &&
          <div className="absolute bottom-16 left-3 z-30 flex max-w-[92%] items-center gap-3 rounded-xl bg-slate-950 p-3 text-sm text-white shadow-lg">
            {views360.job ? <><span role="status">360° · {views360.job.message} {views360.job.progress == null ? '' : views360.job.progress+'%'}</span>
              {(views360.job.canCancel || views360.job.error) && <button className="underline" onClick={views360.cancel}>{views360.job.error?'Dismiss':'Cancel'}</button>}</>
              : <><button className="text-lime-300" onClick={()=>views360.open(views360.notice!)}>360° ready · Open view</button>
              <button aria-label="Dismiss view notification" onClick={()=>views360.setNotice(undefined)}><X size={16}/></button></>}
          </div>}
        {explore && views360.live && activeStudentStep === 'present' &&
          <Suspense fallback={<p role="status" className="fixed left-1/2 top-1/2 z-50 rounded-lg bg-white p-4">Opening 360° view…</p>}>
            <Explore360 source={explore} title={project.name} onClose={() => setExplore(null)}
              onSaved={BeforeAfterPanel && globeRefs?.captureBeforeAfter && globeRefs.isImageViewportReady
                ? () => { setExplore(null); setShowBeforeAfter(true); } : undefined} />
          </Suspense>}
        {BeforeAfterPanel && showBeforeAfter && globeRefs?.captureBeforeAfter &&
          <StudioDialog title="Compare before and after" onClose={closeBeforeAfter}>
            {shadowToggle && <nav aria-label="Present toolbar" className="mb-3 sm:max-w-52">{shadowToggle}</nav>}
            <Suspense fallback={<p role="status">Loading the comparison…</p>}>
              <BeforeAfterPanel capture={globeRefs.captureBeforeAfter} savedRenders={savedRenders} />
            </Suspense>
          </StudioDialog>}
        {showVersions && <StudioDialog title="Versions" onClose={() => setShowVersions(false)}>
          <VersionsPanel projectId={project.id} projectName={project.name} hasUnsavedDrawings={pendingDrafts.length > 0}
            onRestored={async () => { selectZone(null); await Promise.all([reloadZones(), reloadProject()]); }}
            onOpenCopy={(copyId) => { setShowVersions(false); navigate(`/projects/${copyId}`); }} />
        </StudioDialog>}
        {showTour && <OnboardingTour placementMode forceShow onComplete={() => setShowTour(false)} />}

        {editingProjectDetails && projectDetails.data && <ProjectDetailEditor project={project} zones={siteZones} data={projectDetails.data} onClose={()=>setEditingProjectDetails(false)}/>}
        {showDetailCatalogue && <DetailPlacementPanel placement={detailPlacement} canEdit={Boolean(projectDetails.data?.can_edit)}
          onClose={() => { setShowDetailCatalogue(false); detailPlacement.choose(null); }}
          onArrange={() => { detailPlacement.choose(null); setShowDetailCatalogue(false); setEditingProjectDetails(true); }} />}
        {/* Zone properties panel */}
        {selectedZone && !entrancePick && assetForZone(selectedZone) && advancedZoneId !== selectedZone.id && !placementDraft && !showHistory && !measureActive && (
          <ReshapePanel previewDistrict={districtFor} previewParkAccess={parkAccessFor} district={district} calgary={selectionIsCalgary} parkAccess={selectedParkAccess} zone={selectedZone} disabled={isSaving}
            onSaveDetails={properties => updateZone.mutateAsync({zoneId:selectedZone.id,data:{properties},previousData:{properties:selectedZone.properties}})}
            onDetailsEditingChange={setEditingBenchDetails}
            zones={siteZones} onUpdateParkLayout={data => updateZone.mutateAsync({zoneId:selectedZone.id,data,previousData:{coordinates:selectedZone.coordinates,properties:selectedZone.properties}})}
            onUpdateDesign={properties => {
              const footprintChanged=properties.building_footprint_scale!==selectedZone.properties?.building_footprint_scale;
              const nextAsset=assetForZone({properties});
              const coordinates=fitCoordinates(selectedZone,properties) ?? (nextAsset ? buildingOnlySelectionCoordinates(selectedZone,nextAsset) : selectedZone.coordinates);
              const resized=coordinates!==selectedZone.coordinates;
              const problem=footprintChanged || resized ? placementProblem(coordinates,siteZones,getActiveSiteBoundary(siteZones),selectedZone.id,{properties}) : null;
              if(problem){toast.error(problem,{position:'top-center'});return;}
              updateZone.mutate({ zoneId: selectedZone.id, data: { properties,...(resized?{coordinates}:{}) },
                previousData: { properties: selectedZone.properties,...(resized?{coordinates:selectedZone.coordinates}:{}) } });
            }}
            onTerrace={['building','residential','green_space'].includes(selectedZone.zone_type)?()=>setTerraceZoneId(selectedZone.id):undefined}
            onReshape={(coordinates, mode) => reshapeObject(selectedZone.id, coordinates, mode)} onClose={closeObjectProperties}
            onDelete={() => deleteZone.mutate(selectedZone.id)} onDuplicate={pickObject} onMore={() => setAdvancedZoneId(selectedZone.id)} />
        )}
        {selectedZone && !entrancePick && isFixedSectionStreet(selectedZone) && advancedZoneId !== selectedZone.id && !placementDraft && !showHistory && !measureActive && (
          <StreetRoutePanel key={selectedZone.id} zone={selectedZone} zones={siteZones} disabled={isSaving} onReshape={coords=>reshapeObject(selectedZone.id, coords)}
            onDuplicate={async (eastM, northM) => {
              if (pendingDrafts.length > 0) throw new Error('Resolve the pending save with Retry or Discard before creating another copy.');
              const copy = duplicateStreet(selectedZone, eastM, northM);
              const boundary = getActiveSiteBoundary(siteZones);
              const problem = specialistConnectionProblem(copy, siteZones) ?? brtConnectionProblem(copy, siteZones)
                ?? streetConnectionProblem(copy, siteZones)
                ?? nativeStreetRouteProblem(copy, boundary)
                ?? streetRouteProblem(copy.coordinates, Number(copy.properties.width), parsePersistedCenterline(copy.properties.plan_route_controls) ?? undefined, copy.properties)
                ?? placementProblem(copy.coordinates, siteZones, boundary, undefined, { allowStreetIntersections: true, properties:copy.properties });
              if (problem) throw new Error(problem);
              const created = await createZone.mutateAsync(copy);
              selectZone(created.id);
            }}
            onUpdateDesign={data => {
              const problem = (!streetEditConnectionCheck(selectedZone, siteZones)({ ...selectedZone, ...data })
                ? 'This section needs more room at an existing junction. Keep this street type or move the junction first.' : null)
                ?? nativeStreetRouteProblem({...selectedZone,...data},getActiveSiteBoundary(siteZones))
                ?? specialistConnectionProblem({...selectedZone,...data},siteZones)
                ?? brtConnectionProblem({...selectedZone,...data},siteZones)
                ?? streetConnectionProblem({...selectedZone,...data},siteZones)
                ?? streetRouteProblem(data.coordinates, Number(data.properties.width),
                parsePersistedCenterline(data.properties.plan_route_controls) ?? undefined, data.properties)
                ?? placementProblem(data.coordinates, siteZones,
                  publicRoadConnectionFits({ ...selectedZone, ...data }, data.coordinates, getActiveSiteBoundary(siteZones)) ? null : getActiveSiteBoundary(siteZones), selectedZone.id,
                  { allowStreetIntersections: true, properties:data.properties });
              if (problem) { toast.error(problem); return false; }
              updateZone.mutate({ zoneId: selectedZone.id, data,
                previousData: { coordinates: selectedZone.coordinates, properties: selectedZone.properties } });
            }}
            onSaveTraffic={properties => updateZone.mutate({
              zoneId: selectedZone.id, data: { properties }, previousData: { properties: selectedZone.properties },
            })}
            connectionLeavesSite={publicRoadConnectionFits(selectedZone, selectedZone.coordinates, getActiveSiteBoundary(siteZones))}
            onPublicConnection={enabled => updateZone.mutate({zoneId: selectedZone.id, data: {
              properties: {...selectedZone.properties, connect_to_public_road: enabled},
            }, previousData: { properties: selectedZone.properties }})}
            onClose={closeObjectProperties} onDelete={()=>deleteZone.mutate(selectedZone.id)} onMore={()=>setAdvancedZoneId(selectedZone.id)} />
        )}
        {selectedZone && isDrawnParking(selectedZone) && <DrawnParkingPanel zone={selectedZone} disabled={isSaving} onClose={closeObjectProperties} onDelete={()=>deleteZone.mutate(selectedZone.id)} onChange={properties=>updateZone.mutate({zoneId:selectedZone.id,data:{properties},previousData:{properties:selectedZone.properties}})}/>}
        {selectedZone && groundSurfaceFor(selectedZone) && !isDrawnParking(selectedZone) && <GroundSurfacePanel zone={selectedZone} disabled={isSaving} onClose={closeObjectProperties} onCopy={()=>copySurface(selectedZone.id)} onDelete={()=>deleteZone.mutate(selectedZone.id)} onChange={properties=>updateZone.mutate({zoneId:selectedZone.id,data:{properties},previousData:{properties:selectedZone.properties}})}/>}
        {selectedZone && selectedDesign?.kind==='park' && !showHistory && !measureActive && !placementDraft && !showCatalogue &&
          <aside aria-label="Your park" className="absolute right-3 top-28 z-40 max-h-[65dvh] w-72 max-w-[94vw] overflow-auto rounded-xl border-2 border-slate-900 bg-[#fff9ec] p-3 text-slate-900 shadow-xl max-lg:bottom-3 max-lg:top-auto">
            <div className="flex items-center justify-between"><h2 className="break-words font-bold">{selectedDesign.name}</h2>
              <button type="button" className="min-h-11 min-w-11" aria-label="Close park settings" onClick={closeObjectProperties}>×</button></div>
            <button type="button" className="min-h-11 w-full rounded-lg border-2 border-slate-900 bg-[#c9ff3d] font-bold" disabled={isSaving}
              onClick={()=>setCreatorZone(selectedZone.id)}>Edit park</button>
            <GenericPlanningInformation zones={siteZones} zone={selectedZone} district={district} access={selectedParkAccess}/>
            <button type="button" className="mt-3 min-h-11 w-full rounded-lg border border-red-800 text-sm text-red-800" disabled={isSaving}
              onClick={()=>deleteZone.mutate(selectedZone.id)}>Delete park</button>
          </aside>}
        {id && drawnPark?.project===id &&
          <Suspense fallback={<p role="status">Opening creator…</p>}>
            <DesignCreator projectId={id} kind="park" parcel={withParkSite(drawnPark.parcel,drawnPark.coordinates,siteZones)}
              boundary={{coordinates:drawnPark.coordinates}}
              zones={siteZones} onClose={()=>setDrawnPark(null)} onBuilding={()=>{}} onPark={()=>{}}
              onUpdatePark={async (park,resized)=>{
                const {height}=drawnPark;
                const coordinates=resized??drawnPark.coordinates;
                const problem=placementProblem(coordinates,siteZones,siteBoundaryForFootprint(siteZones,coordinates),undefined);
                if(problem){toast.error(problem);throw new Error(problem);}
                const zone=await createZone.mutateAsync({coordinates,zone_type:'green_space',
                  properties:{...placementDraftProperties(parkPlacementDraft(park),height),studio_park_outline:true}});
                selectZone(zone.id);
              }}/>
          </Suspense>}
        {selectedZone && selectedDesign && creatorZone===selectedZone.id && id &&
          <Suspense fallback={<p role="status">Opening creator…</p>}>
            <DesignCreator key={selectedZone.id} projectId={id} kind={selectedDesign.kind} initial={selectedDesign}
              parcel={fittedSite(selectedZone,siteZones)}
              boundary={selectedZone.properties?.studio_park_outline?{coordinates:selectedZone.coordinates,zoneId:selectedZone.id}:undefined}
              zones={siteZones} onClose={()=>setCreatorZone(null)}
              onUpdatePark={selectedDesign.kind==='park'?async (park,resized)=>{
                if(resized) {
                  const problem=placementProblem(resized,siteZones,siteBoundaryForFootprint(siteZones,resized),selectedZone.id);
                  if(problem){toast.error(problem);throw new Error(problem);}
                }
                await updateZone.mutateAsync({zoneId:selectedZone.id,data:{...(resized?{coordinates:resized}:{}),name:park.name,properties:{
                  ...selectedZone.properties,studio_design:park,map_label:park.name,
                }},previousData:{...(resized?{coordinates:selectedZone.coordinates}:{}),name:selectedZone.name,properties:selectedZone.properties}});
              }:undefined}
              onPark={park=>{setCreatorZone(null);closeObjectProperties();setPlacementDraft(parkPlacementDraft(park));}}
              onBuilding={model=>{setCreatorZone(null);closeObjectProperties();setPlacementDraft(generatedPlacementDraft(model));}}/>
          </Suspense>}
        {selectedZone && selectedDesign?.kind!=='park' && !groundSurfaceFor(selectedZone) && !entrancePick && ((!assetForZone(selectedZone) && !isFixedSectionStreet(selectedZone)) || advancedZoneId === selectedZone.id) && !showHistory && !measureActive && (
          <ZonePropertiesPanel
            key={selectedZone.id}
            belowGlobeControls
            planningInfo={!assetForZone(selectedZone) && !isFixedSectionStreet(selectedZone) && (
              <><GenericPlanningInformation zones={siteZones} zone={selectedZone} district={district} access={selectedParkAccess} />
                {selectedDesign?.kind==='building'&&<button type="button" className="mt-2 min-h-11 w-full rounded-lg border-2 border-slate-900 bg-[#c9ff3d] text-sm font-bold text-slate-900"
                  onClick={()=>setCreatorZone(selectedZone.id)}>Edit a copy of this building</button>}</>
            )}
            captureLandscapeContext={globeRefs?.captureDirect3D ? boundary => globeRefs.captureDirect3D!({
              landscapeBoundary: boundary, includeGeometryPasses: false, maxLongEdge: 1280,
            }) : undefined}
            zone={selectedZone}
            savedVersionReload={savedVersionReload}
            onUpdate={(zoneId, data) => {
              const previousZone = siteZones.find((z) => z.id === zoneId);
              updateZone.mutate({
                zoneId,
                data,
                previousData: previousZone
                  ? { name: previousZone.name, color: previousZone.color, properties: previousZone.properties }
                  : undefined,
              });
              if (siteZones) rebufferRoadOnUpdate(zoneId, data, siteZones, handleZoneUpdated);
            }}
            onDelete={(zoneId) => deleteZone.mutate(zoneId)}
            onClose={closeObjectProperties}
            onAIGenerate={(buildingId, prompt, tab) => {
              setAiGenerateInitialPrompt(prompt);
              setAiGenerateInitialTab(tab);
              setAiGenerateBuildingId(buildingId);
            }}
            onOpenBlockEditor={(draftZone) => setLegoZone(draftZone)}
            buildings={project.buildings}
            allZones={siteZones}
          />
        )}

        {terraceZone && <TerraceEditor key={terraceZone.id} zone={terraceZone} zones={siteZones} disabled={isSaving} onClose={()=>setTerraceZoneId(null)} onSave={async properties=>{
          await updateZone.mutateAsync({zoneId:terraceZone.id,data:{properties},previousData:{properties:terraceZone.properties}});
        }}/>}
        {connectionZone && <ConnectionEditor key={connectionZone.id} zone={connectionZone} zones={siteZones} transportContext={transportContext} visibleIds={visibleZones.map(zone=>zone.id)} disabled={isSaving}
          onPickEntrance={request=>{
            setActiveSitePlannerTool(null);setMeasureActive(false);useViewerStore.getState().setStreetViewActive(false);
            setEntrancePick({...request,finish:result=>{setEntrancePick(null);request.finish(result);}});
          }}
          onClose={()=>{setEntrancePick(null);setConnectionZoneId(null);}} onSave={async properties=>{
            await updateZone.mutateAsync({zoneId:connectionZone.id,data:{properties},previousData:{properties:connectionZone.properties}});
          }} />}
        {showHistory && !showGlobeRender && id && (
          <HistoryPanel
            projectId={id}
            siteZones={siteZones}
            onClose={() => setShowHistory(false)}
          />
        )}

        {showGlobeRender && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 border-2 border-lime-300" />}

        {showVideoRender && id && (
          <VideoGeneratePanel
            projectId={id}
            siteZones={visibleZones}
            buildings={visibleBuildings}
            onBeforeCapture={prepareForVideoCapture}
            captureAerialFrame={captureVideoAerialFrame}
            captureRouteControls={captureVideoRouteControls}
            detailsRevision={renderDetailsRevision}
            onVideoSaved={rememberSavedVideo}
            presentTools={shadowToggle}
            peopleDirection={buildPeopleDirection(projectDetails.data?.props)}
            onClose={() => setShowVideoRender(false)}
          />
        )}

        {/* Back button */}
        <div className="absolute left-4 top-4 z-30 flex max-w-[calc(100vw-2rem)] items-center gap-3 sm:top-2 sm:max-w-[calc(100vw-26rem)]">
          <Link to="/projects" aria-label="Back to projects" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gray-900/90 backdrop-blur-sm hover:bg-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
            <ArrowLeft size={18} className="text-white" />
          </Link>
          <span className="min-w-0 max-w-[calc(100vw-5.5rem)] truncate rounded-lg bg-slate-950/85 px-3 py-2 text-sm font-medium text-white sm:max-w-sm">
            {project.name}
          </span>
        </div>

        {/* Street View Panel — with globe 3D tiles capture */}

        <ProjectRendersTray
          views={views360.views}
          job={views360.job}
          onSelect360={v=>{setShowProjectRenders(false);views360.open(v)}}
          renders={savedRenders}
          videos={savedVideos}
          open={showProjectRenders}
          onToggle={() => setShowProjectRenders((open) => !open)}
          onClose={() => setShowProjectRenders(false)}
          onSelect={setRenderLightbox}
          onSelectVideo={setVideoLightbox}
        />

        <StreetViewPanel
          siteZones={visibleZones}
          projectId={project?.id}
          globeCapture={handleGlobeStreetCapture}
          {...(import.meta.env.VITE_SHADOW_STUDY === '1' ? { shadowCaptureTime: shadowSettings?.time } : {})}
          detailsRevision={renderDetailsRevision}
          buildings={visibleBuildings}
          onRenderSaved={rememberSavedRender}
          onPrepareCommunity3D={automatic3D.retry}
        />

        {renderLightbox && (
          <div
            className="fixed inset-0 z-[250] flex items-center justify-center bg-black/80 backdrop-blur-sm"
            onClick={() => setRenderLightbox(null)}
          >
            <div className="relative max-h-[90vh] max-w-[90vw]" onClick={(event) => event.stopPropagation()}>
              <img
                src={resolveApiFileUrl(renderLightbox.image_url)}
                alt={renderLightbox.prompt || 'Saved render'}
                className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl"
              />
              {savedRenders.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepRenderLightbox(-1)}
                    className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white/85 shadow-lg ring-1 ring-white/20 transition hover:bg-black/80 hover:text-white"
                    aria-label="Previous render"
                    title="Previous render (Left or A)"
                  >
                    <ArrowLeft size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepRenderLightbox(1)}
                    className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white/85 shadow-lg ring-1 ring-white/20 transition hover:bg-black/80 hover:text-white"
                    aria-label="Next render"
                    title="Next render (Right or D)"
                  >
                    <ArrowLeft size={20} className="rotate-180" />
                  </button>
                </>
              )}
              <div className="absolute bottom-0 left-0 right-0 rounded-b-xl bg-gradient-to-t from-black/80 to-transparent px-5 py-4">
                {renderLightbox.prompt && (
                  <p className="text-sm text-white/90 line-clamp-2">{renderLightbox.prompt}</p>
                )}
                <p className="mt-1 text-xs text-white/50">
                  {new Date(renderLightbox.created_at).toLocaleDateString()}
                  {renderLightbox.style && ` · ${renderLightbox.style}`}
                </p>
                <RenderSourceNote render={renderLightbox} />
              </div>
              <div className="absolute top-3 right-3 flex gap-2">
                <AnimateRenderButton projectId={project.id} render={renderLightbox} onSaved={rememberSavedVideo} />
                <button
                  type="button"
                  onClick={() => handleEditRender(renderLightbox)}
                  className="flex items-center gap-2 rounded-full bg-amber-400 px-3 py-2 text-xs font-bold text-black shadow-lg shadow-black/30 ring-1 ring-white/20 transition hover:bg-amber-300"
                  title="Edit masked area"
                  aria-label="Edit render"
                >
                  <Wand2 size={16} />
                  Edit Render
                </button>
                <a
                  href={resolveApiFileUrl(renderLightbox.image_url)}
                  download={`render-${renderLightbox.id}.png`}
                  className="rounded-full bg-black/60 p-2 text-white/80 transition hover:bg-black/80 hover:text-white"
                  title="Download"
                >
                  <FileDown size={18} />
                </a>
                <button
                  onClick={() => setRenderLightbox(null)}
                  className="rounded-full bg-black/60 p-2 text-white/80 transition hover:bg-black/80 hover:text-white"
                  aria-label="Close render"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          </div>
        )}

        {videoLightbox?.video_url && (
          <div
            className="fixed inset-0 z-[250] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            onClick={() => setVideoLightbox(null)}
          >
            <div className="relative w-full max-w-6xl overflow-hidden rounded-xl bg-black shadow-2xl ring-1 ring-white/15" onClick={(event) => event.stopPropagation()}>
              <video
                src={resolveApiFileUrl(videoLightbox.video_url)}
                controls
                autoPlay
                playsInline
                className="aspect-video w-full bg-black object-contain"
              />
              <div className="flex items-center gap-3 bg-[#151515] px-4 py-3 text-white">
                <Video size={18} className="text-[#c9ff3d]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold capitalize">{videoRenderLabel(videoLightbox)}</p>
                  <p className="text-xs text-white/50">{videoLightbox.duration_seconds} sec · {videoProviderOrigin(videoLightbox)} · saved to project</p>
                </div>
                <a
                  href={videoDownloadUrl(videoLightbox)}
                  download
                  className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-black uppercase text-[#151515] hover:bg-[#f7f2e8]"
                >
                  <FileDown size={16} /> Download MP4
                </a>
                <button onClick={() => setVideoLightbox(null)} className="rounded-full bg-white/10 p-2 hover:bg-white/20" aria-label="Close video">
                  <X size={18} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Double-click a variant to open large preview */}
        <ImageLightbox />
        {id && renderEditTarget && (
          <RenderEditModal
            projectId={id}
            render={renderEditTarget}
            imageUrl={resolveApiFileUrl(renderEditTarget.image_url)}
            onSaved={rememberSavedRender}
            onClose={() => setRenderEditTarget(null)}
          />
        )}

        {aiGenerateBuildingId && (
          <AIGenerateModal
            buildingId={aiGenerateBuildingId}
            buildingName={project.buildings?.find((building) => building.id === aiGenerateBuildingId)?.name}
            initialPrompt={aiGenerateInitialPrompt}
            initialTab={aiGenerateInitialTab}
            onClose={() => setAiGenerateBuildingId(null)}
            onComplete={() => {
              queryClient.invalidateQueries({ queryKey: ['project', id] });
              setAiGenerateBuildingId(null);
            }}
          />
        )}

        {/* LEGO assembly composer — modular building preview + saved recipes */}
        {legoZone && (
          <LegoAssemblyPreview
            zone={legoZone}
            buildingId={legoZone.building_id ?? legoZone.building_ids?.[0] ?? null}
            onClose={() => setLegoZone(null)}
          />
        )}
        </div>
        {showGlobeRender && (
          <aside aria-label="Image render options" className="z-30 h-[48%] shrink-0 md:h-full md:w-[25rem]">
            <GlobeAIRenderPanel
              canvas={globeRefs?.isImageViewportReady ? globeRefs.canvas : null}
              camera={globeRefs?.camera ?? null}
              siteZones={globeRenderZones}
              communitySourceZones={visibleZones}
              detailsRevision={renderDetailsRevision}
              buildings={visibleBuildings}
              terrainHeight={globeRefs?.terrainHeight ?? 1045}
              projectId={project.id}
              selectedZoneId={selectedZoneId}
              modeledBuildingIds={modeledBuildingIds}
              setBuildingModelsVisible={globeRefs?.setBuildingModelsVisible}
              captureDirect3D={globeRefs?.isImageViewportReady ? globeRefs.captureDirect3D : undefined}
              {...(import.meta.env.VITE_SHADOW_STUDY === '1' ? { shadowCaptureTime: shadowSettings?.time } : {})}
              onBeforeRender={prepareForAIRenderCapture}
              onLightboxOpenChange={setAiPanelLightboxOpen}
              onRenderSaved={rememberSavedRender}
              onClose={() => setShowGlobeRender(false)}
            />
          </aside>
        )}
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex items-center gap-3 sm:gap-4">
          <Link to="/projects" className="rounded-lg p-2 hover:bg-primary-950/[0.04]">
            <ArrowLeft size={20} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold text-primary-950 sm:text-2xl">{project.name}</h1>
            {project.description && (
              <p className="mt-1 line-clamp-2 text-sm text-primary-950/50">{project.description}</p>
            )}
            {project.location?.address && (
              <p className="mt-1 flex items-center text-xs text-primary-950/50">
                <MapPin size={11} className="mr-1 flex-shrink-0" />
                {project.location.address}
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-2 self-start sm:self-auto">
          <button type="button" data-tour="back-to-3d" className="btn-secondary shrink-0" onClick={returnToGlobe}>Back to 3D</button>
          <ProjectPdfDownloadButton projectId={project.id} />
          <button
            onClick={() => setShowShare(true)}
            className="btn-secondary shrink-0"
          >
            <Share2 size={16} className="mr-2" />
            Share
          </button>
        </div>
      </div>

      {/* Master Plan — 2-Step Workflow: Draw & Style → AI Render */}
      <section className="relative left-1/2 mt-6 w-screen max-w-none -translate-x-1/2 overflow-hidden border-y border-primary-950/[0.08] shadow-card sm:rounded-xl sm:border">
        <div className="flex items-center justify-between border-b bg-white p-3">
          <span role="status">{automatic3D.status === 'updating' ? 'Updating your 3D scene…' : automatic3D.status === 'error' ? automatic3D.message : 'Your 3D scene updates automatically.'}</span>
          {automatic3D.status === 'error' && <button type="button" onClick={automatic3D.retry} className="btn-secondary">Retry 3D update</button>}
        </div>

        <div className="relative h-[56vh] min-h-[430px] sm:h-[62vh] lg:h-[68vh]">
          <Suspense fallback={<MapLoadingFallback mode="2D" />}>
            <SitePlannerMap
              latitude={project.location?.latitude}
              longitude={project.location?.longitude}
              siteZones={siteZones}
              onZoneCreated={handleZoneCreated}
              onZoneUpdated={handleZoneUpdated}
              onZoneSelected={handleZoneSelected}
              onZoneDeleted={(zoneId) => deleteZone.mutate(zoneId)}
              onSaveLabel={(zoneId, mapLabelEdit) => updateZone.mutateAsync({ zoneId, data: {}, mapLabelEdit })}
              interactionPaused={renderViewerActive}
            />
          </Suspense>

          {/* Street View Panel */}
          <StreetViewPanel siteZones={siteZones} projectId={project?.id} onRenderSaved={rememberSavedRender} />

          {showHistory && id && (
            <HistoryPanel
              projectId={id}
              siteZones={siteZones}
              onClose={() => setShowHistory(false)}
            />
          )}

          {/* Step 1: Zone properties panel */}
          {workflowStep === 1 && selectedZone && !showHistory && (
            <ZonePropertiesPanel
              key={selectedZone.id}
              zone={selectedZone}
              savedVersionReload={savedVersionReload}
              onUpdate={(zoneId, data) => {
                const previousZone = siteZones.find((z) => z.id === zoneId);
                updateZone.mutate({
                  zoneId,
                  data,
                  previousData: previousZone
                    ? { name: previousZone.name, color: previousZone.color, properties: previousZone.properties }
                    : undefined,
                });
                // Re-buffer road polygon when width changes
                if (siteZones) {
                  rebufferRoadOnUpdate(zoneId, data, siteZones, handleZoneUpdated);
                }
              }}
              onDelete={(zoneId) => deleteZone.mutate(zoneId)}
              onClose={closeObjectProperties}
              onAIGenerate={(buildingId, prompt, tab) => {
                setAiGenerateInitialPrompt(prompt);
                setAiGenerateInitialTab(tab);
                setAiGenerateBuildingId(buildingId);
              }}
              onOpenBlockEditor={(draftZone) => setLegoZone(draftZone)}
              buildings={project.buildings}
              allZones={siteZones}
            />
          )}

          {/* Step 2: AI Render panel (right side of map) */}
          {workflowStep === 2 && mapInstance && (
            <AIRenderPanel
              mapRef={{ current: mapInstance as any }}
              siteZones={siteZones}
              onRenderComplete={handleAIRenderCompleteWithModal}
              onPreviewsReady={handlePreviewsReady}
              onClearOverlay={handleClearAIOverlay}
              projectId={project?.id}
              onBeforeRender={prepareForAIRenderCapture}
              onLightboxOpenChange={setAiPanelLightboxOpen}
              onStyleChange={setActiveAIStyle}
              onRenderSaved={rememberSavedRender}
              onVideoSaved={rememberSavedVideo}
            />
          )}

          <ProjectRendersTray
            renders={savedRenders}
            videos={savedVideos}
            open={showProjectRenders}
            onToggle={() => setShowProjectRenders((open) => !open)}
            onClose={() => setShowProjectRenders(false)}
            onSelect={setRenderLightbox}
            onSelectVideo={setVideoLightbox}
          />

          {/* AI render result indicator */}
          {aiRenderResult && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-gray-900/90 backdrop-blur-sm rounded-lg px-4 py-2 flex items-center gap-2 shadow-lg border border-green-700/50">
              <CheckCircle size={14} className="text-green-400" />
              <span className="text-sm text-green-300">AI render applied</span>
              <button
                onClick={handleClearAIOverlay}
                className="ml-2 text-xs text-gray-400 hover:text-white underline"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Onboarding tour */}
        {workflowStep === 1 && <OnboardingTour forceShow={showTour} onComplete={() => setShowTour(false)} />}

        {/* Bottom toolbar — context-sensitive per step */}
        <div className="flex min-h-0 items-center justify-between gap-3 px-4 py-2 bg-gray-900 border-t border-gray-800">
          <div className="flex-1 min-w-0">
            <SitePlannerToolbar
              onShowGuide={() => setShowTour(true)}
              onToggleHistory={handleToggleHistory}
              historyOpen={showHistory}
              onMasterPlan={handleMasterPlan}
              masterPlanActive={masterPlanActive}
              onSiteBoundary={handleSiteBoundary}
            />
          </div>

          {/* Plan editing actions: compile the scene before image rendering. */}
          {workflowStep === 1 && (
            <div className="flex items-center gap-2">

              <button
                data-tour="ai-render-btn"
                onClick={() => setWorkflowStep(2)}
                disabled={!cityPromptWorkflow.canRender}
                className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                title={cityPromptWorkflow.renderReason}
              >
                <Sparkles size={16} />
                AI Render
              </button>
            </div>
          )}

          {/* Step 2: Back to drawing */}
          {workflowStep === 2 && (
            <button
              onClick={() => setWorkflowStep(1)}
              className="rounded-lg bg-gray-700 px-4 py-2 text-sm font-medium text-gray-300 hover:bg-gray-600"
            >
              ← Back to Drawing
            </button>
          )}
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-8">
          {/* Saved Renders Gallery */}
          <section className="card">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-primary-950">
                <Sparkles size={20} />
                Saved Renders
              </h2>
              <span className="text-sm text-primary-950/50">
                {savedRenders.length} {savedRenders.length === 1 ? 'render' : 'renders'}
              </span>
            </div>
            {savedRenders.length > 0 ? (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {savedRenders.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setRenderLightbox(r)}
                    className="group relative overflow-hidden rounded-lg border border-primary-950/[0.08] hover:border-primary-400 transition"
                  >
                    <img
                      src={resolveApiFileUrl(r.image_url)}
                      alt={r.prompt || 'Saved render'}
                      className="aspect-video w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition" />
                    <div className="absolute bottom-0 left-0 right-0 px-2 py-1.5 opacity-0 group-hover:opacity-100 transition">
                      {r.style && (
                        <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                          {r.style}
                        </span>
                      )}
                      <p className="mt-0.5 text-[10px] text-white/70 truncate">
                        {new Date(r.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-primary-950/50">
                No saved renders yet. Aerial and street-view renders save here automatically as they complete.
              </p>
            )}
          </section>

          {showAddBuilding && (
            <AddBuildingModal
              projectId={project.id}
              projectLocation={project.location}
              onClose={() => setShowAddBuilding(false)}
            />
          )}
          {showShare && (
            <ShareModal projectId={project.id} projectName={project.name} onClose={() => setShowShare(false)} />
          )}
          {aiGenerateBuildingId && (
            <AIGenerateModal
              buildingId={aiGenerateBuildingId}
              buildingName={project.buildings?.find((b) => b.id === aiGenerateBuildingId)?.name}
              initialPrompt={aiGenerateInitialPrompt}
              initialTab={aiGenerateInitialTab}
              onClose={() => setAiGenerateBuildingId(null)}
              onComplete={() => {
                queryClient.invalidateQueries({ queryKey: ['project', id] });
                setAiGenerateBuildingId(null);
              }}
            />
          )}
          {/* LEGO assembly composer — modular building preview + saved recipes */}
          {legoZone && (
            <LegoAssemblyPreview
              zone={legoZone}
              buildingId={legoZone.building_id ?? legoZone.building_ids?.[0] ?? null}
              onClose={() => setLegoZone(null)}
            />
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <div className="card">
            <h3 className="font-semibold text-primary-950">Project Details</h3>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-primary-950/50">Status</dt>
                <dd className="mt-0.5 font-medium capitalize text-primary-950">{project.status}</dd>
              </div>
              <div>
                <dt className="text-primary-950/50">Created</dt>
                <dd className="mt-0.5 text-primary-950">
                  {new Date(project.created_at).toLocaleDateString()}
                </dd>
              </div>
              <div>
                <dt className="text-primary-950/50">Last Updated</dt>
                <dd className="mt-0.5 text-primary-950">
                  {new Date(project.updated_at).toLocaleDateString()}
                </dd>
              </div>
              <div>
                <dt className="text-primary-950/50">Buildings</dt>
                <dd className="mt-0.5 text-primary-950">{project.buildings?.length || 0}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
      <ImageLightbox />

      {/* Saved render lightbox */}
      {renderLightbox && (
        <div
          className="fixed inset-0 z-[250] flex items-center justify-center bg-black/80 backdrop-blur-sm"
          onClick={() => setRenderLightbox(null)}
        >
          <div className="relative max-h-[90vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
            <img
              src={resolveApiFileUrl(renderLightbox.image_url)}
              alt={renderLightbox.prompt || 'Saved render'}
              className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
            {savedRenders.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => stepRenderLightbox(-1)}
                  className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white/85 shadow-lg ring-1 ring-white/20 transition hover:bg-black/80 hover:text-white"
                  aria-label="Previous render"
                  title="Previous render (Left or A)"
                >
                  <ArrowLeft size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => stepRenderLightbox(1)}
                  className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white/85 shadow-lg ring-1 ring-white/20 transition hover:bg-black/80 hover:text-white"
                  aria-label="Next render"
                  title="Next render (Right or D)"
                >
                  <ArrowLeft size={20} className="rotate-180" />
                </button>
              </>
            )}
            <div className="absolute bottom-0 left-0 right-0 rounded-b-xl bg-gradient-to-t from-black/80 to-transparent px-5 py-4">
              {renderLightbox.prompt && (
                <p className="text-sm text-white/90 line-clamp-2">{renderLightbox.prompt}</p>
              )}
              <p className="mt-1 text-xs text-white/50">
                {new Date(renderLightbox.created_at).toLocaleDateString()}
                {renderLightbox.style && ` · ${renderLightbox.style}`}
              </p>
              <RenderSourceNote render={renderLightbox} />
            </div>
            <div className="absolute top-3 right-3 flex gap-2">
              <AnimateRenderButton projectId={project.id} render={renderLightbox} onSaved={rememberSavedVideo} />
              <button
                type="button"
                onClick={() => handleEditRender(renderLightbox)}
                className="flex items-center gap-2 rounded-full bg-amber-400 px-3 py-2 text-xs font-bold text-black shadow-lg shadow-black/30 ring-1 ring-white/20 transition hover:bg-amber-300"
                title="Edit masked area"
                aria-label="Edit render"
              >
                <Wand2 size={16} />
                Edit Render
              </button>
              <a
                href={resolveApiFileUrl(renderLightbox.image_url)}
                download={`render-${renderLightbox.id}.png`}
                className="rounded-full bg-black/60 p-2 text-white/80 hover:bg-black/80 hover:text-white transition"
                title="Download"
              >
                <FileDown size={18} />
              </a>
              <button
                onClick={() => {
                  if (!id) return;
                  rendersApi.delete(id, renderLightbox.id).then(() => {
                    setSavedRenders((prev) => prev.filter((r) => r.id !== renderLightbox.id));
                    setRenderLightbox(null);
                    toast.success('Render deleted');
                  }).catch(() => toast.error('Failed to delete'));
                }}
                className="rounded-full bg-black/60 p-2 text-white/80 hover:bg-red-600 hover:text-white transition"
                title="Delete render"
              >
                <Trash2 size={18} />
              </button>
              <button
                onClick={() => setRenderLightbox(null)}
                className="rounded-full bg-black/60 p-2 text-white/80 hover:bg-black/80 hover:text-white transition"
              >
                <svg className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen AI render result modal */}
      {showRenderModal && renderPreviews.length > 0 && (
        <RenderResultModal
          previews={renderPreviews}
          selectedIndex={renderModalSelectedIdx}
          onSelectPreview={handleModalSelectPreview}
          onClose={handleCloseRenderModal}
          isGeneratingFull={isGeneratingFull}
          fullResult={fullRenderResult}
          progressMessage={renderProgressMessage}
          projectId={project?.id}
          style={activeAIStyle}
          onSaved={() => {
            refreshSavedRenders();
          }}
        />
      )}
      {id && renderEditTarget && (
        <RenderEditModal
          projectId={id}
          render={renderEditTarget}
          imageUrl={resolveApiFileUrl(renderEditTarget.image_url)}
          onSaved={rememberSavedRender}
          onClose={() => setRenderEditTarget(null)}
        />
      )}
    </div>
  );
}

interface ProjectRendersTrayProps {
  views?: Saved360[];
  job?: Job360;
  onSelect360?: (view:Saved360)=>void;
  renders: SavedRender[];
  videos: VideoAttempt[];
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (render: SavedRender) => void;
  onSelectVideo: (video: VideoAttempt) => void;
}

function RenderSourceNote({ render }: { render: SavedRender }) {
  const notice = savedRenderNotice(render);
  if (!notice && !render.provenance_url) return null;
  return <p className="mt-2 text-xs text-white/90">
    {notice}
    {render.provenance_url && <a href={resolveApiFileUrl(render.provenance_url)} target="_blank" rel="noreferrer"
      className="ml-2 inline-flex min-h-8 items-center underline">View source record</a>}
  </p>;
}

function videoDownloadUrl(video: VideoAttempt): string {
  const source = resolveApiFileUrl(video.video_url ?? '');
  const separator = source.includes('?') ? '&' : '?';
  const provider = video.provider === 'kling' ? 'kling-animation' : video.provider === 'seedance_mini'
    ? 'seedance-mini'
    : video.provider === 'internal_enhance'
      ? 'internal-enhance'
      : 'omni';
  const name = `city-prompt-${provider}-${video.style}-${video.camera_motion}-${video.id.slice(0, 8)}.mp4`;
  return `${source}${separator}download=true&filename=${encodeURIComponent(name)}`;
}

function videoProviderOrigin(video: VideoAttempt): string {
  if (video.provider === 'comfyui') return 'Local ComfyUI · animated still';
  if (video.provider === 'kling') return 'fal Kling · animated still';
  if (video.provider === 'seedance_mini') return 'Seedance Mini';
  if (video.provider === 'internal_enhance') return 'City Prompt local pipeline';
  return 'Gemini Omni';
}

function videoRenderLabel(video: VideoAttempt): string {
  if (video.mode === 'saved_render_animation') return `${video.provider === 'comfyui' ? 'Wan · local' : 'Kling'} · animated still · slow push-in`;
  const motion = video.camera_motion.split('_').join(' ');
  const provider = video.provider === 'seedance_mini'
    ? 'Seedance Mini'
    : video.provider === 'internal_enhance'
      ? 'Internal Enhance'
      : 'Omni';
  const reference = video.provider === 'seedance_mini'
    ? video.seedance_reference_mode === 'preview_plus_keyframes' ? 'preview + 3 views' : 'preview only'
    : video.provider === 'internal_enhance'
      ? 'source-locked cleanup'
    : 'source fidelity';
  if (video.style === 'source_fidelity') return `${provider} · ${reference} · ${motion}`;
  return `${provider} · ${video.style.split(/[_-]/).join(' ')} · ${motion}`;
}

function ProjectRendersTray({ views = [], job, onSelect360, renders, videos, open, onToggle, onClose, onSelect, onSelectVideo }: ProjectRendersTrayProps) {
  const items = [
    ...views.map((view) => ({kind: '360' as const, created_at:view.created_at, view})),
    ...renders.map((render) => ({ kind: 'image' as const, created_at: render.created_at, render })),
    ...videos.map((video) => ({ kind: 'video' as const, created_at: video.created_at, video })),
  ].sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime());

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggle}
        className="absolute bottom-3 left-3 z-30 flex items-center gap-2 rounded-lg bg-gray-900/90 px-3 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur-sm transition hover:bg-gray-800/95"
        title="Open project renders"
      >
        <Camera size={16} className="text-amber-300" />
        Project Renders
        <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs text-white/80">{items.length}</span>
      </button>
    );
  }

  return (
    <div className="absolute bottom-3 left-3 z-40 flex max-h-[min(28rem,calc(100%-1.5rem))] w-[22rem] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl bg-white/95 shadow-2xl ring-1 ring-black/10 backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-primary-950/[0.08] px-4 py-3">
        <div>
          <h3 className="text-sm font-bold text-primary-950">Project Renders</h3>
          <p className="text-xs text-primary-950/50">{items.length} saved in this project</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1.5 rounded-lg border border-primary-950/[0.12] px-2.5 py-1.5 text-xs font-semibold text-primary-950/65 transition hover:bg-primary-950/[0.06] hover:text-primary-950"
          aria-label="Close project renders"
        >
          <X size={14} />
          Hide
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {job && <div className="mb-2 rounded-lg bg-slate-900 p-3 text-xs text-white" role="status">360° · {job.message} {job.progress == null ? '' : job.progress+'%'}</div>}
        {items.length === 0 && !job ? (
          <div className="flex min-h-36 flex-col items-center justify-center rounded-lg border border-dashed border-primary-950/[0.12] px-4 py-6 text-center">
            <Sparkles size={22} className="text-primary-950/25" />
            <p className="mt-2 text-sm font-medium text-primary-950/70">No renders yet</p>
            <p className="mt-1 text-xs text-primary-950/45">Images, videos and 360° views save here automatically.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {items.map((item) => item.kind === '360' ? (
              <button key={item.view.id} className="relative overflow-hidden rounded-xl bg-slate-950 text-left text-white"
                aria-label={'Open saved 360° view from '+new Date(item.created_at).toLocaleString()}
                onClick={()=>onSelect360?.(item.view)}>
                <img className="aspect-square w-full object-cover" src={resolveApiFileUrl(item.view.image_url)} alt=""/>
                <span className="absolute left-2 top-2 rounded-full bg-lime-300 px-2 py-1 text-xs font-bold text-slate-950">360°</span>
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2 pt-7 text-xs capitalize">
                  View {pinNumber(views,item.view)} · {item.view.version !== 1 ? 'Documentary · AI' : item.view.style}
                  <span className="block text-[10px]">{new Date(item.created_at).toLocaleString()}</span>
                </span>
              </button>
            ) : item.kind === 'image' ? (
              <SavedRenderCard key={`image-${item.render.id}`} render={item.render} onSelect={onSelect} />
            ) : (
              <button key={`video-${item.video.id}`} type="button" onClick={() => onSelectVideo(item.video)} className="group relative overflow-hidden rounded-lg border border-primary-950/[0.08] bg-black text-left transition hover:border-[#28c7e8]">
                {item.video.guide_image_url ? (
                  <img src={resolveApiFileUrl(item.video.guide_image_url)} alt="Video flight path" className="aspect-square w-full object-cover opacity-80" />
                ) : (
                  <div className="aspect-square w-full bg-[#0d1718]" />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/15 transition group-hover:bg-black/30">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#151515] shadow-lg"><Video size={19} fill="currentColor" /></span>
                </div>
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2">
                  <p className="truncate text-[10px] font-semibold capitalize text-white">{videoRenderLabel(item.video)} · video</p>
                  <p className="text-[10px] text-white/65">{new Date(item.video.created_at).toLocaleDateString()}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
