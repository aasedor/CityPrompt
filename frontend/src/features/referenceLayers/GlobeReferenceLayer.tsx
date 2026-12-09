import { useMemo } from 'react';
import { permitStatusColor, STATUS_COLOURED_DATASETS } from '@/features/publicData/permitStatus';
import { PUBLIC_DATASETS } from '@/features/publicData/publicDatasets';
import { STREET_TYPES_LAYER_ID, streetTypeColor } from './streetTypes';
import { DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA } from '@/components/viewer/globe/direct3dCapture';
import type { ReferenceLayer } from './api';
import { referenceGeometryPaths } from './referenceGeometry';
import { closedRing, studyMetadata, studyZones, studyZoneName } from './zoningStudy';
import { zoningAnchor, type Position, type ZoningOverlay } from './zoningLabels';
import { GlobeZoningLabels } from './GlobeZoningLabels';
import { GlobeZoningSurface } from './GlobeZoningSurface';

import { GlobeTransportVectors } from '../policyPlans/GlobeTransportVectors';
import type { TransportSnapshot } from '../policyPlans/transportVectors';

/** Imported vector outlines follow geographic ground; authored zoning studies retain their map presentation. */
export function GlobeReferenceLayer({ layers, terrainHeight }: { layers: ReferenceLayer[]; terrainHeight: number }) {
  return <group name="reference-overlays" userData={DIRECT_3D_CAPTURE_EXCLUDE_USER_DATA}>
    {layers.map((layer) => studyMetadata(layer)
      ? <StudyOverlay key={layer.id} layer={layer} terrainHeight={terrainHeight} />
      : layer.id === 'public-data:community' ? <CommunityAreaFill key={layer.id} layer={layer} terrainHeight={terrainHeight} />
      : <ReferenceOutline key={layer.id} layer={layer} terrainHeight={terrainHeight} />)}
  </group>;
}

function CommunityAreaFill({ layer, terrainHeight }: { layer: ReferenceLayer; terrainHeight: number }) {
  const data = useMemo<ZoningOverlay>(() => ({
    bounds: layer.bounds,
    loadedAt: layer.created_at,
    districts: layer.feature_collection.features.flatMap(({ geometry, id }) => {
      const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates
        : geometry.type === 'Polygon' ? [geometry.coordinates] : [];
      return polygons.map((polygon, index) => {
        const rings = polygon.map(ring => ring.map(([lng, lat]): Position => [lng, lat]));
        return { id: `${id}:${index}`, label: '', anchor: rings[0][0], polygon: rings, color: layer.color };
      });
    }),
  }), [layer]);
  return <GlobeZoningSurface data={data} terrainHeight={terrainHeight} lines={false} fill fillOpacity={layer.opacity * 0.22} />;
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
    const groups = new Map<string, ReferenceLayer['feature_collection']['features']>();
    for (const feature of layer.feature_collection.features) {
      const colour = streetTypes ? streetTypeColor(feature) : permitStatusColor(feature) ?? layer.color;
      groups.set(colour, [...(groups.get(colour) ?? []), feature]);
    }
    return [...groups.entries()];
  }, [layer.id, layer.feature_collection, layer.color]);
  if (colourGroups) return <>{colourGroups.map(([colour, features]) => <ReferenceOutline key={colour} terrainHeight={terrainHeight}
    layer={{ ...layer, id: `${layer.id}:status:${colour}`, color: colour, feature_collection: { ...layer.feature_collection, features } }} />)}</>;
  const isPublicAreaOrLine = PUBLIC_DATASETS.some(dataset => layer.id === `public-data:${dataset.id}` && dataset.geometry !== 'point');
  return <PlainReferenceOutline layer={layer} referenceHeight={isPublicAreaOrLine ? terrainHeight : undefined} />;
}

function PlainReferenceOutline({ layer, referenceHeight }: { layer: ReferenceLayer; referenceHeight?: number }) {
  const data = useMemo<TransportSnapshot>(() => {
    const features: TransportSnapshot['features'] = [];
    for (const [index, feature] of layer.feature_collection.features.entries()) {
      const paths = referenceGeometryPaths(feature.geometry);
      const properties = { category: 'existing-pathway' as const, source: layer.source_filename };
      paths.lines.forEach((line, i) => features.push({ type: 'Feature', id: `${index}:line:${i}`, properties,
        geometry: { type: 'LineString', coordinates: line } }));
      paths.points.forEach((point, i) => features.push({ type: 'Feature', id: `${index}:point:${i}`,
        properties: { ...properties, category: 'service-stop' }, geometry: { type: 'Point', coordinates: point } }));
    }
    return { type: 'FeatureCollection', network: '5a', retrieved: layer.created_at, sources: {}, featureCount: features.length, features };
  }, [layer.feature_collection, layer.created_at, layer.source_filename]);
  return <GlobeTransportVectors data={data} mapId={`reference:${layer.id}`} opacity={layer.opacity} color={layer.color}
    order={990} pointRadius={layer.id.startsWith('public-data:') ? 2.5 : undefined} referenceHeight={referenceHeight} />;
}
