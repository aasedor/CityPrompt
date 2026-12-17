import { expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { captureHeight, orbitSpan, possibleObstruction, recommendView } from './viewHeight';

const lot = (width: number, h: number): SiteZone =>
  ({
    zone_type: 'building',
    properties: { height: h },
    coordinates: [
      [-114, 51],
      [-114, 51 + width / 111320],
    ],
  }) as SiteZone;

it('frames the development instead of automatically choosing a city-scale camera for one house', () => {
  const bigSite = { ...lot(500, 0), zone_type: 'site_boundary', is_active_boundary: true } as SiteZone;
  const height = recommendView([bigSite, lot(18, 8)]).height;
  expect(height).toBe(20);
  expect(recommendView([lot(88, 18)]).height).toBe(55);
  expect(recommendView([lot(550, 22)]).height).toBe(80);
  expect(recommendView([lot(30, 137)]).height).toBe(80);
});
it('limits capture heights and leaves the saved-view orbit calculation independent', () => {
  expect(recommendView([]).height).toBe(20);
  expect([NaN, 7, 20, 33.6, 80, 900].map(captureHeight)).toEqual([20, 20, 20, 33.6, 80, 80]);
  expect(orbitSpan(15)).toBeLessThan(orbitSpan(45));
});

it('warns about a low camera inside a footprint while allowing a roof view', () => {
  const site = {
    ...lot(18, 8),
    coordinates: [
      [-114, 51],
      [-114, 51.0002],
      [-113.9998, 51.0002],
      [-113.9998, 51],
    ],
  };
  const pin = { longitude: -113.9999, latitude: 51.0001 };
  expect(possibleObstruction(pin, 1.7, [site])).toBe(true);
  expect(possibleObstruction(pin, 15, [site])).toBe(false);
  expect(possibleObstruction({ ...pin, latitude: 51.001 }, 1.7, [site])).toBe(false);
});
