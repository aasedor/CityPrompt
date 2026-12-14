import clipping from 'polygon-clipping';
import type { ReferenceLayer } from '@/features/referenceLayers/api';
import { studyMetadata, studyZones, studyZoneName } from '@/features/referenceLayers/zoningStudy';
import { zoningBounds, type Position, type ZoningLabel } from '@/features/referenceLayers/zoningLabels';
import type { ZoneInspection } from '@/features/zoningCatalogue/types';

/** The complete object must fit one district. A centroid can fall across a boundary or in a hole. */
export function selectionDistrict(coordinates: number[][], city: ZoningLabel[], layers: ReferenceLayer[]): ZoneInspection | undefined {
  const bounds = zoningBounds(coordinates);
  if (!bounds) return;
  const outline = coordinates.map(([x,y]): Position => [x,y]);
  const fits = (rings: Position[][]) => {
    const box = zoningBounds(rings[0] ?? []);
    if (!box || bounds[0] < box[0] || bounds[1] < box[1] || bounds[2] > box[2] || bounds[3] > box[3]) return false;
    try {
      return clipping.difference([outline], rings).length === 0;
    } catch {
      return false;
    }
  };
  for (const layer of [...layers].reverse()) {
    const study = studyMetadata(layer);
    if (!study || layer.opacity <= 0) continue;
    const found = studyZones(layer).filter(zone => fits(zone.rings));
    if (found.length > 1) return;
    if (found.length === 1) {
      const zone = found[0];
      return { id: zone.id, layerId: layer.id, label: studyZoneName(zone), source: layer.name,
        district: zone.district, custom: zone.custom || study.condition === 'draft-2025' };
    }
  }
  const found = city.filter(zone => fits(zone.polygon));
  if (found.length !== 1) return;
  const zone = found[0];
  return { id: zone.id, label: zone.label, source: 'Existing City zoning',
    district: { designation: zone.label, code: zone.code, description: zone.description } };
}
