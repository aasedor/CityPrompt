import type { Station } from './streetGeometry';

type Listener = { remove(): void };
type POV = { heading: number; pitch: number };
export type StreetPano = {
  getPov(): POV; setPov(pov: POV): void;
  getZoom(): number; setZoom(z: number): void;
  getPano(): string; getStatus(): string;
  setVisible(b: boolean): void;
  addListener(type: string, callback: () => void): Listener;
};
interface Maps {
  StreetViewService: new () => {
    getPanorama(request: { pano: string }): Promise<{ data: { imageDate?: string; location?: { pano?: string } } }>;
  };
  StreetViewPanorama: new (el: HTMLElement, options: object) => StreetPano;
  event: { trigger(target: StreetPano, event: string): void };
}
let pending: Promise<Maps> | undefined;
export function loadStreetMaps(key: string) {
  const get = () => (window as Window & { google?: { maps?: Maps } }).google?.maps;
  const maps = get();
  if (maps?.StreetViewService) return Promise.resolve(maps);
  if (!key) return Promise.reject(new Error('A Maps browser key is required.'));
  if (!pending) {
    pending = new Promise<Maps>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://maps.googleapis.com/maps/api/js?v=quarterly&language=en&key=' + encodeURIComponent(key);
      script.referrerPolicy = 'strict-origin-when-cross-origin';
      script.async = true;
      script.onload = () => {
        const api = get();
        if (api?.StreetViewService) resolve(api);
        else reject(new Error('Street View is unavailable.'));
      };
      script.onerror = () => reject(new Error('Check your connection.'));
      document.head.appendChild(script);
    }).catch(error => { pending = undefined; throw error; });
  }
  return pending;
}

// Never silently snap a historic view to a different capture or today's street.
export function matchesStation(site: Pick<Station, 'date' | 'id'>, id?: string, date?: string) {
  return Boolean(id && id === site.id && date === site.date && /^20\d\d-\d\d$/.test(date));
}
export async function checkStation(maps: Maps, site: Pick<Station, 'date' | 'id'>) {
  const { data } = await new maps.StreetViewService().getPanorama({ pano: site.id });
  if (!matchesStation(site, data.location?.pano, data.imageDate)) throw new Error('The camera has changed.');
}
