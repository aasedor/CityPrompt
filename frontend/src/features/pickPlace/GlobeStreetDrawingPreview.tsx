import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Matrix4 } from 'three';
import type { SiteZone, SiteZoneProperties } from '@/types';
import { ZONE_TYPE_CONFIG } from '@/types';
import { GlobeStreetDraft } from '@/components/viewer/globe/GlobeStreetDetailLayer';
import { getRepresentativeTerrainHeight } from '@/components/viewer/globe/globeTerrainUtils';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import { streetDrawingGeometry, streetPreviewPoints } from './streetDrawingGeometry';
import type { PublicRoadContext } from './publicRoadSuggestions';
import { StreetJunctionPreview } from './StreetJunctionPreview';
import { PublicRoadSuggestionMarker } from './PublicRoadSuggestionMarker';
import { resolvePreparedSiteTerrainForZone } from '@/components/viewer/globe/sitePreparationSurface';
import { getActiveSiteBoundary } from '@/utils/siteBoundary';
import { nativeStreetRouteProblem } from '@/components/viewer/globe/nativeStreetPilot';
import { useSetStreetPreviewGround } from './StreetPreviewGround';
import { isNativeBridgeRoute } from '@/components/viewer/globe/nativeBridgeSources';
import { placementProblem } from './geometry';
import { specialistConnectionProblem } from './specialistConnections';
import { bridgeGroundApproachesForZone } from '@/components/viewer/globe/bridgeGroundApproaches';
import { isSurfacePath } from './surfacePath';

type Surface = { lngLat: [number, number]; height: number };
/** Cursor updates stay inside this small subtree instead of rerendering the globe. */
export function GlobeStreetDrawingPreview({ points, pointHeights, properties, zones, terrainHeight, raycastSurface, publicRoads, skipSnapping = false, onStatusChange, onApproachLabelChange }: {
  points: number[][]; pointHeights: number[]; properties: SiteZoneProperties | null;
  zones: SiteZone[]; terrainHeight: number; raycastSurface: (x: number, y: number) => Surface | null;
  publicRoads?: PublicRoadContext; skipSnapping?: boolean;
  onStatusChange?: (problem: string | null) => void;
  onApproachLabelChange?: (label: string) => void;
}) {
  const { gl, camera, invalidate } = useThree();
  const setGroundCutout = useSetStreetPreviewGround();
  const pointer = useRef<[number, number] | null>(null);
  const dirty = useRef(false), last = useRef(0), matrix = useRef(new Matrix4());
  const [surface, setSurface] = useState<Surface | null>(null);
  // Texture/material resources depend on the selected street, never on pointer position.
  const profile = useMemo(() => resolvePilotStreetSectionProfile({ properties: properties ?? {} }), [properties]);
  useEffect(() => { setSurface(null); dirty.current = true; }, [points]);
  useEffect(() => {
    const move = (event: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      pointer.current = rect.width < 640 ? [0, 0]
        : [(event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1];
      dirty.current = true; invalidate();
    };
    const leave = () => {
      pointer.current = null;
      // Touch release has no hover pointer. The mobile crosshair still owns
      // the draft, including while tapping its Set end / Finish buttons.
      dirty.current = gl.domElement.getBoundingClientRect().width < 640;
      if (!dirty.current) setSurface(null);
    };
    gl.domElement.addEventListener('pointermove', move);
    gl.domElement.addEventListener('pointerleave', leave);
    return () => {
      gl.domElement.removeEventListener('pointermove', move);
      gl.domElement.removeEventListener('pointerleave', leave);
    };
  }, [gl, invalidate]);
  useFrame(({ clock }) => {
    const target: [number, number] | null = gl.domElement.getBoundingClientRect().width < 640 ? [0, 0] : pointer.current;
    if (!points.length || !target || clock.elapsedTime - last.current < .12
      || (!dirty.current && matrix.current.equals(camera.matrixWorld))) return;
    last.current = clock.elapsedTime; dirty.current = false; matrix.current.copy(camera.matrixWorld);
    setSurface(raycastSurface(...target));
  });
  const height = getRepresentativeTerrainHeight(pointHeights, terrainHeight);
  const isBridge = isNativeBridgeRoute(properties?.road_selected_variant_id);
  const boundary = getActiveSiteBoundary(zones);
  const zone = useMemo(() => {
    const route = streetPreviewPoints(points, surface?.lngLat ?? null, isBridge ? 2 : Infinity);
    if (route.length < 2) return null;
    const geometry = streetDrawingGeometry(route, { ...ZONE_TYPE_CONFIG.road.defaultProperties,
      ...properties, terrain_elevation_m: height }, zones, { publicRoads, skipSnapping });
    return { id: 'street-drawing-preview', project_id: zones[0]?.project_id ?? '', zone_type: 'road',
      color: '#c9ff3d', sort_order: 0, created_at: '', updated_at: '', ...geometry } satisfies SiteZone;
  }, [points, surface, properties, zones, height, publicRoads, skipSnapping, isBridge]);
  const problem = zone
    ? nativeStreetRouteProblem(zone, boundary)
      ?? (isBridge || (isSurfacePath(zone) && zones.some(item => item.properties?.bridge_ground_approaches === true))
        ? specialistConnectionProblem(zone, zones) : null)
      ?? (isBridge ? placementProblem(zone.coordinates, zones, boundary, undefined,
        { allowStreetIntersections: true, properties: zone.properties }) : null)
    : null;
  const approachLabel = useMemo(() => {
    const ends = zone ? bridgeGroundApproachesForZone(zone)?.ends : undefined;
    return ends ? `Added approaches · ${ends[0].lengthM.toFixed(1)} m start · ${ends[1].lengthM.toFixed(1)} m end` : '';
  }, [zone]);
  useEffect(() => {
    // Match the saved canal's prepared-site opening. Its water is below grade;
    // a second site slab otherwise hides it until the student saves the route.
    setGroundCutout(zone && !problem && zone.properties?.road_selected_variant_id === 'amsterdam_gracht_v1'
      ? zone.coordinates : null);
    return () => setGroundCutout(null);
  }, [zone, problem, setGroundCutout]);
  useEffect(() => { onStatusChange?.(problem); }, [problem, onStatusChange]);
  useEffect(() => () => onStatusChange?.(null), [onStatusChange]);
  useEffect(() => { onApproachLabelChange?.(approachLabel); }, [approachLabel, onApproachLabelChange]);
  useEffect(() => () => onApproachLabelChange?.(''), [onApproachLabelChange]);
  return zone ? <group name="street-drawing-preview" userData={{ editorPreview: true }}>
    {!problem && <GlobeStreetDraft zone={zone} zones={zones} terrainHeight={height} profile={profile} />}
    {!skipSnapping && !problem && !zone.suggestion && <StreetJunctionPreview zone={zone} zones={zones} height={height}/>}
    {zone.suggestion && <PublicRoadSuggestionMarker suggestion={zone.suggestion}
      height={resolvePreparedSiteTerrainForZone(boundary ?? zone, zones, height) ?? height} />}
  </group> : null;
}
