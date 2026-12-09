import { useId, useState } from 'react';
import { FileDown } from 'lucide-react';
import type { Building, SiteZone } from '@/types';
import type { ProjectDetails } from '@/features/parks/projectBenches';
import type { ReferenceLayer } from '@/features/referenceLayers/api';
import { studyMetadata, studyTitle, studyZones } from '@/features/referenceLayers/zoningStudy';
import { DEFAULT_PLAN_SCALE, EXPORT_GRIDS, PLAN_SCALES, type ExportGrid } from './exportOptions';

export function ProjectExportButton({ projectName, zones, layers = [], buildings, details, fallbackOrigin, blockedReason }: {
  projectName: string; zones: SiteZone[]; layers?: ReferenceLayer[]; buildings?: Building[];
  details?: ProjectDetails; fallbackOrigin?: [number, number]; blockedReason?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [grid, setGrid] = useState<ExportGrid>('nad83-csrs-utm-11n');
  const [scale, setScale] = useState(DEFAULT_PLAN_SCALE);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const proposed = layers.find(layer => studyMetadata(layer)?.condition === 'proposed');
  const drawable = zones.filter(zone => (zone.coordinates?.length ?? 0) >= 3);
  const hasDesign = Boolean(drawable.length || buildings?.some(building=>building.model_url) ||
    details?.benches.length || details?.trees?.length || details?.props?.length || details?.surfaces?.length);
  const download = async () => {
    setBusy(true);setError('');setNotice('');
    try {
      const [{ buildProjectExport, exportOrigin }, { buildProjectGlb }] = await Promise.all([import('./projectExport'),import('./projectGlb')]);
      const origin = drawable.length ? exportOrigin(drawable) : fallbackOrigin ?? exportOrigin(drawable);
      const scene = await buildProjectGlb({ zones: drawable, buildings, details, origin });
      const result = buildProjectExport({ projectName, zones: drawable,
        studyZones: studyZones(proposed).filter(zone=>zone.origin==='student'),
        studyTitle: proposed ? studyTitle('proposed') : undefined, grid, scale, origin },
      { bytes: scene.bytes, notes: scene.notices.map(item=>`${item.label} (${item.status}) · ${item.reason}`) });
      const url = URL.createObjectURL(new Blob([result.zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }));
      const link = document.createElement('a');
      link.href = url; link.download = result.fileName; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const total = Object.entries(result.counts).filter(([layer]) => layer !== 'LABELS').reduce((sum, [, n]) => sum + n, 0);
      setNotice(`Exported ${total} ${total===1?'shape':'shapes'} to ${result.fileName}.${scene.notices.length?' See README.txt for 3D geometry details.':''}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The project export could not be created.');
    } finally { setBusy(false); }
  };
  return <div className="rounded-lg border border-slate-300 bg-white">
    <button type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(value => !value)}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-700">
      <FileDown size={16} aria-hidden /> Export project
    </button>
    {open && <div id={`${id}-panel`} className="space-y-2 border-t border-slate-200 p-3 text-xs text-slate-700">
      <p>Download your saved design as DXF, GeoJSON, SVG, PDF and GLB. The 3D model uses a flat site datum.</p>
      <label className="block font-semibold" htmlFor={`${id}-grid`}>Coordinates for the DXF</label>
      <select id={`${id}-grid`} value={grid} disabled={busy} onChange={event => setGrid(event.target.value as ExportGrid)} className="min-h-11 w-full rounded-lg border bg-white px-2">
        {EXPORT_GRIDS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
      <label className="block font-semibold" htmlFor={`${id}-scale`}>SVG and PDF scale</label>
      <select id={`${id}-scale`} value={scale} disabled={busy} onChange={event => setScale(Number(event.target.value))} className="min-h-11 w-full rounded-lg border bg-white px-2">
        {PLAN_SCALES.map(value => <option key={value} value={value}>1:{value}</option>)}
      </select>
      <button type="button" disabled={!hasDesign||busy||Boolean(blockedReason)} onClick={()=>void download()}
        className="min-h-11 w-full rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 text-sm font-bold text-slate-950 disabled:opacity-50">{busy?'Preparing export…':'Download ZIP'}</button>
      {!hasDesign && <p>Draw a site boundary or place something first.</p>}
      {blockedReason && <p>{blockedReason}</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>;
}
