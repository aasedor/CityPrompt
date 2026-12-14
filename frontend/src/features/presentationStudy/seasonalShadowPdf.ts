import { downloadBlob } from '@/utils/downloadDataImage';
import { createImageSheetPdf } from '@/utils/imageSheetPdf';
import { sameCamera } from './sameCamera';
import { SHADOW_SEASONS, SHADOW_SHEET_HOURS } from './solarPosition';
import { minuteLabel, type ShadowStudyFrame } from './shadowStudySettings';

const INK = '#14283b';
const MUTED = '#506579';
const WIDTH = 2400;
const HEIGHT = Math.round(WIDTH * 297 / 420);
const MARGIN = 60;
const BOUNDARY = '#f4c847';

function drawPlanNorth(context: CanvasRenderingContext2D, angle: number) {
  context.save();
  context.translate(WIDTH - MARGIN - 58, 120);
  context.fillStyle = INK;
  context.font = 'bold 25px system-ui';
  context.textAlign = 'center';
  context.fillText('N', 0, -40);
  context.rotate(angle);
  context.beginPath();
  context.moveTo(0, -30);
  context.lineTo(-13, 9);
  context.lineTo(0, 2);
  context.lineTo(13, 9);
  context.closePath();
  context.fill();
  context.restore();
}

function drawOutline(
  context: CanvasRenderingContext2D, boundary: NonNullable<ShadowStudyFrame['diagram']>['outline'],
  x: number, y: number, width: number, height: number,
) {
  if (boundary.length < 3) return;
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  context.beginPath();
  boundary.forEach(([u, v], index) => {
    if (index === 0) context.moveTo(x + u * width, y + v * height);
    else context.lineTo(x + u * width, y + v * height);
  });
  context.closePath();
  context.lineWidth = 4.5;
  context.strokeStyle = '#17283b';
  context.stroke();
  context.lineWidth = 2.5;
  context.strokeStyle = BOUNDARY;
  context.setLineDash([9, 6]);
  context.stroke();
  context.restore();
}

function drawScale(context: CanvasRenderingContext2D, metresPerPixel: number, fit: number) {
  const pixelsPerMetre = fit / metresPerPixel;
  const metres = [500, 200, 100, 50, 20, 10, 5].find(value => value * pixelsPerMetre <= 170);
  if (!metres) return;
  const length = metres * pixelsPerMetre;
  if (length < 30) return;
  const x = WIDTH - MARGIN - 145 - length, y = 151;
  context.fillStyle = INK;
  context.fillRect(x, y, length / 2, 6);
  context.strokeStyle = INK;
  context.lineWidth = 2;
  context.strokeRect(x + length / 2, y, length / 2, 6);
  context.font = '19px system-ui';
  context.textAlign = 'left';
  context.fillText('Approx. scale at site', x, y - 15);
  context.fillText('0', x, y + 32);
  context.textAlign = 'right';
  context.fillText(metres + ' m', x + length, y + 32);
  context.textAlign = 'left';
}

