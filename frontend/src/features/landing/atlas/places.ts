import { lens, project, rad, type Camera } from './sphere';

type Place = Camera & {
  name: string;
  description: string;
  source: string;
  href: string;
  // Click areas on the reviewed 1060 by 510 perspective, independent of viewport.
  area?: number[][];
  radius?: number;
};
export const overviewCamera = { yaw: 232, pitch: -34, fov: 104 };

export const places: Place[] = [
  {
    name: 'The Confluence',
    yaw: 229,
    pitch: -50,
    fov: 75,
    description:
      'The paths, gathering spaces and performance lawn are an interpretation based on The Confluence Site Concept Plan.',
    source: 'The Confluence Site Concept Plan',
    href: 'https://www.theconfluence.ca/siteconcept',
    area: [
      [226, 486],
      [289, 419],
      [407, 341],
      [526, 249],
      [622, 274],
      [778, 384],
      [730, 510],
      [246, 510],
    ],
  },
  {
    name: 'East Village',
    yaw: 270,
    pitch: -22,
    fov: 76,
    description:
      'The East Village Master Plan connects new homes and shops to the Bow River through public squares and pedestrian routes.',
    source: 'CMLC · East Village Master Plan',
    href: 'https://www.calgarymlc.ca/projects/east-village-master-plan',
    area: [
      [557, 236],
      [618, 178],
      [692, 146],
      [806, 43],
      [991, 71],
      [1059, 202],
      [1059, 385],
      [805, 384],
      [689, 327],
    ],
  },
  {
    name: 'Elbow crossing',
    yaw: 174,
    pitch: -32,
    fov: 65,
    description:
      'The orange bridge illustrates a possible Elbow River crossing inspired by Alberta’s Passenger Rail Master Plan. The design and route are conceptual.',
    source: 'Alberta · Passenger Rail Master Plan',
    href: 'https://www.alberta.ca/passenger-rail',
    area: [
      [0, 413],
      [70, 347],
      [205, 324],
      [248, 335],
      [212, 365],
      [20, 438],
      [0, 438],
    ],
  },
  {
    name: 'Grand Central',
    yaw: 237,
    pitch: -20,
    fov: 53,
    description:
      'This station is an interpretation of how regional rail could connect with local transit under Alberta’s Passenger Rail Master Plan. The platform layout is illustrative.',
    source: 'Alberta · Passenger Rail Master Plan',
    href: 'https://www.alberta.ca/passenger-rail',
    area: [
      [462, 211],
      [523, 177],
      [531, 150],
      [607, 167],
      [658, 144],
      [673, 155],
      [579, 218],
      [503, 234],
    ],
  },
  {
    name: 'Rivers District',
    yaw: 211,
    pitch: -24,
    fov: 62,
    description:
      'The blocks north of the arena explore how new homes, shops and pedestrian routes could link the entertainment district to the railway.',
    source: 'CMLC · Rivers District Master Plan',
    href: 'https://www.calgarymlc.ca/projects/rivers-district-master-plan',
    area: [
      [210, 276],
      [275, 231],
      [357, 163],
      [434, 154],
      [464, 97],
      [493, 58],
      [554, 60],
      [531, 160],
      [477, 208],
      [233, 319],
    ],
  },
  {
    name: 'Scotia Place',
    yaw: 218.5,
    pitch: -15.2,
    fov: 48,
    description:
      'Calgary’s new event centre sits east of the BMO Centre in the Culture + Entertainment District. This is an illustrative view of the arena.',
    source: 'City of Calgary · Scotia Place',
    href: 'https://www.calgary.ca/major-projects/scotia-place.html',
    area: [
      [397, 123],
      [431, 114],
      [461, 122],
      [459, 143],
      [423, 152],
      [391, 141],
    ],
  },
  {
    name: 'Stampede Park',
    yaw: 212,
    pitch: -12,
    fov: 58,
    description:
      'The stage and outdoor spaces show how Stampede Park could host concerts and festivals throughout the year.',
    source: 'Calgary Stampede Master Plan',
    href: 'https://corporate.calgarystampede.com/master-plan',
    area: [
      [216, 83],
      [263, 67],
      [401, 65],
      [473, 88],
      [473, 114],
      [404, 118],
      [386, 147],
      [312, 135],
      [240, 118],
    ],
  },
  {
    name: 'St. Patrick’s Island',
    yaw: 341,
    pitch: -56,
    fov: 89,
    radius: 22,
    description:
      'The island park connects East Village and the north bank with trails and places to reach the river.',
    source: 'CMLC · St. Patrick’s Island project',
    href: 'https://www.calgarymlc.ca/projects/st-patricks-island',
  },
  {
    name: 'Downstream',
    yaw: 105,
    pitch: -14,
    fov: 74,
    radius: 15,
    description:
      'Look east along the Bow. The city’s river access strategy explains how people can get to the water along Calgary’s rivers.',
    source: 'City of Calgary · River Access Strategy (PDF)',
    href: 'https://www.calgary.ca/content/dam/www/programs-services/parks-recreation/parks/activities/calgary-river-access-strategy.pdf',
  },
];

function contains(poly: number[][], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i],
      [c, d] = poly[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
  }
  return inside;
}

// Invert the live camera ray, then project onto the frame in which sites were traced.
// Panning and zooming move the selectable areas with the panorama, including across north.
export function placeAt(view: Camera, x: number, y: number, aspect: number): Place | undefined {
  const [sx, sy] = lens(view.fov, aspect, 1);
  const u = (2 * x - 1) * sx,
    v = (1 - 2 * y) * sy,
    p = view.pitch * rad;
  const forward = Math.cos(p) - v * Math.sin(p),
    up = Math.sin(p) + v * Math.cos(p);
  const yaw = view.yaw + Math.atan2(u, forward) / rad;
  const pitch = Math.atan2(up, Math.hypot(u, forward)) / rad;
  const pt = project(
    { yaw: 232, pitch: -32, fov: 104 },
    yaw,
    pitch,
    Math.tan(52 * rad) / Math.tan(31.5 * rad),
  );
  const matches = places.filter((site) => {
    if (site.area) return pt && contains(site.area, pt.x * 1060, pt.y * 510);
    const dot =
      Math.sin(pitch * rad) * Math.sin(site.pitch * rad) +
      Math.cos(pitch * rad) * Math.cos(site.pitch * rad) * Math.cos((yaw - site.yaw) * rad);
    return dot > Math.cos((site.radius ?? 0) * rad);
  });
  if (matches.length < 2) return matches[0];
  return matches.reduce((best, cur) =>
    Math.hypot(cur.yaw - yaw, cur.pitch - pitch) < Math.hypot(best.yaw - yaw, best.pitch - pitch)
      ? cur
      : best,
  );
}
