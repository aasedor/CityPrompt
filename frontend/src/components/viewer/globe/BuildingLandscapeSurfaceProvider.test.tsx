import { render } from '@testing-library/react';
import { useMemo } from 'react';
import { expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { rectangleAt } from '@/features/pickPlace/geometry';
import { BuildingLandscapeSurfaceProvider, useBuildingLandscapeGround } from './BuildingFoundationSurface';

it('reuses building finishes through road edits and rechecks a moved building against the boundary', () => {
  const site = { id: 'site', zone_type: 'site_boundary', coordinates: rectangleAt([-114, 51], 250, 250, 0) } as SiteZone;
  const buildings = Array.from({length: 9}, (_, i) => ({
    ...site, id: 'b' + i, zone_type: 'building' as const,
    coordinates: rectangleAt([-114 + i % 3 * .0003, 51 + Math.floor(i / 3) * .0002], 12, 16, 0),
  }));
  const prepare = vi.fn();
  function Building({zone}: {zone: SiteZone}) {
    const finish = useBuildingLandscapeGround(zone);
    useMemo(() => prepare(zone.id, finish), [zone, finish]);
    return null;
  }
  const paint = (models: SiteZone[], road: SiteZone) =>
    <BuildingLandscapeSurfaceProvider zones={[site, ...models, road]}>
      {models.map(zone => <Building key={zone.id} zone={zone}/>)}
    </BuildingLandscapeSurfaceProvider>;
  const road: SiteZone = {...site, id:'road', zone_type:'road'};
  const view = render(paint(buildings, road));
  expect(prepare).toHaveBeenCalledTimes(9);
  expect(prepare.mock.calls[0][1]?.texture).toBeTruthy();
  view.rerender(paint(buildings, {...road, coordinates: rectangleAt([-114,51], 6, 70, 0)}));
  expect(prepare).toHaveBeenCalledTimes(9);
  const moved = {...buildings[0], coordinates: rectangleAt([-113,51], 12, 16, 0)};
  view.rerender(paint([moved, ...buildings.slice(1)], road));
  expect(prepare).toHaveBeenCalledTimes(10);
  expect(prepare).toHaveBeenLastCalledWith(moved.id, null);
  view.unmount();
});
