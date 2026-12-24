import { Vector3 } from 'three';
import profiles from '@/data/civicSlides.json?raw';

type SlidePoint = [number, number, number];

export interface CivicSlideRoute {
  name: string;
  launch: SlidePoint;
  landing: SlidePoint;
  points: SlidePoint[];
}

const routes: { id: string; revision: string; routes: CivicSlideRoute[] }[] =
  import.meta.env.DEV ? JSON.parse(profiles) : [];

export function civicSlideRoutes(id: string, revision: string): CivicSlideRoute[] {
  return routes.find(row => row.id === id && row.revision === revision)?.routes ?? [];
}

export function nearestCivicSlide(candidates: CivicSlideRoute[], [east, north, height]: SlidePoint) {
  let best: { route: CivicSlideRoute; distance: number } | null = null;
  for (const route of candidates) {
    for (const [x, y, z] of [route.launch, route.landing]) {
      if (Math.abs(z - height) > .32) continue;
      const distance = Math.hypot(x - east, y - north);
      if (distance <= 3.5 && (!best || distance < best.distance)) best = { route, distance };
    }
  }
  return best;
}

/** Sample by travelled distance so uneven mesh stations don't change the ride speed. */
export function prepareCivicSlidePath(points: Vector3[]) {
  let length = 0;
  const offsets = points.map((point, index) => {
    if (index > 0) length += point.distanceTo(points[index - 1]);
    return length;
  });
  const at = (distance: number, target: Vector3) => {
    const offset = Math.max(0, Math.min(distance, length));
    const next = offsets.findIndex((value, index) => index > 0 && value >= offset);
    if (next < 1) return target.copy(points[points.length - 1]);
    const interval = offsets[next] - offsets[next - 1];
    return interval > 0 ? target.lerpVectors(points[next - 1], points[next], (offset - offsets[next - 1]) / interval)
      : target.copy(points[next]);
  };
  return { length, at };
}
