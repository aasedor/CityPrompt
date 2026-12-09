import { describe, expect, it } from 'vitest';
import { EXPORT_LAYERS, type ExportShape } from './projectExport';
import { resolveProjectPlanLayout } from './projectPlanLayout';
import { writeProjectPlanPdf } from './projectPlanPdf';

const ORIGIN: [number, number] = [-114.071, 50.958];
const LINE: ExportShape = {
  layer: 'STREET_CENTRELINES',
  kind: 'line',
  points: [ORIGIN, [-114.072, 50.958]],
  properties: {},
};
const RING: ExportShape = {
  layer: 'BUILDINGS',
  kind: 'ring',
  points: [ORIGIN, [-114.0713, 50.958], [-114.0713, 50.9582], [-114.071, 50.9582]],
  label: 'Café (A) – West',
  properties: {},
};
// Distance between LINE's endpoints, independently projected to Calgary 3TM with PROJ.
const STREET_LENGTH_METRES = 70.25402995;

describe('physical plan layout', () => {
  it.each([500, 1000, 2000])('places geometry and a metric scale bar at 1:%i', scale => {
    const layout = resolveProjectPlanLayout([LINE, RING], ORIGIN, scale);
    const [[x1, y1], [x2, y2]] = layout.shapes[0].points;
    expect(Math.hypot(x2 - x1, y2 - y1)).toBeCloseTo(STREET_LENGTH_METRES * 1000 / scale, 6);
    expect(layout.scaleBar.widthMm).toBeCloseTo(layout.scaleBar.metres * 1000 / scale, 8);
    const ring = layout.shapes[1].points;
    expect(layout.labels[0]).toEqual({
      text: RING.label,
      x: ring.reduce((sum, [x]) => sum + x / ring.length, 0),
      y: ring.reduce((sum, [, y]) => sum + y / ring.length, 0),
    });
    expect(ring[2][1]).toBeLessThan(ring[1][1]);
  });

  it('uses portrait when a tall drawing needs that orientation to retain its scale', () => {
    const tall = { ...LINE, points: [ORIGIN, [-114.071, 50.961]] };
    expect(resolveProjectPlanLayout([tall], ORIGIN, 1000)).toMatchObject({
      paperSize: 'A3', widthMm: 297, heightMm: 420,
    });
  });

  it('reports an overlarge sheet and an invalid scale without rescaling', () => {
    const giant = { ...LINE, points: [ORIGIN, [-114.071, 50.99]] };
    expect(() => resolveProjectPlanLayout([giant], ORIGIN, 500)).toThrow(/exceeds A0 at 1:500/i);
    expect(() => resolveProjectPlanLayout([LINE], ORIGIN, 0)).toThrow(/positive integer/i);
  });
});

describe('vector plan PDF', () => {
  it('uses true paper dimensions, vector paths, editable text and named PDF layers', () => {
    const layout = resolveProjectPlanLayout([LINE, RING], ORIGIN, 1000);
    const bytes = writeProjectPlanPdf(layout, 'Anderson test', EXPORT_LAYERS);
    const decoder = new TextDecoder();
    const pdf = decoder.decode(bytes);
    expect(pdf).toMatch(/^%PDF-1\.6/);
    expect(pdf).toContain('/PrintScaling /None');
    const media = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf);
    expect(Number(media?.[1]) * 25.4 / 72).toBeCloseTo(layout.widthMm, 3);
    expect(Number(media?.[2]) * 25.4 / 72).toBeCloseTo(layout.heightMm, 3);
    for (const layer of [...Object.keys(EXPORT_LAYERS), 'SCALE_AND_NORTH']) {
      expect(pdf).toContain('/Type /OCG /Name (' + layer + ')');
    }
    const lineLayer = /\/OC \/STREET_CENTRELINES BDC([\s\S]+?)EMC/.exec(pdf)?.[1];
    const line = /([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l/.exec(lineLayer ?? '');
    expect(Math.hypot(Number(line?.[1]) - Number(line?.[3]), Number(line?.[2]) - Number(line?.[4])) * 25.4 / 72)
      .toBeCloseTo(STREET_LENGTH_METRES, 3);
    expect(pdf).toMatch(/\/OC \/BUILDINGS BDC[\s\S]+?h S/);
    expect(pdf).toMatch(/\/OC \/LABELS BDC[\s\S]+?<436166E92028412920962057657374> Tj/);
    expect(pdf).toContain('313A31303030'); // The printed 1:1000 scale.
    expect(pdf).not.toContain('/Subtype /Image');
    const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(decoder.decode(bytes.slice(xref, xref + 4))).toBe('xref');
    const entries = pdf.slice(xref).split('\n').filter(row => /^\d{10} 00000 n /.test(row));
    entries.forEach((row, index) => {
      const offset = Number(row.slice(0, 10));
      expect(decoder.decode(bytes.slice(offset, offset + 16))).toMatch(new RegExp('^' + (index + 1) + ' 0 obj'));
    });
  });

  it('keeps original Unicode as replacement text when the PDF font lacks a glyph', () => {
    const layout = resolveProjectPlanLayout([{ ...RING, label: 'Plaza 廣場' }], ORIGIN, 1000);
    const pdf = new TextDecoder().decode(writeProjectPlanPdf(layout, 'Unicode title 廣場', EXPORT_LAYERS));
    expect(pdf).toContain('/ActualText <FEFF0050006C0061007A006100205EE35834>');
    expect(pdf).toContain('/Title <FEFF0055006E00690063006F006400650020007400690074006C006500205EE35834>');
  });
});
