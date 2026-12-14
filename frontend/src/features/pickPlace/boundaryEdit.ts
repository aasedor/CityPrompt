import type {SiteZone} from '@/types';
import {envelopeFits} from '@/components/viewer/globe/neighborhoodParkLayout';
import {METERS_PER_DEG_LAT, metersPerDegLon} from '@/components/viewer/mapEngine/geoUtils';
import {publicRoadConnectionFits} from './publicRoadConnection';
import {assetForZone} from './catalogue';

/** Immediate feedback; the API independently checks the saved, locked project. */
export function boundaryEditProblem(coordinates:number[][], zones:SiteZone[], boundaryId:string):string|null {
  if(coordinates.length<3)return 'Site boundary not changed. Keep at least three corners.';
  const origin=coordinates[0];
  const local=(ring:number[][])=>ring.map(p=>({x:(p[0]-origin[0])*metersPerDegLon(origin[1]),y:(p[1]-origin[1])*METERS_PER_DEG_LAT}));
  const boundary={coordinates} as SiteZone;
  const outside=zones.filter(zone=>zone.id!==boundaryId && zone.zone_type!=='site_boundary'
    && !envelopeFits(local(zone.coordinates),local(coordinates))
    && !publicRoadConnectionFits(zone,zone.coordinates,boundary));
  if(!outside.length)return null;
  const labels=outside.slice(0,3).map(zone=>zone.name?.trim() || assetForZone(zone)?.label
    || (zone.zone_type==='road'?'Street':zone.zone_type==='green_space'?'Park':'Building'));
  return `Site boundary not changed. Keep ${labels.join(', ')}${outside.length>3?` and ${outside.length-3} more objects`:''} inside the site. Move these objects before reducing the boundary.`;
}

/** S11 (Lux L-B9): zones whose corners a student may remove one at a time. */
export function canRemoveCorners(zone: Pick<SiteZone,'zone_type'|'coordinates'>): boolean {
  return (zone.zone_type==='site_boundary' || zone.zone_type==='development_area') && openRing(zone.coordinates).length>3;
}

function openRing(coordinates:number[][]):number[][] {
  const last=coordinates[coordinates.length-1], first=coordinates[0];
  return coordinates.length>1 && first && last && first[0]===last[0] && first[1]===last[1] ? coordinates.slice(0,-1) : coordinates;
}

/** Remove one corner and keep at least three. Returns null when it cannot. */
export function removeCorner(coordinates:number[][], index:number):number[][]|null {
  const ring=openRing(coordinates);
  if(ring.length<=3 || index<0 || index>=ring.length)return null;
  const next=ring.filter((_,i)=>i!==index).map(point=>[...point]);
  return ring.length===coordinates.length ? next : [...next,[...next[0]]];
}
