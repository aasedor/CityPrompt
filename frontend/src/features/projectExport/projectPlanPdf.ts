import type { ExportLayer } from './projectExport';
import { PLAN_DRAWING_STYLE as STYLE, type ProjectPlanLayout } from './projectPlanLayout';

const POINTS_PER_MM = 72 / 25.4;
const ANNOTATIONS = 'SCALE_AND_NORTH';
const WIN_ANSI_EXTRA = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
// Standard Helvetica widths for WinAnsi codes 32–255, in thousandths of an em.
const HELVETICA_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 0,
  556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0,
  0, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 667,
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
];

const pdfNumber = (value: number) => String(Number(value.toFixed(4)));
const points = (millimetres: number) => pdfNumber(millimetres * POINTS_PER_MM);
const hex = (code: number, places: number) => code.toString(16).padStart(places, '0').toUpperCase();

function unicodeHex(value: string): string {
  let encoded = 'FEFF';
  for (let i = 0; i < value.length; i++) encoded += hex(value.charCodeAt(i), 4);
  return encoded;
}

function winAnsiCode(character: string): number | undefined {
  const code = character.charCodeAt(0);
  if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) return code;
  const extra = WIN_ANSI_EXTRA.indexOf(character);
  if (extra >= 0 && code !== 0) return extra + 128;
}

function encodeText(value: string) {
  let glyphs = '';
  let ems = 0;
  let hasFallback = false;
  for (const character of value) {
    const code = winAnsiCode(character);
    hasFallback ||= code === undefined;
    const glyph = code ?? winAnsiCode(character.normalize('NFD')[0]) ?? 63;
    glyphs += hex(glyph, 2);
    ems += HELVETICA_WIDTHS[glyph - 32] / 1000;
  }
  return { glyphs, ems, hasFallback };
}

function pdfRgb(cssHex: string): string {
  return [1, 3, 5].map(index => pdfNumber(parseInt(cssHex.slice(index, index + 2), 16) / 255)).join(' ');
}

function assemblePdf(objects: string[]): Uint8Array {
  // The document is ASCII, including hex strings for text, so length is a byte count.
  const parts = ['%PDF-1.6\n% CityPrompt vector plan\n'];
  const offsets: string[] = [];
  let size = parts[0].length;
  objects.forEach((contents, index) => {
    const object = (index + 1) + ' 0 obj\n' + contents + '\nendobj\n';
    offsets.push(String(size).padStart(10, '0') + ' 00000 n \n');
    parts.push(object);
    size += object.length;
  });
  parts.push(
    'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n',
    ...offsets,
    'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R /Info 6 0 R >>\nstartxref\n' + size + '\n%%EOF\n',
  );
  return new TextEncoder().encode(parts.join(''));
}

/** Layered, one-page plan PDF. Paths and labels are standard PDF drawing
 * operators; optional content groups use the same names as the DXF layers. */
