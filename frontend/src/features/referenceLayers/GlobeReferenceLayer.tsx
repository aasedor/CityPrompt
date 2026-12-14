import { useMemo } from 'react';
import { permitStatusColor, STATUS_COLOURED_DATASETS } from '@/features/publicData/permitStatus';
import { PUBLIC_DATASETS } from '@/features/publicData/publicDatasets';
import { COMMUNITY_LAYER_ID, communityMapAreas } from '@/features/publicData/communityProfile';
import { STREET_TYPES_LAYER_ID, streetTypeColor } from './streetTypes';
import { DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA } from '@/components/viewer/globe/direct3dCapture';
import type { ReferenceLayer } from './api';
import { referenceGeometryPaths, referencePolygonAreas } from './referenceGeometry';
import { SELECTION_ORDER } from './siteFeatureSelection';
import { closedRing, studyMetadata, studyZones, studyZoneName } from './zoningStudy';
import { zoningAnchor, type ZoningOverlay } from './zoningLabels';
import { GlobeZoningLabels } from './GlobeZoningLabels';
import { GlobeAreaSelection, GlobeZoningSurface } from './GlobeZoningSurface';
import type { ReferenceSelection } from './referenceInspection';
import type { ZoneInspection } from '../zoningCatalogue/types';

import { GlobeTransportVectors } from '../policyPlans/GlobeTransportVectors';
import type { TransportSnapshot } from '../policyPlans/transportVectors';

/** Imported vector outlines follow geographic ground; authored zoning studies retain their map presentation. */
export function GlobeReferenceLayer({ layers, terrainHeight, selection, selectedZone, overhead = false }: {
  layers: ReferenceLayer[]; terrainHeight: number; selection?: ReferenceSelection | null; selectedZone?: ZoneInspection | null;
  overhead?: boolean;
}) {
  return <group name="reference-overlays" userData={DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA}>
    {layers.map((layer) => studyMetadata(layer)
      ? <StudyOverlay key={layer.id} layer={layer} terrainHeight={terrainHeight} overhead={overhead} selectedId={selectedZone?.layerId === layer.id ? selectedZone.id : undefined} />
      : layer.id === COMMUNITY_LAYER_ID ? <CommunityAreaFill key={layer.id} layer={layer} terrainHeight={terrainHeight} overhead={overhead} selected={selection?.layerId === layer.id ? selection.featureIndex : undefined} />
      : <ReferenceOutline key={layer.id} layer={layer} terrainHeight={terrainHeight} overhead={overhead} selected={selection?.layerId === layer.id ? selection.featureIndex : undefined} />)}
  </group>;
}

function CommunityAreaFill({ layer, terrainHeight, selected, overhead }: { layer: ReferenceLayer; terrainHeight: number; selected?: number; overhead: boolean }) {
  const data = useMemo(() => communityMapAreas(layer), [layer]);
  if (layer.opacity <= 0) return null;
  return <group name={COMMUNITY_LAYER_ID}>
    <GlobeZoningSurface data={data} terrainHeight={terrainHeight} lines fill fillOpacity={layer.opacity * 0.43} depthTest={!overhead} renderOrder={960} />
    {selected !== undefined && <GlobeAreaSelection data={data} terrainHeight={terrainHeight} id={String(selected)} depthTest={!overhead} />}
  </group>;
}

function StudyOverlay({ layer, terrainHeight, selectedId, overhead }: { layer: ReferenceLayer; terrainHeight: number; selectedId?: string; overhead: boolean }) {
  const data = useMemo<ZoningOverlay>(() => ({ bounds: layer.bounds, loadedAt: layer.created_at,
    districts: studyZones(layer).flatMap(zone => {
      const anchor = zoningAnchor(zone.rings);
      return anchor ? [{ id: zone.id, label: studyZoneName(zone), anchor, polygon: zone.rings, color: zone.color }] : [];
    }),
  }), [layer]);
  const boundary = useMemo<ZoningOverlay>(() => {
    const points = studyMetadata(layer)?.boundaryCoordinates ?? [];
    return { bounds: layer.bounds, loadedAt: layer.created_at, districts: points.length < 3 ? [] : [
      { id: 'study-site-boundary', label: '', anchor: points[0], polygon: [closedRing(points)] },
    ] };
  }, [layer]);
  return <group name={`study-layer:${layer.id}`}>
    <GlobeZoningLabels data={data} terrainHeight={terrainHeight} enabled labels lines fill fillOpacity={layer.opacity} selectedId={selectedId} overhead={overhead} />
    <GlobeZoningLabels data={boundary} terrainHeight={terrainHeight} enabled labels={false} lines fill={false} fillOpacity={0} />
  </group>;
}

