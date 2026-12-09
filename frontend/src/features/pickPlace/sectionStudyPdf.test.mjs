import { Blob as NodeBlob, Buffer } from 'node:buffer';
import { inflateSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { createSectionStudyPdf } from './sectionStudyPdf';

afterEach(() => vi.unstubAllGlobals());

it('writes an A3 landscape PDF with the original pixels and valid byte offsets', async () => {
  vi.stubGlobal('Blob', NodeBlob);
  const image = {
    width: 2,
    height: 1,
    data: new Uint8ClampedArray([17, 28, 39, 255, 0, 0, 0, 0]),
  };
  const pdf = await createSectionStudyPdf(image, 'Avenue École');
  const bytes = Buffer.from(await pdf.arrayBuffer());
  const source = bytes.toString('latin1');

  expect(pdf.type).toBe('application/pdf');
  expect(source).toContain('/MediaBox [0 0 1190.551 841.89]');
  expect(source).toContain('/Width 2 /Height 1');
  expect(source).toContain('/Title <FEFF004100760065006E00750065002000C90063006F006C0065>');

  const imageStream = /\/FlateDecode \/Length (\d+) >>\nstream\n/.exec(source);
  expect(imageStream).not.toBeNull();
  const firstByte = imageStream.index + imageStream[0].length;
  expect([...inflateSync(bytes.subarray(firstByte, firstByte + Number(imageStream[1])))])
    .toEqual([17, 28, 39, 255, 255, 255]);
  const xref = Number(/startxref\n(\d+)/.exec(source)?.[1]);
  expect(source.slice(xref)).toMatch(/^xref\n0 7\n/);
});
