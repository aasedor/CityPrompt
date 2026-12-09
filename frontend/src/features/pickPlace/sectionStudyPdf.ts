const POINTS_PER_MM = 72 / 25.4;
const MARGIN_POINTS = 8 * POINTS_PER_MM;
const pdfNumber = (value: number) => String(Number(value.toFixed(3)));

/** A single A3 page containing the same lossless image as the section PNG. */
export async function createSectionStudyPdf(image: Pick<ImageData, 'width' | 'height' | 'data'>, title: string) {
  const { width, height, data } = image;
  if (width < 1 || height < 1 || data.length !== width * height * 4) throw Error('The section image is unavailable.');
  const landscape = width > height;
  const pageWidth = (landscape ? 420 : 297) * POINTS_PER_MM;
  const pageHeight = (landscape ? 297 : 420) * POINTS_PER_MM;
  const scale = Math.min((pageWidth - 2 * MARGIN_POINTS) / width, (pageHeight - 2 * MARGIN_POINTS) / height);
  const placedHeight = height * scale;
  const rgb = new Uint8Array(width * height * 3);
  for (let source = 0, pixel = 0; source < data.length; source += 4, pixel += 3) {
    const alpha = data[source + 3] / 255;
    rgb[pixel] = Math.round(255 + (data[source] - 255) * alpha);
    rgb[pixel + 1] = Math.round(255 + (data[source + 1] - 255) * alpha);
    rgb[pixel + 2] = Math.round(255 + (data[source + 2] - 255) * alpha);
  }
  const compressed = await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const transform = [width * scale, 0, 0, placedHeight, MARGIN_POINTS, pageHeight - MARGIN_POINTS - placedHeight];
  const drawing = 'q\n' + transform.map(pdfNumber).join(' ') + ' cm\n/Sheet Do\nQ\n';
  let titleHex = 'FEFF';
  for (let i = 0; i < title.length; i++) titleHex += title.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();

  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  function append(part: string | ArrayBuffer) {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.byteLength;
  }
  function writeObject(id: number, contents: Array<string | ArrayBuffer>) {
    offsets.push(length);
    append(id + ' 0 obj\n');
    for (const content of contents) append(content);
    append('\nendobj\n');
  }

  append('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  writeObject(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  writeObject(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);
  writeObject(3, [
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pdfNumber(pageWidth) + ' ' + pdfNumber(pageHeight) + ']',
    ' /Resources << /XObject << /Sheet 4 0 R >> >> /Contents 5 0 R >>',
  ]);
  writeObject(4, [
    '<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height,
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ' + compressed.byteLength + ' >>\nstream\n',
    compressed, '\nendstream',
  ]);
  writeObject(5, ['<< /Length ' + drawing.length + ' >>\nstream\n', drawing, 'endstream']);
  writeObject(6, ['<< /Title <' + titleHex + '> /Creator (City Prompt) >>']);

  const xrefAt = length;
  append('xref\n0 7\n0000000000 65535 f \n');
  for (const offset of offsets) append(String(offset).padStart(10, '0') + ' 00000 n \n');
  append('trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n' + xrefAt + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}
