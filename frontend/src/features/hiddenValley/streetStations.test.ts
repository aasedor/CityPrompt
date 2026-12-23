import { describe, expect, it } from 'vitest';
import { minimumZoom, streetLens, type Slab, type Station, type StreetPack } from './streetGeometry';
import { checkPack, openTour, atStation } from './streetStations';
import { matchesStation } from './streetPano';

function station(sheet: number): Station {
  return { k: sheet === 2 ? 'rise' : 'station' + sheet, name: 'Test', id: 'a' + sheet, date:'2022-05',
    sheet, groups: [], eye: [1,2,2.6,0,0,0], pose: [25,-5,1.5], sun: [.4,.2] };
}
function pack(): StreetPack {
  const cameras = Array.from({ length:7 }, (_,i) => station(i+1));
  const data: StreetPack = { cameras, geometry: {}, sheets:{}, crossings: {}, plates:['p','q','r'] };
  const unit: Slab = { c: [1,1], rings: [[[0,1],[1,0],[1,1]]] };
  for (let i=0; i<33; i++) {
    const name = 'g' + i, view = cameras[i%7];
    view.groups.push(name);
    (data.sheets[view.sheet] ??= []).push(name);
    data.geometry[name] = Array.from({length: i < 14 ? 3 : 2}, () => unit);
  }
  return data;
}

describe('Hidden Valley street tour', () => {
  it('uses the approved 7-sheet, 33-group and 80-unit coverage even with multiple angles', () => {
    const data = pack();
    data.cameras.push({ ...data.cameras[0], k:'reverse' });
    expect(checkPack(data)).toBe(data);
    data.geometry.g0.pop();
    expect(() => checkPack(data)).toThrow();
  });
  it('rejects missing groups, unrelated sheets, bad cameras and duplicated keys', () => {
    for (const damage of [
      (x: StreetPack) => x.cameras[1].groups.pop(),
      (x: StreetPack) => x.cameras[1].groups.push('g2'),
      (x: StreetPack) => x.cameras[1].eye[5] = NaN,
      (x: StreetPack) => x.cameras[1].k = 'station1',
      (x: StreetPack) => x.cameras[1].date = '2026-03',
    ]) {
      const data = pack(); damage(data); expect(() => checkPack(data)).toThrow();
    }
  });
  it('keeps deep links temporary and opens at Rise if the camera is unknown', () => {
    const {cameras} = pack();
    expect(openTour(cameras,'').site.k).toBe('rise');
    const state = openTour(cameras,'?camera=bogus&curb=permanent&from=temp&option=planted&split=0&mode=air');
    expect(state.pose).toMatchObject({mode:'street',stop:2,split:0,treatment:'temporary'});
    expect('from' in state.pose).toBe(false);
    expect(openTour(cameras,'?camera=station7&mode=render').pose.stop).toBe(2);
    expect(openTour(cameras,'?camera=station7&split=119').pose).toMatchObject({stop:7,split:100});
    expect(atStation(cameras[2],'street',50)).toMatchObject({stop:3,yaw:25,pitch:-5});
  });
  it('keeps the newer reference separate from the dated comparison', () => {
    const data = pack(), site = data.cameras[5];
    site.photo = { id:'new', date:'2026-04', pos:[10,14], pose:[45,-3,1], credit:'Google' };
    const link = '?camera=station6&photo=recent&split=67';
    const selected = openTour(checkPack(data).cameras, link);
    expect(selected.photo).toBe(true);
    expect(selected.site.id).toBe('a6');
    expect(selected.pose.split).toBe(67);
    expect(openTour(data.cameras, link + '&mode=plan').photo).toBe(false);
    expect(openTour(data.cameras, '?camera=rise&photo=recent').photo).toBe(false);
    expect(matchesStation(site,site.photo.id,site.photo.date)).toBe(false);
    expect(matchesStation(site.photo,'new','2026-04')).toBe(true);
    for (const change of [{ date:'2021-03' }, { date:'2026-13' }, { id:'a6' }, { pos:[1,NaN] }]) {
      const bad = structuredClone(data);
      Object.assign(bad.cameras[5].photo!,change);
      expect(() => checkPack(bad)).toThrow('Invalid reference photo');
    }
  });
  it('separates inferred hardware from matched support records and checks face directions', () => {
    const data = pack();
    const u = data.geometry.g0[0];
    u.basis = 'example';
    u.faces = [['right',0],['right',180]];
    expect(checkPack(data)).toBe(data);
    u.post = 'test';
    expect(() => checkPack(data)).toThrow('Invalid sign detail');
    delete u.post;
    u.faces = [['marker',null]];
    expect(() => checkPack(data)).toThrow();
    u.basis = 'photo';
    u.faces = [['flex',90]];
    expect(() => checkPack(data)).toThrow();
  });
  it('rejects a replacement panorama or missing date', () => {
    const site = station(2);
    expect(matchesStation(site,site.id,site.date)).toBe(true);
    expect(matchesStation(site,site.id,'2025-05')).toBe(false);
    expect(matchesStation(site,'other',site.date)).toBe(false);
    expect(matchesStation(site,site.id)).toBe(false);
  });
  it('uses horizontal zoom and respects the vertical limit after rotation', () => {
    expect(streetLens(1000,500,1).horizontal).toBeCloseTo(90);
    expect(streetLens(390,574,1.23).vertical).toBeCloseTo(90);
    expect(streetLens(390,574,1.23).horizontal).toBeCloseTo(68.39,2);
    expect(minimumZoom(390,574)).toBeCloseTo(1.56);
    expect(streetLens(390,574,2).horizontal).toBeCloseTo(streetLens(1000,500,2).horizontal);
  });
});
