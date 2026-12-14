// Average a small patch rather than matching a single mortar joint or JPEG artefact.
export function samplePatch(image: HTMLImageElement, u: number, v: number): string | null {
  if (!image.naturalWidth || !image.naturalHeight) return null;
  const canvas = document.createElement('canvas');
  const side = Math.min(15, image.naturalWidth, image.naturalHeight);
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const start = (fraction: number, extent: number) =>
    Math.max(0, Math.min(extent - side, Math.round(fraction * extent - side / 2)));
  ctx.drawImage(
    image,
    start(u, image.naturalWidth),
    start(v, image.naturalHeight),
    side,
    side,
    0,
    0,
    side,
    side,
  );
  const data = ctx.getImageData(0, 0, side, side).data;
  const sums = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 190) continue;
    count++;
    for (let channel = 0; channel < 3; channel++) sums[channel] += data[i + channel];
  }
  return count
    ? '#' +
        sums
          .map((value) =>
            Math.round(value / count)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
    : null;
}

// Only colour samples leave the decoder. Do not persist personal photos or EXIF.
export async function referenceColours(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error('Choose JPG, PNG or WebP photos up to 5 MB each.');
  const image = await createImageBitmap(file, { resizeWidth: 80, resizeHeight: 80 });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 80;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Unable to read the photo.');
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(10, 10, 60, 60).data;
    const bins = new Map<number, { count: number; sums: number[] }>();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 190) continue;
      const key = (data[i] >> 5) * 64 + (data[i + 1] >> 5) * 8 + (data[i + 2] >> 5);
      const bin = bins.get(key) ?? { count: 0, sums: [0, 0, 0] };
      bin.count++;
      for (let j = 0; j < 3; j++) bin.sums[j] += data[i + j];
      bins.set(key, bin);
    }
    return [...bins.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map(
        (b) =>
          '#' +
          b.sums
            .map((n) =>
              Math.round(n / b.count)
                .toString(16)
                .padStart(2, '0'),
            )
            .join(''),
      );
  } finally {
    image.close();
  }
}
