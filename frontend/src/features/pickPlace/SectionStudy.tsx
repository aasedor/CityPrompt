import { useRef, useState } from 'react';
import { StreetSectionDrawing } from './StreetSectionDrawing';
import { sectionFrame, type AspenStage } from './calgaryPlanting';
import {
  bandLabel,
  partTypes,
  sectionParts,
  sectionWidth,
  validDesign,
  type CustomSection,
  type SectionBand,
} from './customStreetSection';

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function sheetCanvas(root: HTMLElement) {
  const svg = root.querySelector('svg')!.cloneNode(true) as SVGSVGElement;
  const urls = new Map<string, Promise<string>>();
  await Promise.all(
    Array.from(svg.querySelectorAll('image')).map(async (el) => {
      const src = el.getAttribute('href')!;
      if (!urls.has(src))
        urls.set(
          src,
          fetch(src).then(async (r) => {
            if (!r.ok) throw Error('Artwork unavailable');
            const blob = await r.blob();
            return new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
          }),
        );
      el.setAttribute('href', await urls.get(src)!);
    }),
  );
  const w = 1800,
    h = Math.ceil((w * svg.viewBox.baseVal.height) / svg.viewBox.baseVal.width);
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function SectionStudy({
  design,
  bands,
  station,
  stage,
  onLoad,
  onBaseline,
  route,
}: {
  design: CustomSection;
  bands: SectionBand[];
  station: number;
  stage: AspenStage;
  onLoad: (s: CustomSection) => void;
  onBaseline: (s: CustomSection) => void;
  route?: number[][];
}) {
  const root = useRef<HTMLDivElement>(null),
    file = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const rows = [
    ...(design.existing ? [{ ...design.existing, title: 'Existing' }] : []),
    {
      bands,
      rightOfWay: design.rightOfWay,
      title: station ? 'Proposed · ' + station + '% along block' : 'Proposed · block start',
    },
  ];
  const frames = rows.map((r) => sectionFrame(r.bands, r.rightOfWay, stage));
  const left = Math.min(...frames.map((f) => f.left)),
    top = Math.max(...frames.map((f) => f.top));
  const span = Math.max(...frames.map((f) => f.span + f.left)) - left;
  const frame = { left, top, span, height: top + 0.7 };
  const legendLines = rows.map((r) => r.bands.map((b, i) => `${i + 1}. ${bandLabel(b)} · ${b.width} m`));
  const font = Math.max(0.28, span / 65),
    line = font * 1.6;
  const columns = 2;
  const rowHeights = legendLines.map(
    (labels) => frame.height + line * (5 + Math.ceil(labels.length / columns)),
  );

  const name = design.name.trim() || 'Street section';
  const changes = partTypes
    .map((t) => ({
      type: t,
      value:
        sectionWidth(bands.filter((b) => b.type === t)) -
        sectionWidth((design.existing?.bands ?? []).filter((b) => b.type === t)),
    }))
    .filter((d) => Math.abs(d.value) > 0.005);
  const allocation = changes.map(
    (d) => sectionParts[d.type].label + ' ' + (d.value > 0 ? '+' : '') + Number(d.value.toFixed(2)) + ' m',
  );
  const svgHeight = rowHeights.reduce((a, b) => a + b, 0) + line * (7 + Math.ceil(allocation.length / 2));
  async function act(task: () => Promise<void>) {
    try {
      setStatus('');
      await task();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Export failed');
    }
  }
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer font-semibold">Comparison and export</summary>
      <div className="my-3 flex flex-wrap gap-2 [&>button]:rounded-md [&>button]:border [&>button]:bg-white [&>button]:px-3 [&>button]:py-2 [&>button]:text-sm [&>button:disabled]:opacity-40">
        <button
          disabled={!validDesign(design)}
          onClick={() =>
            onBaseline({
              ...design,
              existing: { name, bands: structuredClone(bands), rightOfWay: design.rightOfWay },
            })
          }
        >
          {design.existing ? 'Replace existing baseline' : 'Capture existing baseline'}
        </button>
        <button
          disabled={!validDesign(design, true)}
          onClick={() =>
            download(
              new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' }),
              name + '.citystreet.json',
            )
          }
        >
          Save editable file
        </button>
        <button onClick={() => file.current?.click()}>Open editable file</button>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json"
          onChange={(e) => {
            const input = e.currentTarget,
              f = input.files?.[0];
            input.value = '';
            if (f)
              void act(async () => {
                if (f.size > 1000000) throw Error('Choose a section file under 1 MB.');
                const data = JSON.parse(await f.text());
                if (!data || !validDesign(data, true))
                  throw Error('This file does not contain a City Prompt section.');
                onLoad(data);setStatus('Opened editable design.');
              });
          }}
        />
        <button
          onClick={() =>
            void act(async () => {
              const canvas = await sheetCanvas(root.current!);
              const png = await new Promise<Blob>((resolve, reject) =>
                canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Image unavailable')))),
              );
              download(png, name + '.png');
            })
          }
        >
          Export PNG
        </button>
        <button
          onClick={() =>
            void act(async () => {
              const [{ jsPDF }, canvas] = await Promise.all([import('jspdf'), sheetCanvas(root.current!)]);
              const pdf = new jsPDF({
                unit: 'mm',
                format: 'a3',
                orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
                compress: true,
              });
              const page = pdf.internal.pageSize;
              const mmPerPixel = Math.min(
                (page.getWidth() - 16) / canvas.width,
                (page.getHeight() - 16) / canvas.height,
              );
              pdf.setProperties({ title: name, creator: 'City Prompt' });
              pdf.addImage(
                canvas,
                'PNG',
                8,
                8,
                canvas.width * mmPerPixel,
                canvas.height * mmPerPixel,
                undefined,
                'FAST',
              );
              download(pdf.output('blob'), name + '.pdf');
            })
          }
        >
          Export PDF
        </button>
        <button
          disabled={!validDesign(design)}
          onClick={() =>
            void act(async () => {
              const { exportSectionGLB } = await import('./sectionBlockMesh');
              download(await exportSectionGLB(design, route), name + '.glb');
            })
          }
        >
          Export {route ? 'route' : '50 m sample'} GLB
        </button>
      </div>
      {status && <p role="alert">{status}</p>}
      {design.existing && (
        <p className="text-sm">
          {changes.length
            ? changes
                .map(
                  (d) =>
                    sectionParts[d.type].label +
                    ' ' +
                    (d.value > 0 ? '+' : '') +
                    Number(d.value.toFixed(2)) +
                    ' m',
                )
                .join(' · ')
            : 'No change in space allocation.'}
        </p>
      )}
      <div ref={root} className="mt-2 max-h-96 overflow-auto border bg-white">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${span + 2} ${svgHeight}`}
          width="100%"
          fontFamily="sans-serif"
          fill="#24363c"
        >
          <text x="1" y={line} fontSize={font * 0.85} fontWeight="bold" fill="#326d5d">
            CITY PROMPT / STREET DESIGN
          </text>
          <text x="1" y={line * 2.6} fontSize={font * 1.7} fontWeight="bold">
            {name}
          </text>
          {rows.map((r, i) => {
            const y = line * 3 + rowHeights.slice(0, i).reduce((a, b) => a + b, 0);
            return (
              <g key={r.title} transform={`translate(1 ${y})`}>
                <text y={line} fontSize={font}>
                  {r.title} · {r.rightOfWay} m right-of-way
                </text>
                <svg y={line * 1.5} width={span} height={frame.height}>
                  <StreetSectionDrawing
                    bands={r.bands}
                    frame={frame}
                    active={-1}
                    rightOfWay={r.rightOfWay}
                    stage={stage}
                  />
                </svg>
                {r.bands.map((b, j) => {
                  const x = sectionWidth(r.bands.slice(0, j)) + b.width / 2 - frame.left;
                  return (
                    b.width >= font * 1.6 && (
                      <text
                        key={j}
                        x={x}
                        y={frame.height + line * 2.35}
                        fontSize={font * 0.86}
                        textAnchor="middle"
                      >
                        {j + 1}
                      </text>
                    )
                  );
                })}
                {legendLines[i].map((label, j) => (
                  <text
                    key={j}
                    x={((j % columns) * span) / columns}
                    y={frame.height + line * (4 + Math.floor(j / columns))}
                    fontSize={font * 0.85}
                  >
                    {label}
                  </text>
                ))}
              </g>
            );
          })}
          {design.existing && (
            <g transform={`translate(1 ${line * 3 + rowHeights.reduce((a, b) => a + b, 0)})`}>
              <text fontSize={font} fontWeight="bold">
                Change in allocated width
              </text>
              {(allocation.length ? allocation : ['No net change by facility type']).map((label, i) => (
                <text
                  key={label}
                  x={((i % 2) * span) / 2}
                  y={line * (1 + Math.floor(i / 2))}
                  fontSize={font * 0.9}
                >
                  {label}
                </text>
              ))}
            </g>
          )}
          <path d={`M1 ${svgHeight - line * 2} h5`} stroke="#24363c" strokeWidth=".08" />
          <text x="1" y={svgHeight - line * 0.65} fontSize={font}>
            5 metres
          </text>
        </svg>
      </div>
    </details>
  );
}
