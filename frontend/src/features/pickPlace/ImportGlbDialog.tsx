import { useCallback, useState } from 'react';
import { Upload } from 'lucide-react';
import { StudioDialog } from '@/features/projects/StudioControls';
import { modelLibraryApi, type UserGeneratedBuilding } from '@/services/api';

export function ImportGlbDialog({ projectId, onImported, onClose }: {
  projectId: string; onImported: (model: UserGeneratedBuilding) => void; onClose: () => void;
}) {
  const [file,setFile] = useState<File | null>(null);
  const [name,setName] = useState('');
  const [units,setUnits] = useState('metres');
  const [up,setUp] = useState('y');
  const [height,setHeight] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const close = useCallback(() => { if (!busy) onClose(); }, [busy,onClose]);
  const choose = (next?: File) => {
    setFile(null); setError('');
    if (!next) return;
    const ext = next.name.split('.').pop()?.toLowerCase();
    if (ext === 'skp' || ext === 'skb') { setError('Open the building in SketchUp and export Collada (DAE), FBX or OBJ, then select the exported file.'); return; }
    if (!ext || !['glb','gltf','obj','fbx','dae','3dm'].includes(ext)) { setError('Choose a .glb, .gltf, .obj, .fbx, .dae or .3dm building model.'); return; }
    if (next.size > 50*1024*1024) { setError('Choose a building file up to 50 MB.'); return; }
    setUnits(ext === '3dm' || ext === 'fbx' || ext === 'dae' ? 'file' : 'metres');
    setUp(ext === '3dm' ? 'z' : 'y');
    setFile(next);
  };
  const submit = async () => {
    if (!file || busy) return;
    setBusy(true); setError('');
    try {
      let building = file;
      if (!file.name.toLowerCase().endsWith('.glb')) {
        try {
          const {convertBuilding} = await import('./buildingModelImport');
          building = await convertBuilding(file, units, up);
        } catch (error) {
          setError(error instanceof Error && /^(Choose|No visible|Some Rhino|The converted|Rhino conversion)/.test(error.message)
            ? error.message : 'This file could not be converted. Export a static building mesh and try again.');
          return;
        }
      }
      const model = await modelLibraryApi.importGlb(projectId,building,name,units === 'file' ? 'metres' : units,height.trim() ? Number(height) : undefined);
      onImported(model);
    } catch (cause) {
      const detail = (cause as {response?: {data?: {detail?: unknown}}})?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'The building could not be imported. Your file and settings are kept. Please try again.');
    } finally { setBusy(false); }
  };
  const field='mt-1 min-h-11 w-full rounded-lg border border-slate-400 bg-white p-2 text-slate-950';
  return <StudioDialog title="Import your building" layout="compact" onClose={close}>
    <form className="space-y-4 text-slate-900" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <p className="text-sm">Upload your building, then click your site to place it.</p>
      <label className="block text-sm font-semibold">Building model file
        <input className={field} type="file" accept=".glb,.gltf,.obj,.fbx,.dae,.3dm" disabled={busy} onChange={event => choose(event.target.files?.[0])}/>
      </label>
      <p className="text-xs text-slate-600">GLB, glTF, OBJ, FBX, Collada (DAE) or Rhino 3DM · up to 50 MB per building. From SketchUp, export Collada (DAE), FBX or OBJ.</p>
      {file && !file.name.toLowerCase().endsWith('.glb') && <p className="text-xs">Imports visible mesh surfaces and available colours. For textures, upload a self-contained GLB. Rhino solids need saved render meshes.</p>}
      {file && <p className="break-words text-sm"><strong>{file.name}</strong> · {(file.size/1024/1024).toFixed(1)} MB</p>}
      <details className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer text-sm font-semibold">Size &amp; name (optional)</summary>
        <div className="mt-3 space-y-3">
      <label className="block text-sm font-semibold">Building name (optional)
        <input className={field} value={name} maxLength={120} disabled={busy} onChange={event => setName(event.target.value)}/>
      </label>
      <label className="block text-sm font-semibold">Model units
        <select className={field} value={units} disabled={busy} onChange={event => setUnits(event.target.value)}>
          {file && /\.(fbx|3dm|dae)$/i.test(file.name) && <option value="file">Use file units</option>}
          <option value="metres">Metres</option><option value="centimetres">Centimetres</option>
          <option value="millimetres">Millimetres</option><option value="feet">Feet</option>
        </select>
      </label>
      {file && /\.(obj|fbx)$/i.test(file.name) && <label className="block text-sm font-semibold">Vertical axis
        <select className={field} value={up} onChange={event=>setUp(event.target.value)} disabled={busy}>
          <option value="y">Y up</option><option value="z">Z up</option>
        </select>
      </label>}
      <label className="block text-sm font-semibold">Building height (m, optional)
        <input className={field} type="number" min="0.25" max="500" step="any" placeholder="Use the file’s size" value={height} disabled={busy} onChange={event => setHeight(event.target.value)}/>
      </label>
      <p className="text-xs text-slate-600">The filename supplies the name and the file supplies the size. Change the units or enter the real height if the size needs adjusting. Proportions stay the same.</p>
        </div>
      </details>
      {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {busy && <p role="status" aria-live="polite" className="text-sm">Importing and checking your building…</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="min-h-11 rounded-lg border border-slate-500 px-4">Cancel</button>
        <button type="submit" disabled={!file || busy} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-4 font-bold disabled:opacity-50"><Upload size={20} aria-hidden="true"/>{busy?'Uploading…':'Upload'}</button>
      </div>
    </form>
  </StudioDialog>;
}
