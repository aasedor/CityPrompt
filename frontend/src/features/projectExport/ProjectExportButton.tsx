import { useEffect, useId, useRef, useState } from 'react';
import { FileDown } from 'lucide-react';
import type { Building, SiteZone } from '@/types';
import type { ProjectDetails } from '@/features/parks/projectBenches';
import type { ReferenceLayer } from '@/features/referenceLayers/api';
import { studyMetadata, studyTitle, studyZones } from '@/features/referenceLayers/zoningStudy';
import { DEFAULT_PLAN_SCALE, EXPORT_FILES, EXPORT_FORMATS, EXPORT_GRIDS, PLAN_SCALES, type ExportFormat, type ExportGrid } from './exportOptions';

export function ProjectExportButton({ projectName, zones, layers = [], buildings, details, fallbackOrigin, blockedReason }: {
  projectName: string; zones: SiteZone[]; layers?: ReferenceLayer[]; buildings?: Building[];
  details?: ProjectDetails; fallbackOrigin?: [number, number]; blockedReason?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [grid, setGrid] = useState<ExportGrid>('nad83-csrs-utm-11n');
  const [scale, setScale] = useState(DEFAULT_PLAN_SCALE);
  const [formats, setFormats] = useState<ExportFormat[]>(EXPORT_FORMATS);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [file, setFile] = useState<{ url: string; name: string } | null>(null);
  const exportRequest = useRef<symbol | null>(null);
  useEffect(() => {
    setFile(null); setNotice(''); setError(''); setBusy(false);
    return () => { exportRequest.current = null; };
  }, [projectName]);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  const proposed = layers.find(layer => studyMetadata(layer)?.condition === 'proposed');
  const drawable = zones.filter(zone => (zone.coordinates?.length ?? 0) >= 3);
  const hasDesign = Boolean(drawable.length || buildings?.some(building=>building.model_url) ||
    details?.benches.length || details?.trees?.length || details?.props?.length || details?.surfaces?.length);
  const download = async () => {
    const request = Symbol('project export');
    exportRequest.current = request;
    setBusy(true);setError('');setNotice('');setFile(null);
    try {
      const { buildProjectDownload, exportOrigin } = await import('./projectExport');
      const origin = drawable.length ? exportOrigin(drawable) : fallbackOrigin ?? exportOrigin(drawable);
      const scene = formats.includes('glb')
        ? await (await import('./projectGlb')).buildProjectGlb({ zones: drawable, buildings, details, origin }) : undefined;
      const notes = scene?.notices.map(item => `${item.label} (${item.status}) · ${item.reason}`) ?? [];
      const result = buildProjectDownload({ projectName, zones: drawable,
        studyZones: studyZones(proposed).filter(zone=>zone.origin==='student'),
        studyTitle: proposed ? studyTitle('proposed') : undefined, grid, scale, origin },
      formats, scene && { bytes: scene.bytes, notes });
      if (request !== exportRequest.current) return;
      const url = URL.createObjectURL(new Blob([result.bytes.slice().buffer as ArrayBuffer], { type: result.contentType }));
      setFile({ url, name: result.fileName });
      const link = document.createElement('a');
      link.href = url;
      link.download = result.fileName;
      document.body.appendChild(link);
      try { link.click(); } finally { link.remove(); }
      const total = Object.entries(result.counts).filter(([layer]) => layer !== 'LABELS').reduce((sum, [, n]) => sum + n, 0);
      const note = notes.length ? (formats.length === 1 ? ` ${notes.join(' · ')}` : ' See README.txt for 3D geometry details.') : '';
      setNotice(`Download requested for ${result.fileName} (${total} ${total===1?'shape':'shapes'}). Check your browser’s Downloads.${note}`);
    } catch (cause) {
      if (request === exportRequest.current) setError(cause instanceof Error ? cause.message : 'The project export could not be created.');
    } finally { if (request === exportRequest.current) setBusy(false); }
  };
  return <div className="rounded-lg border border-slate-300 bg-white">
    <button type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(value => !value)}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-700">
      <FileDown size={16} aria-hidden /> Export project
    </button>
    {open && <div id={`${id}-panel`} className="space-y-2 border-t border-slate-200 p-3 text-xs text-slate-700">
      <fieldset disabled={busy}>
        <legend className="mb-1 font-semibold">File types</legend>
        {EXPORT_FORMATS.map(format => <label key={format} className="flex min-h-9 cursor-pointer items-center gap-2">
          <input type="checkbox" checked={formats.includes(format)} onChange={event => {
            const checked = event.currentTarget.checked;
            setFormats(current => checked ? [...current, format] : current.filter(item => item !== format));
            setNotice(''); setError('');
          }} />
          <span><strong>{EXPORT_FILES[format].label}</strong> · {EXPORT_FILES[format].description}</span>
        </label>)}
      </fieldset>
      {formats.includes('glb') && <p>The 3D model uses a flat site datum.</p>}
      {formats.includes('dxf') && <><label className="block font-semibold" htmlFor={`${id}-grid`}>Coordinates for the DXF</label>
      <select id={`${id}-grid`} value={grid} disabled={busy} onChange={event => setGrid(event.target.value as ExportGrid)} className="min-h-11 w-full rounded-lg border bg-white px-2">
        {EXPORT_GRIDS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select></>}
      {(formats.includes('svg') || formats.includes('pdf')) && <><label className="block font-semibold" htmlFor={`${id}-scale`}>SVG and PDF scale</label>
      <select id={`${id}-scale`} value={scale} disabled={busy} onChange={event => setScale(Number(event.target.value))} className="min-h-11 w-full rounded-lg border bg-white px-2">
        {PLAN_SCALES.map(value => <option key={value} value={value}>1:{value}</option>)}
      </select></>}
      {formats.length === 0 && <p>Choose at least one file type.</p>}
      <button type="button" disabled={!formats.length||!hasDesign||busy||Boolean(blockedReason)} onClick={()=>void download()}
        className="min-h-11 w-full rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 text-sm font-bold text-slate-950 disabled:opacity-50">{busy ? 'Preparing export…' : formats.length === 0 ? 'Download' : formats.length === 1 ? `Download ${EXPORT_FILES[formats[0]].label}` : 'Download ZIP'}</button>
      {!hasDesign && <p>Draw a site boundary or place something first.</p>}
      {blockedReason && <p>{blockedReason}</p>}
      {notice && <p role="status">{notice}</p>}
      {file && <a href={file.url} download={file.name} className="inline-flex min-h-11 items-center break-all font-semibold underline">
        Save {file.name} again
      </a>}
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>;
}
