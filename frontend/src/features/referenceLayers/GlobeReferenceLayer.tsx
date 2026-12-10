import { useMemo } from 'react';
import { permitStatusColor, STATUS_COLOURED_DATASETS } from '@/features/publicData/permitStatus';
import { PUBLIC_DATASETS } from '@/features/publicData/publicDatasets';
import { COMMUNITY_LAYER_ID, communityMapAreas } from '@/features/publicData/communityProfile';
import { STREET_TYPES_LAYER_ID, streetTypeColor } from './streetTypes';
import { DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA } from '@/components/viewer/globe/direct3dCapture';
import type { ReferenceLayer } from './api';
import { referenceGeometryPaths } from './referenceGeometry';
import { closedRing, studyMetadata, studyZones, studyZoneName } from './zoningStudy';
import { zoningAnchor, type ZoningOverlay } from './zoningLabels';
import { GlobeZoningLabels } from './GlobeZoningLabels';
import { GlobeZoningSurface } from './GlobeZoningSurface';

import { GlobeTransportVectors } from '../policyPlans/GlobeTransportVectors';
import type { TransportSnapshot } from '../policyPlans/transportVectors';

/** Imported vector outlines follow geographic ground; authored zoning studies retain their map presentation. */
export function GlobeReferenceLayer({ layers, terrainHeight, selectedCommunity }: { layers: ReferenceLayer[]; terrainHeight: number; selectedCommunity?: number }) {
  return <group name="reference-overlays" userData={DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA}>
    {layers.map((layer) => studyMetadata(layer)
      ? <StudyOverlay key={layer.id} layer={layer} terrainHeight={terrainHeight} />
      : layer.id === COMMUNITY_LAYER_ID ? <CommunityAreaFill key={layer.id} layer={layer} terrainHeight={terrainHeight} selected={selectedCommunity} />
      : <ReferenceOutline key={layer.id} layer={layer} terrainHeight={terrainHeight} />)}
  </group>;
}

function CommunityAreaFill({ layer, terrainHeight, selected }: { layer: ReferenceLayer; terrainHeight: number; selected?: number }) {
  const data = useMemo(() => communityMapAreas(layer), [layer]);
  const highlight = useMemo(() => selected === undefined ? undefined : {
    ...data, districts: data.districts.filter(area => area.id === String(selected)),
  }, [data, selected]);
  if (layer.opacity <= 0) return null;
  return <group name={COMMUNITY_LAYER_ID}>
    <GlobeZoningSurface data={data} terrainHeight={terrainHeight} lines fill fillOpacity={layer.opacity * 0.43} depthTest renderOrder={960} />
    {highlight && <GlobeZoningSurface data={highlight} terrainHeight={terrainHeight} lines fill fillOpacity={layer.opacity * 0.27} depthTest renderOrder={963} />}
  </group>;
}

function StudyOverlay({ layer, terrainHeight }: { layer: ReferenceLayer; terrainHeight: number }) {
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
    <GlobeZoningLabels data={data} terrainHeight={terrainHeight} enabled labels lines fill fillOpacity={layer.opacity} />
    <GlobeZoningLabels data={boundary} terrainHeight={terrainHeight} enabled labels={false} lines fill={false} fillOpacity={0} />
  </group>;
}

function ReferenceOutline({ layer, terrainHeight }: { layer: ReferenceLayer; terrainHeight: number }) {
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
  const isStreetTypes = layer.id === STREET_TYPES_LAYER_ID;
  if (colourGroups) return <>{colourGroups.map(([colour, featureIndices]) =>
    <PlainReferenceOutline key={colour} layer={layer} color={colour} featureIndices={featureIndices} referenceHeight={referenceHeight}
      initialHeight={isStreetTypes ? terrainHeight : undefined} lineDepthTest={isStreetTypes} />
  )}</>;
  return <PlainReferenceOutline layer={layer} referenceHeight={referenceHeight} />;
}

function PlainReferenceOutline({ layer, referenceHeight, featureIndices, color = layer.color, initialHeight, lineDepthTest }: {
  layer: ReferenceLayer; referenceHeight?: number; featureIndices?: number[]; color?: string; initialHeight?: number; lineDepthTest?: boolean;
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
    initialHeight={initialHeight} lineDepthTest={lineDepthTest} />;
}
