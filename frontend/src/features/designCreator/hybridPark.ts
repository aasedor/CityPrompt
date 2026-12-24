import { desiredGeneratedBuildingLodLevel } from '@/components/viewer/globe/generatedBuildingLod';
import type { ParkLod } from './hybridLandmarks';
import type { ParkPlan } from './design';
import type { Landscape } from './landscape';
import { parkFrame } from './parkFrame';

export const parkStyles = {
  memorial: 'Memorial garden',
  parterre: 'Palace parterres',
  promenade: 'Rail promenade',
  pond: 'Maple pond',
  commons: 'Prairie playground',
} as const;
export type ParkStyle = keyof typeof parkStyles;

type Recipe = Pick<ParkPlan, 'centre' | 'colour' | 'path' | 'pathWidth' | 'trees' | 'benches'> & {
  landscape: Landscape;
};

// Metric design inputs, never prebuilt meshes. The plot is always owned by the zone.
const recipes: Record<ParkStyle, Recipe> = {
  memorial: {
    centre: 'obelisk',
    colour: '#d8c7aa',
    path: 'cross',
    pathWidth: 3,
    trees: 20,
    benches: 8,
    landscape: {
      outline: [100, 90, 100, 90, 100, 90, 100, 90],
      hedge: 'border',
      hedgeHeight: 42,
      treeForm: 'natural',
      palette: 'formal',
    },
  },
  parterre: {
    centre: 'fountain',
    colour: '#e5d3af',
    path: 'loop',
    pathWidth: 3,
    trees: 24,
    benches: 6,
    landscape: {
      outline: [100, 87, 78, 92, 100, 87, 78, 92],
      hedge: 'scroll',
      hedgeHeight: 58,
      treeForm: 'conical',
      palette: 'formal',
    },
  },
  promenade: {
    centre: 'pavilion',
    colour: '#bfab91',
    path: 'cross',
    pathWidth: 4,
    trees: 18,
    benches: 8,
    landscape: {
      outline: [100, 77, 94, 77, 100, 77, 94, 77],
      hedge: 'none',
      hedgeHeight: 38,
      treeForm: 'boxed',
      palette: 'meadow',
    },
  },
  pond: {
    centre: 'pond',
    colour: '#c3b499',
    path: 'curved',
    pathWidth: 2,
    trees: 23,
    benches: 6,
    landscape: {
      outline: [98, 64, 92, 49, 84, 71, 87, 54],
      hedge: 'none',
      hedgeHeight: 40,
      treeForm: 'natural',
      palette: 'woodland',
    },
  },
  commons: {
    centre: 'playground',
    colour: '#dac5a3',
    path: 'loop',
    pathWidth: 3,
    trees: 18,
    benches: 8,
    landscape: {
      outline: [80, 91, 65, 87, 98, 74, 97, 60],
      hedge: 'none',
      hedgeHeight: 42,
      treeForm: 'natural',
      palette: 'meadow',
    },
  },
};

export function composePark(base: ParkPlan, style: ParkStyle): ParkPlan {
  const recipe = recipes[style];
  return {
    ...base,
    ...recipe,
    landscape: { ...recipe.landscape, outline: [...recipe.landscape.outline] },
    hybrid7: style,
    name: parkStyles[style],
    beds: true,
  };
}

// Do not change detail for tiny camera movements at a threshold.
export function parkDetail(distance: number, previous: ParkLod): ParkLod {
  const target = Number(desiredGeneratedBuildingLodLevel(distance)) as ParkLod;
  if (target === previous) return previous;
  const stable = Number(
    desiredGeneratedBuildingLodLevel(distance * (target > previous ? 0.92 : 1.08)),
  ) as ParkLod;
  return stable === previous ? previous : target;
}

// Longitude and latitude are locally affine in the same tangent plane as parkFrame.
// Always start from the original vertices, including the optional closure point.
export function scaleBoundary(coords: number[][], factor: number) {
  const original = parkFrame(coords);
  if (typeof original === 'string') return original;
  if (!Number.isFinite(factor) || factor < 0.75 || factor > 1.25)
    return 'Choose a boundary size from 75% to 125%.';
  const [lon, lat] = original.center;
  const coordinates =
    factor === 1 ? coords : coords.map(([x, y]) => [lon + (x - lon) * factor, lat + (y - lat) * factor]);
  const frame = parkFrame(coordinates);
  if (typeof frame === 'string') return frame;
  return { coordinates, frame };
}