function ReferenceOutline({ layer, terrainHeight, selected, overhead }: { layer: ReferenceLayer; terrainHeight: number; selected?: number; overhead: boolean }) {
  const selectedArea = useMemo(() => {
    const feature = selected === undefined ? undefined : layer.feature_collection.features[selected];
    if (!feature) return null;
    const districts = referencePolygonAreas(feature.geometry, String(selected));
    return districts.length ? { districts, bounds: layer.bounds, loadedAt: layer.created_at } : null;
  }, [layer.feature_collection, layer.bounds, layer.created_at, selected]);
  // S6: status-coloured permit points draw one group per colour.
  const colourGroups = useMemo(() => {
    const streetTypes = layer.id === STREET_TYPES_LAYER_ID;
    if (!streetTypes && (!layer.id.startsWith('public-data:') || !STATUS_COLOURED_DATASETS.has(layer.id.replace('public-data:', '')))) return null;
    const groups = new Map<string, number[]>();
    for (const [index, feature] of layer.feature_collection.features.entries()) {
      const colour = streetTypes ? streetTypeColor(feature) : permitStatusColor(feature) ?? layer.color;
      let group = groups.get(colour);
      if (!group) groups.set(colour, group = []);
      group.push(index);
    }
    return [...groups.entries()];
  }, [layer.id, layer.feature_collection, layer.color]);
  const isPublicAreaOrLine = PUBLIC_DATASETS.some(dataset => layer.id === `public-data:${dataset.id}` && dataset.geometry !== 'point');
  const referenceHeight = isPublicAreaOrLine ? terrainHeight : undefined;
  return <>{colourGroups ? colourGroups.map(([colour, featureIndices]) =>
    <PlainReferenceOutline key={colour} layer={layer} color={colour} featureIndices={featureIndices} referenceHeight={referenceHeight}
      fallbackHeight={terrainHeight} overhead={overhead} selected={selected !== undefined && featureIndices.includes(selected) ? selected : undefined} />
  ) : <PlainReferenceOutline layer={layer} referenceHeight={referenceHeight} fallbackHeight={terrainHeight} selected={selected} overhead={overhead} />}
    {selectedArea && layer.opacity > 0 && <GlobeZoningSurface data={selectedArea} terrainHeight={terrainHeight}
      lines={false} fill fillOpacity={0.24} depthTest={!overhead} renderOrder={SELECTION_ORDER - 1} selection />}
  </>;
}

function PlainReferenceOutline({ layer, referenceHeight, featureIndices, color = layer.color, fallbackHeight, selected, overhead }: {
  layer: ReferenceLayer; referenceHeight?: number; featureIndices?: number[]; color?: string; fallbackHeight: number; selected?: number;
  overhead: boolean;
}) {
  const data = useMemo<TransportSnapshot>(() => {
    const features: TransportSnapshot['features'] = [];
    const source = layer.feature_collection.features;
    // Transport hit IDs refer back to the source layer, even in colour batches.
    for (const index of featureIndices ?? source.keys()) {
      const feature = source[index];
      const paths = referenceGeometryPaths(feature.geometry);
      const properties = { category: 'existing-pathway' as const, source: layer.source_filename };
      paths.lines.forEach((line, i) => features.push({ type: 'Feature', id: `${index}:line:${i}`, properties,
        geometry: { type: 'LineString', coordinates: line } }));
      paths.points.forEach((point, i) => features.push({ type: 'Feature', id: `${index}:point:${i}`,
        properties: { ...properties, category: 'service-stop' }, geometry: { type: 'Point', coordinates: point } }));
    }
    return { type: 'FeatureCollection', network: '5a', retrieved: layer.created_at, sources: {}, featureCount: features.length, features };
  }, [layer.feature_collection, layer.created_at, layer.source_filename, featureIndices]);
  return <GlobeTransportVectors data={data} mapId={`reference:${layer.id}`} opacity={layer.opacity} color={color}
    order={990} pointRadius={layer.id.startsWith('public-data:') ? 2.5 : undefined} referenceHeight={referenceHeight}
    initialHeight={fallbackHeight} selectedFeature={selected} overhead={overhead} />;
}
