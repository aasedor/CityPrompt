import { crossWidth, sectionDetails } from './sectionDetailCatalogue';
import type { SectionBand } from './customStreetSection';

export const aspenStages = {
  young: { asset: 'aspen-young', width: 2, height: 5 },
  // City of Calgary, Top Tree Species for Calgary, Populus tremuloides.
  mature: { asset: 'aspen-mature', width: 9, height: 15 },
} as const;
export type AspenStage = keyof typeof aspenStages;

export function sectionFrame(bands: SectionBand[], rightOfWay: number, stage: AspenStage) {
  const tree = aspenStages[stage];
  let station = 0;
  let left = 0;
  let right = rightOfWay;
  let top = 5.4;
  for (const band of bands) {
    const centre = station + band.width / 2;
    if (band.figureId) {
      const spread=crossWidth(band.figureId);
      top=Math.max(top,sectionDetails.get(band.figureId)!.dimensions[2]+.55);
      left=Math.min(left,centre-spread/2-.15);
      right=Math.max(right,centre+spread/2+.15);
    } else if (band.type === 'boulevard' && !band.hideFigure) {
      left = Math.min(left, centre - tree.width / 2 - .15);
      right = Math.max(right, centre + tree.width / 2 + .15);
      top = Math.max(top, tree.height + .4);
    }
    for (const detail of band.details ?? []) top=Math.max(top,sectionDetails.get(detail.id)!.dimensions[2]+.55);
    station += band.width;
  }
  const span = Math.max(8, Math.max(station, right) - left);
  return { left, span, top, height: top + .7 };
}
