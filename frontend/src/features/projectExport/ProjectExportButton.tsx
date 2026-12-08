import { useId, useState } from 'react';
import { FileDown } from 'lucide-react';
import type { SiteZone } from '@/types';
import type { ReferenceLayer } from '@/features/referenceLayers/api';
import { studyMetadata, studyTitle, studyZones } from '@/features/referenceLayers/zoningStudy';
import { EXPORT_GRIDS, buildProjectExport, type ExportGrid } from './projectExport';

/** Design → Export: the student's drawing as DXF, GeoJSON and SVG in one ZIP. */
export function ProjectExportButton({ projectName, zones, layers = [] }: { projectName: string; zones: SiteZone[]; layers?: ReferenceLayer[] }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [grid, setGrid] = useState<ExportGrid>('calgary-3tm');
  const [notice, setNotice] = useState('');
  const studies = layers.filter(layer => studyMetadata(layer));
  const proposed = studies.find(layer => studyMetadata(layer)?.condition === 'proposed') ?? studies[0];
  const drawable = zones.filter(zone => (zone.coordinates?.length ?? 0) >= 3);
  const download = () => {
    const result = buildProjectExport({ projectName, zones: drawable, studyZones: studyZones(proposed),
      studyTitle: proposed ? studyTitle(studyMetadata(proposed)!.condition) : undefined, grid });
    const url = URL.createObjectURL(new Blob([result.zip.slice().buffer as ArrayBuffer], { type: "application/zip" }));
    const link = document.createElement('a');
    link.href = url; link.download = result.fileName; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const total = Object.entries(result.counts).filter(([layer]) => layer !== 'LABELS').reduce((sum, [, n]) => sum + n, 0);
    setNotice(`Exported ${total} shapes to ${result.fileName}.`);
  };
  return <div className="rounded-lg border border-slate-300 bg-white">
    <button type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(value => !value)}
      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-700">
      <FileDown size={16} aria-hidden /> Export plan · DXF, GeoJSON, SVG
    </button>
    {open && <div id={`${id}-panel`} className="space-y-2 border-t border-slate-200 p-3 text-xs text-slate-700">
      <p>For AutoCAD, Rhino, SketchUp, QGIS, ArcGIS Pro or Illustrator. Includes only what you drew; the surrounding Google 3D city can't be exported.</p>
      <label className="block font-semibold" htmlFor={`${id}-grid`}>Coordinates for the DXF</label>
      <select id={`${id}-grid`} value={grid} onChange={event => setGrid(event.target.value as ExportGrid)} className="min-h-11 w-full rounded-lg border bg-white px-2">
        {EXPORT_GRIDS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
      <button type="button" disabled={!drawable.length} onClick={download}
        className="min-h-11 w-full rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 text-sm font-bold text-slate-950 disabled:opacity-50">Download ZIP</button>
      {!drawable.length && <p>Draw a site boundary or place something first.</p>}
      {notice && <p role="status">{notice}</p>}
    </div>}
  </div>;
}