export function writeProjectPlanPdf(
  layout: ProjectPlanLayout,
  title: string,
  palette: Readonly<Record<ExportLayer, { svg: string }>>,
): Uint8Array {
  const layers = Object.keys(palette) as ExportLayer[];
  const layerNames = [...layers, ANNOTATIONS] as const;
  const xy = (x: number, y: number) => points(x) + ' ' + points(layout.heightMm - y);

  function text(value: string, x: number, y: number, size: number, centered = false) {
    if (!value) return '';
    const { glyphs, ems, hasFallback } = encodeText(value);
    const padding = 4;
    const width = ems * size;
    const available = layout.widthMm - 2 * padding;
    const fontScale = width > available ? available / width : 1;
    const plottedWidth = width * fontScale;
    const left = Math.min(layout.widthMm - padding - plottedWidth, Math.max(padding, centered ? x - plottedWidth / 2 : x));
    const draw = 'BT /F1 ' + points(size) + ' Tf ' + pdfNumber(100 * fontScale) + ' Tz 1 0 0 1 '
      + xy(left, y) + ' Tm <' + glyphs + '> Tj ET';
    return hasFallback ? '/Span << /ActualText <' + unicodeHex(value) + '> >> BDC\n' + draw + '\nEMC' : draw;
  }

  function layer(name: typeof layerNames[number], body: string[]) {
    return ['/OC /' + name + ' BDC', 'q', ...body, 'Q', 'EMC'].join('\n');
  }

  const drawing: string[] = [];
  for (const name of layers) {
    const rgb = pdfRgb(palette[name].svg);
    if (name === 'LABELS') {
      if (layout.labels.length) {
        drawing.push(layer(name, [
          rgb + ' rg',
          ...layout.labels.map(label => text(label.text, label.x, label.y, STYLE.labelSizeMm, true)),
        ]));
      }
      continue;
    }
    const paths = layout.shapes.filter(shape => shape.layer === name).map(shape => {
      const closed = shape.kind === 'ring';
      const width = closed ? (name === 'SITE_BOUNDARY' ? STYLE.boundaryStrokeMm : STYLE.ringStrokeMm) : STYLE.lineStrokeMm;
      const dash = closed ? '[] 0 d' : '[' + STYLE.lineDashMm.map(points).join(' ') + '] 0 d';
      return [
        points(width) + ' w',
        dash,
        ...shape.points.map(([x, y], index) => xy(x, y) + (index ? ' l' : ' m')),
        closed ? 'h S' : 'S',
      ].join('\n');
    });
    if (paths.length) drawing.push(layer(name, [rgb + ' RG', '1 J 1 j', ...paths]));
  }

  const { scaleBar, northArrow } = layout;
  const endOfBar = scaleBar.x + scaleBar.widthMm;
  const arrowBase = northArrow.y + STYLE.northArrowHeightMm;
  const arrowHalfWidth = STYLE.northArrowHalfWidthMm;
  const cleanTitle = title.replace(/\s+/g, ' ').trim().normalize('NFC');
  drawing.push(layer(ANNOTATIONS, [
    pdfRgb(palette.LABELS.svg) + ' rg',
    text(cleanTitle, layout.title.x, layout.title.y, STYLE.titleSizeMm),
    xy(scaleBar.x, scaleBar.y + STYLE.scaleBarHeightMm) + ' '
      + points(scaleBar.widthMm) + ' ' + points(STYLE.scaleBarHeightMm) + ' re f',
    text('0', scaleBar.x, scaleBar.textY, STYLE.annotationSizeMm),
    text(scaleBar.metres + ' m', endOfBar, scaleBar.textY, STYLE.annotationSizeMm, true),
    text('1:' + layout.scale, scaleBar.captionX, scaleBar.textY, STYLE.annotationSizeMm),
    xy(northArrow.x, northArrow.y) + ' m',
    xy(northArrow.x - arrowHalfWidth, arrowBase) + ' l',
    xy(northArrow.x, northArrow.y + STYLE.northArrowNotchMm) + ' l',
    xy(northArrow.x + arrowHalfWidth, arrowBase) + ' l h f',
    text('N', northArrow.x, northArrow.textY, STYLE.annotationSizeMm, true),
  ]));

  const stream = drawing.join('\n') + '\n';
  const layerRefs = layerNames.map((_, index) => (index + 7) + ' 0 R');
  const layerOrder = '[' + layerRefs.join(' ') + ']';
  const layerResources = layerNames.map((name, index) => '/' + name + ' ' + layerRefs[index]).join(' ');
  return assemblePdf([
    '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> /PageMode /UseOC'
      + ' /OCProperties << /OCGs ' + layerOrder + ' /D << /BaseState /ON /Order ' + layerOrder + ' >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + points(layout.widthMm) + ' ' + points(layout.heightMm)
      + '] /Resources << /Font << /F1 4 0 R >> /Properties << ' + layerResources + ' >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
    '<< /Title <' + unicodeHex(title) + '> /Creator (CityPrompt) >>',
    ...layerNames.map(name => '<< /Type /OCG /Name (' + name + ') >>'),
  ]);
}
