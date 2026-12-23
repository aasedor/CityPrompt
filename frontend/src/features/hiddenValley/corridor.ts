import type { Camera } from '../landing/atlas/sphere';

export const plans = 'https://www.calgary.ca/content/dam/www/transportation/roads/documents/traffic/traffic-safety-programs/hidden-creek-engagement-concept-plans.pdf';
export const city = 'https://www.calgary.ca/roads/hidden-valley-safety-improvements.html';
export const stops = [
  'Pantego Gate', 'Pantego Rise', 'Hidden Creek Boulevard', 'Hidden Creek Drive',
  'Hidden Creek Place', 'Hidden Creek Circle', 'Hidden Creek Point',
].map(name => ({ name }));
export const number = (stop: number) => String(stop).padStart(2, '0');
export type Pin = {num: number; x: number; y: number; lat:number; lon:number};
export type Geography = {pins: Pin[]; paths: Record<string,string>; labels: [number,string,number,[number,number,number][]][]};
export type Inlet = [string, number, number];
export const browserKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
export const file = (name: string) => './' + name;
export const limit = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export type Pose = Camera & {
  mode: 'street' | 'still' | 'plan' | 'render'; stop: number; split: number; treatment:'temporary';
};
export const start: Pose = { mode:'street', stop:2, split:18, treatment:'temporary', yaw:162, pitch:-38, fov:82 };
export const pantegoMapEye = [-198.268,22,-277.018] as const;
