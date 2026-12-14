import { describe, expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { siteTileMasks } from './siteTileMasks';
import { createTileSpatialMaskSetConfig } from './TileSpatialMaskPlugin';

function square(id: string, east: number, type: SiteZone['zone_type'], mask: boolean, extra = {}): SiteZone {
  const x = -114 + east / 1000;
  const w = type === 'site_boundary' ? .01 : .001;
  return { id, project_id: 'test', zone_type: type, sort_order: 1, created_at: '', updated_at: '',
    coordinates: [[x,51],[x+w,51],[x+w,51+w],[x,51+w]], color: '#fff',
    properties: {community_3d_mask_existing_tiles: mask, ...extra} };
}

describe('tile masks on independently graded parcels', () => {
  it.each([true, false])('keeps the plaza and mounted model on the retained parcel when prepared first is %s', first => {
    const prepared = square('park',0,'site_boundary',true,first ? {} : {site_boundary_role:'additional'});
    const retained = square('station',10,'site_boundary',false,first ? {site_boundary_role:'additional'} : {});
    prepared.is_active_boundary = first;
    retained.is_active_boundary = !first;
    const plaza = square('paving',12,'development_area',true,{terrain_elevation_m:1026,ground_surface_material:'light_pavers'});
    const building = {...square('shop',15,'building',true),building_id:'shop-model'};
    const zones = [retained, prepared, plaza, building, {...building, id:'preserve',properties:{community_3d_mask_existing_tiles:false}},
      {...square('already cleared',2,'building',true), building_id:'shop-model'}];
    const masks = siteTileMasks(zones, new Set(['shop-model']));
    expect(masks.map(z => z.id)).toEqual(['park','paving','shop']);
    expect(createTileSpatialMaskSetConfig(masks,1026)?.maskCount).toBe(3);
    expect(siteTileMasks(zones,new Set()).map(z => z.id)).toEqual(['park','paving']);
  });
  it('leaves an explicit opt-out and unmounted building intact without a prepared parcel', () => {
    const house = {...square('house',5,'building',true),building_id:'m'};
    expect(siteTileMasks([house],new Set())).toEqual([]);
    expect(siteTileMasks([house],new Set(['m']))).toEqual([house]);
    expect(siteTileMasks([{...house,properties:{community_3d_mask_existing_tiles:false}}],new Set(['m']))).toEqual([]);
  });
});
