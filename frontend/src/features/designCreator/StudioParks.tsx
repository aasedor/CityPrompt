import { useMemo } from 'react';
import { EastNorthUpFrame } from '3d-tiles-renderer/r3f';
import type { SiteZone } from '@/types';
import {
  direct3DInstanceUserData,
  direct3DZoneInstanceDescriptor,
} from '@/components/viewer/globe/direct3dCapture';
import { resolvePreparedSiteTerrainForZone } from '@/components/viewer/globe/sitePreparationSurface';
import { rectangleDimensions } from '@/features/pickPlace/geometry';
import { placedParkFrame } from './parkFrame';
import { StudioModel } from './StudioModel';
import { validDesign } from './design';

export function StudioParks({ zones, terrainHeight }: { zones: SiteZone[]; terrainHeight: number }) {
  const parcels = useMemo(
    () =>
      new Map(
        zones
          .filter((z) => z.properties?.studio_park_outline)
          .map((z) => [z.id, placedParkFrame(z.coordinates, true)]),
      ),
    [zones],
  );
  return (
    <>
      {zones.map((zone) => {
        const design = zone.properties?.studio_design;
        if (
          zone.zone_type !== 'green_space' ||
          zone.coordinates.length < 3 ||
          !validDesign(design) ||
          design.kind !== 'park'
        )
          return null;
        const parcel = parcels.get(zone.id);
        if (!parcel && (zone.properties?.studio_park_outline || zone.coordinates.length < 4)) return null;
        const { center, degrees } = parcel ?? rectangleDimensions(zone.coordinates);
        const height =
          resolvePreparedSiteTerrainForZone(zone, zones, terrainHeight) ??
          Number(zone.properties?.terrain_elevation_m ?? terrainHeight);
        return (
          <EastNorthUpFrame
            key={zone.id}
            lon={(center[0] * Math.PI) / 180}
            lat={(center[1] * Math.PI) / 180}
            height={height + 0.08}
          >
            <group
              rotation={[0, 0, (degrees * Math.PI) / 180]}
              userData={direct3DInstanceUserData(direct3DZoneInstanceDescriptor(zone.id, 'park'))}
            >
              <group rotation={[Math.PI / 2, 0, 0]}>
                <StudioModel design={design} parcel={parcel} />
              </group>
            </group>
          </EastNorthUpFrame>
        );
      })}
    </>
  );
}
