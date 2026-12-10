import {expect, it} from 'vitest';
import * as THREE from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { COMMUNITY_LAYER_ID, communityMapAreas } from '../publicData/communityProfile';
import { zoningSurfaceGeometry } from './zoningSurfaceGeometry';
import type {ReferenceLayer} from './api';
import {pickCommunityFeature, pickReferenceFeature, resolveReferenceSelection} from './referenceInspection';

it('picks original Census areas inside and outside the search box, skips holes and maps islands to their own community', () => {
  const ring = (x: number, y: number, size: number) => [[x,y],[x+size,y],[x+size,y+size],[x,y+size],[x,y]];
  const layer = { id: COMMUNITY_LAYER_ID, created_at: 'snapshot', opacity: 1, bounds: [-114.081,51.039,-114.079,51.041],
    feature_collection: { features: [
      { properties: { name:'First' }, geometry:{type:'MultiPolygon',coordinates:[
        [ring(-114.09,51.03,0.02), ring(-114.086,51.034,0.002)], [ring(-114.066,51.035,0.002)],
      ]}},
      { properties:{ name:'Second' }, geometry:{type:'Polygon',coordinates:[ring(-114.070,51.046,0.005)]} },
    ]}} as unknown as ReferenceLayer;
  const areas = communityMapAreas(layer);
  expect(areas.districts.map(area => area.id)).toEqual(['0','0','1']);
  expect(areas.districts[0].color).toBe(areas.districts[1].color);
  expect(areas.districts[0].color).not.toBe(areas.districts[2].color);
  const surface = zoningSurfaceGeometry(areas, 1040);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const root = new THREE.Group(), group = new THREE.Group(), mesh = new THREE.Mesh(surface.fill, material);
  group.name = COMMUNITY_LAYER_ID; mesh.name = 'calgary-land-use-fill'; mesh.raycast = () => {};
  root.add(group); group.add(mesh);
  const origin = new THREE.Vector3(), east = new THREE.Vector3(), north = new THREE.Vector3(), up = new THREE.Vector3();
  WGS84_ELLIPSOID.getCartographicToPosition(surface.lat, surface.lon, surface.height, origin);
  WGS84_ELLIPSOID.getEastNorthUpAxes(surface.lat, surface.lon, east, north, up);
  const pick = (lng: number, lat: number) => {
    const p = new THREE.Vector3();
    WGS84_ELLIPSOID.getCartographicToPosition(lat*Math.PI/180,lng*Math.PI/180,surface.height,p);
    p.sub(origin);
    const ray = new THREE.Raycaster(new THREE.Vector3(p.dot(east),p.dot(north),100),new THREE.Vector3(0,0,-1));
    return resolveReferenceSelection(pickCommunityFeature(root,ray,[layer]),[layer])?.feature.properties.name ?? null;
  };
  expect(pick(-114.080,51.040)).toBe('First');
  expect(pick(-114.074,51.048)).toBe('First');
  expect(pick(-114.065,51.036)).toBe('First');
  expect(pick(-114.068,51.048)).toBe('Second');
  expect(pick(-114.085,51.035)).toBeNull();
  expect(pick(-114.065,51.02)).toBeNull();
  group.visible = false;
  expect(pick(-114.080,51.040)).toBeNull();
  surface.fill.dispose(); material.dispose();
});

it('prioritizes a point marker without allowing a nearby reference line to steal a design click',()=>{
  const layer={id:'context',created_at:'one',opacity:1,feature_collection:{features:[{properties:{name:'Water main'}},{properties:{name:'Historic school'}}]}} as unknown as ReferenceLayer;
  const root=new THREE.Group();
  for(const [id,order] of [['0:line:0',10],['1:point:0',0]] as const) {
    const mesh=new THREE.Mesh();mesh.renderOrder=order;
    mesh.userData={cityPolicyId:'reference:context',transportIds:[id],policyRaycast:(_ray:unknown,hits:unknown[])=>hits.push({object:mesh,instanceId:0,distance:2})};
    root.add(mesh);
  }
  const selected=pickReferenceFeature(root,new THREE.Raycaster(),[layer],{pointsOnly:true});
  expect(resolveReferenceSelection(selected,[layer])?.feature.properties.name).toBe('Historic school');
  root.children[1].visible=false;
  expect(pickReferenceFeature(root,new THREE.Raycaster(),[layer],{pointsOnly:true})).toBeNull();
  expect(pickReferenceFeature(root,new THREE.Raycaster(),[layer])?.featureIndex).toBe(0);
});

it('resolves the clicked batched heritage marker and drops hidden or removed records', () => {
  const layer = {id:'public-data:heritage',created_at:'snapshot-1',opacity:1,feature_collection:{features:[{properties:{name:'Historic school'}}]}} as unknown as ReferenceLayer;
  const root = new THREE.Group(), marker = new THREE.Mesh(); root.add(marker);
  marker.userData = {cityPolicyId:'reference:public-data:heritage',transportIds:['0:point:0'],policyRaycast:(_ray:unknown,hits:unknown[])=>hits.push({object:marker,instanceId:0,distance:2})};
  const selection = pickReferenceFeature(root,new THREE.Raycaster(),[layer]);
  expect(resolveReferenceSelection(selection,[layer])?.feature.properties.name).toBe('Historic school');
  marker.visible = false;
  expect(pickReferenceFeature(root,new THREE.Raycaster(),[layer])).toBeNull();
  expect(resolveReferenceSelection(selection,[])).toBeNull();
  expect(resolveReferenceSelection(selection,[{...layer,opacity:0}])).toBeNull();
  expect(resolveReferenceSelection(selection,[{...layer,created_at:'snapshot-2'}])).toBeNull();
});
