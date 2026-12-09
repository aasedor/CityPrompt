import type { ExportShape } from './projectExport';
import { localProjector } from './projection';

const PAPER_SIZES = [
  ['A4', 210, 297],
  ['A3', 297, 420],
  ['A2', 420, 594],
  ['A1', 594, 841],
  ['A0', 841, 1189],
] as const;

const MARGIN_MM = 12;
const DRAWING_TOP_MM = 24;
const DRAWING_BOTTOM_MM = 34;

export const PLAN_DRAWING_STYLE = {
  ringStrokeMm: 0.4,
  boundaryStrokeMm: 0.5,
  lineStrokeMm: 0.3,
  lineDashMm: [1.5, 1],
  labelSizeMm: 3,
  titleSizeMm: 5,
  annotationSizeMm: 3,
  scaleBarHeightMm: 1.2,
  northArrowHalfWidthMm: 2.25,
  northArrowHeightMm: 12,
  northArrowNotchMm: 9,
} as const;

type PlanPoint = [number, number];
type PlanShape = Pick<ExportShape, 'layer' | 'kind'> & { points: PlanPoint[] };
type PlanText = { x: number; y: number };
type PlanLabel = PlanText & { text: string };

export interface ProjectPlanLayout {
  paperSize: typeof PAPER_SIZES[number][0];
  widthMm: number;
  heightMm: number;
  scale: number;
  shapes: PlanShape[];
  labels: PlanLabel[];
  title: PlanText;
  scaleBar: PlanText & { widthMm: number; metres: number; textY: number; captionX: number };
  northArrow: PlanText & { textY: number };
}

function resolveSheet(drawWidth: number, drawHeight: number, scale: number) {
  const fits = (width: number, height: number) => (
    drawWidth <= width - 2 * MARGIN_MM && drawHeight <= height - DRAWING_TOP_MM - DRAWING_BOTTOM_MM
  );
  for (const [paperSize, short, long] of PAPER_SIZES) {
    const [widthMm, heightMm] = drawWidth >= drawHeight ? [long, short] : [short, long];
    if (fits(widthMm, heightMm)) return { paperSize, widthMm, heightMm };
    if (fits(heightMm, widthMm)) return { paperSize, widthMm: heightMm, heightMm: widthMm };
  }
  throw new Error('The plan exceeds A0 at 1:' + scale + '. Choose a scale with a larger denominator.');
}

/** Plot local grid metres in millimetres at 1:chosenScale. The top-left
 * paper origin and north-up placement are shared by the SVG and PDF. */
export function resolveProjectPlanLayout(
  shapes: readonly ExportShape[],
  origin: [number, number],
  chosenScale: number,
): ProjectPlanLayout {
  if (!Number.isSafeInteger(chosenScale) || chosenScale < 1) {
    throw new Error('The plan scale denominator must be a positive integer.');
  }

  const plotFactor = 1000 / chosenScale;
  const project = localProjector(origin);
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  const projected: Array<PlanShape & { label?: string }> = [];
  for (const { layer, kind, points, label } of shapes) {
    if (points.length < (kind === 'ring' ? 3 : 2)) continue;
    const xy = points.map(project);
    for (const [x, y] of xy) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error('A plan point falls outside the local map projection.');
      }
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
    projected.push({ layer, kind, points: xy, label });
  }

  const drawWidth = projected.length ? (east - west) * plotFactor : 0;
  const drawHeight = projected.length ? (north - south) * plotFactor : 0;
  const { paperSize, widthMm, heightMm } = resolveSheet(drawWidth, drawHeight, chosenScale);
  const mapLeft = (widthMm - drawWidth) / 2;
  const mapTop = DRAWING_TOP_MM + (heightMm - DRAWING_TOP_MM - DRAWING_BOTTOM_MM - drawHeight) / 2;
  const labels: PlanLabel[] = [];
  const plottedShapes = projected.map(({ layer, kind, points, label }) => {
    const plotted = points.map<PlanPoint>(([x, y]) => [
      mapLeft + (x - west) * plotFactor,
      mapTop + (north - y) * plotFactor,
    ]);
    const text = label?.replace(/\s+/g, ' ').trim().normalize('NFC');
    if (kind === 'ring' && text) {
      const [x, y] = plotted.reduce(([sumX, sumY], [x, y]) => [
        sumX + x / plotted.length,
        sumY + y / plotted.length,
      ], [0, 0]);
      labels.push({ text, x, y });
    }
    return { layer, kind, points: plotted };
  });

  const targetMetres = 42 / plotFactor;
  const base = 10 ** Math.floor(Math.log10(targetMetres));
  const step = [5, 2, 1].find(value => value * base <= targetMetres) ?? 1;
  const metres = Number((step * base).toPrecision(2));
  return {
    paperSize,
    widthMm,
    heightMm,
    scale: chosenScale,
    shapes: plottedShapes,
    labels,
    title: { x: MARGIN_MM, y: 15 },
    scaleBar: {
      x: MARGIN_MM, y: heightMm - 18, widthMm: metres * plotFactor,
      metres, textY: heightMm - 10, captionX: MARGIN_MM + 64,
    },
    northArrow: { x: widthMm - 16, y: heightMm - 27, textY: heightMm - 10 },
  };
}
