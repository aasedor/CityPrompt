import { downloadDataImage } from '@/utils/downloadDataImage';

export interface CaptionedFrame {
  imageUrl: string;
  label: string;
}

/** Compose the visible framing with a caption below each cell. */
export async function downloadStudyPng(frames: readonly CaptionedFrame[], filename: string) {
  const images = await Promise.all(frames.map(async frame => {
    const image = new Image();
    image.src = frame.imageUrl;
    await image.decode();
    return image;
  }));
  const columns = Math.min(2, images.length);
  const width = images[0].naturalWidth;
  const height = images[0].naturalHeight;
  const footer = 34;
  const canvas = document.createElement('canvas');
  canvas.width = columns * width;
  canvas.height = Math.ceil(images.length / columns) * (height + footer);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not prepare the PNG.');
  context.fillStyle = '#0f172a';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = '16px system-ui';
  context.fillStyle = '#fff';
  images.forEach((image, index) => {
    const x = (index % columns) * width;
    const y = Math.floor(index / columns) * (height + footer);
    context.drawImage(image, x, y, width, height);
    context.fillText(frames[index].label, x + 12, y + height + 22, width - 24);
  });
  downloadDataImage(canvas.toDataURL('image/png'), filename);
}