export async function downloadSeasonalShadowPdf(
  frames: readonly ShadowStudyFrame[],
  dates: readonly string[],
  projectName: string,
  groundLabel: string | undefined,
  signal: AbortSignal,
) {
  const hours = SHADOW_SHEET_HOURS;
  const first = frames[0];
  if (!first || dates.length !== SHADOW_SEASONS.length || frames.length !== dates.length * hours.length
    || frames.some(frame => frame.width !== first.width || frame.height !== first.height || !sameCamera(first.camera, frame.camera))) {
    throw new Error('The seasonal sheet needs every date and time from the same camera.');
  }
  const images = await Promise.all(frames.map(async frame => {
    const image = new Image();
    image.src = frame.imageUrl;
    await image.decode();
    return image;
  }));
  signal.throwIfAborted();

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not prepare the seasonal sheet.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = '#1b6555';
  context.fillRect(MARGIN, 58, 96, 8);
  context.font = 'bold 56px system-ui';
  context.fillStyle = INK;
  context.fillText('Seasonal shadow study', MARGIN, 128, WIDTH - 2 * MARGIN - 130);
  context.font = '29px system-ui';
  context.fillText(projectName, MARGIN, 176, WIDTH - 2 * MARGIN - 130);
  context.fillStyle = MUTED;
  context.font = '23px system-ui';
  context.fillText('Alberta Time · Same camera in every panel', MARGIN, 214);
  if (first.diagram?.northRadians !== undefined) drawPlanNorth(context, first.diagram.northRadians);

  const left = MARGIN + 156;
  const gap = 16;
  const cellWidth = (WIDTH - MARGIN - left - gap * (hours.length - 1)) / hours.length;
  const firstRow = 283, lastRow = HEIGHT - 148;
  const cellHeight = (lastRow - firstRow - gap * (dates.length - 1)) / dates.length;
  const metresPerPixel = first.diagram?.metresPerPixel;
  if (metresPerPixel) drawScale(context, metresPerPixel, Math.min(cellWidth / first.width, cellHeight / first.height));
  context.font = 'bold 27px system-ui';
  context.fillStyle = INK;
  hours.forEach((hour, column) => context.fillText(minuteLabel(hour * 60), left + column * (cellWidth + gap) + 3, 260));
  dates.forEach((date, row) => {
    const y = firstRow + row * (cellHeight + gap);
    context.fillStyle = INK;
    context.font = 'bold 28px system-ui';
    context.fillText(SHADOW_SEASONS[row][0], MARGIN, y + 33);
    context.fillStyle = MUTED;
    context.font = '23px system-ui';
    context.fillText(date.slice(0, 4), MARGIN, y + 64);
    hours.forEach((_, column) => {
      const x = left + column * (cellWidth + gap);
      const image = images[row * hours.length + column];
      const scale = Math.min(cellWidth / image.naturalWidth, cellHeight / image.naturalHeight);
      const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
      context.fillStyle = '#f4f6f7';
      context.fillRect(x, y, cellWidth, cellHeight);
      const imageX = x + (cellWidth - w) / 2, imageY = y + (cellHeight - h) / 2;
      context.drawImage(image, imageX, imageY, w, h);
      if (first.diagram) drawOutline(context, first.diagram.outline, imageX, imageY, w, h);
    });
  });

  const footer = HEIGHT - 102;
  context.fillStyle = '#c5ced3';
  context.fillRect(MARGIN, footer - 18, WIDTH - 2 * MARGIN, 2);
  context.fillStyle = INK;
  context.font = 'bold 25px system-ui';
  context.fillText('Shadows from your design only', MARGIN, footer + 20);
  context.fillStyle = '#626f9b';
  context.fillRect(MARGIN, footer + 43, 30, 17);
  context.fillStyle = MUTED;
  context.font = '21px system-ui';
  context.fillText('Dark overlay shows shadow from the proposal', MARGIN + 42, footer + 59);
  if (first.diagram && first.diagram.outline.length >= 3) {
    context.fillStyle = BOUNDARY;
    context.fillRect(MARGIN + 510, footer + 49, 28, 4);
    context.fillStyle = MUTED;
    context.fillText('Study boundary', MARGIN + 550, footer + 59);
  }
  context.textAlign = 'right';
  context.fillText(groundLabel ?? 'Ground at the design datum', WIDTH - MARGIN, footer + 20, WIDTH * 0.52);
  context.fillText(groundLabel?.includes('NRCan')
    ? 'Google 3D map context · NRCan terrain, Open Government Licence – Canada · CityPrompt'
    : 'Google 3D map context · CityPrompt', WIDTH - MARGIN, footer + 59);
  signal.throwIfAborted();
  const pdf = await createImageSheetPdf(context.getImageData(0, 0, WIDTH, HEIGHT), projectName + ' | Seasonal shadow study');
  signal.throwIfAborted();
  downloadBlob(pdf, 'seasonal-shadow-study-' + dates[0].slice(0, 4) + '.pdf');
}
