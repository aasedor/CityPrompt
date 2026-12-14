import { useEffect, useMemo, useRef, useState } from 'react';
import { SHADOW_HOURS_STEP_MINUTES } from './shadowHours';
import {
  compareShadowHours, loadShadowHoursBaseline, saveShadowHoursBaseline, shadowHoursBaselineMatches,
} from './shadowHoursComparison';
import {
  currentShadowHours, minuteLabel, type CalculateShadowHours, type ShadowArea,
  type ShadowCell, type ShadowHoursRun, type ShadowSettings,
} from './shadowStudySettings';

const classForInput = 'mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2';
const action = 'min-h-11 rounded-md border border-slate-500 px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-teal-800 disabled:opacity-50';
const hours = (minutes: number) => String(Math.round(minutes / 60 * 100) / 100) + ' h';
const centreCity = 'https://www.calgary.ca/content/dam/www/pda/pd/documents/centre-city/centre-city-plan-one.pdf#page=108';

const shadowChangeFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const shadowAreaFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function timeInput(value: string): number | null {
  if (!/^\d\d:\d\d$/.test(value)) return null;
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export default function ShadowHoursControls({
  areas, settings, updateSettings, design, calculate, run, onRun, cell, onInspect, comparisonKey,
}: {
  areas: readonly ShadowArea[];
  settings: ShadowSettings;
  updateSettings: (settings: ShadowSettings) => void;
  design: string;
  calculate?: CalculateShadowHours;
  run: ShadowHoursRun | null;
  onRun: (run: ShadowHoursRun) => void;
  cell: ShadowCell | null;
  onInspect: (cell: ShadowCell | null) => void;
  comparisonKey?: string;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController | null>(null);
  const current = currentShadowHours(run, settings, design) ? run?.grid : null;
  const selectedArea = areas.find(area => area.id === settings.areaId);
  const validWindow = settings.start < settings.end;
  const busy = progress !== null;
  const point = current && cell ? current.shadowMinutes[cell.row * current.columns + cell.column] : undefined;
  useEffect(() => () => request.current?.abort(), []);

  async function runCalculation() {
    if (!calculate || !selectedArea || !validWindow || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress(0);
    setNotice('');
    try {
      const grid = await calculate({
        area: selectedArea, date: settings.time.date, start: settings.start, end: settings.end,
      }, controller.signal, fraction => {
        if (!controller.signal.aborted) setProgress(fraction);
      });
      controller.signal.throwIfAborted();
      onRun({ design, settings, area: selectedArea, grid });
      onInspect(null);
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : 'Unable to calculate hours of shadow.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setProgress(null);
      }
    }
  }

  function cancel() {
    request.current?.abort();
    request.current = null;
    setProgress(null);
    setNotice('Calculation cancelled.');
  }

  return <div className="space-y-2 text-xs">
    <label className="block font-semibold">Study area
      <select className={classForInput} value={settings.areaId} disabled={busy || !areas.length}
        onChange={event => updateSettings({ ...settings, areaId: event.target.value })}>
        {!selectedArea && <option value="">Choose a site or park</option>}
        {areas.map(area => <option key={area.id} value={area.id}>{area.label}</option>)}
      </select>
    </label>
    <fieldset className="grid grid-cols-2 gap-1">
      <legend className="pb-1 font-semibold">Study window · Alberta Time</legend>
      <label>Start time
        <input type="time" className={classForInput} value={minuteLabel(settings.start)} disabled={busy}
          onChange={event => {
            const start = timeInput(event.target.value);
            if (start !== null) updateSettings({ ...settings, start });
          }} />
      </label>
      <label>End time
        <input type="time" className={classForInput} value={minuteLabel(settings.end)} disabled={busy}
          onChange={event => {
            const end = timeInput(event.target.value);
            if (end !== null) updateSettings({ ...settings, end });
          }} />
      </label>
    </fieldset>
    <p className="text-slate-600">10:00–16:00 study window from the <a className="font-semibold underline" href={centreCity} target="_blank" rel="noreferrer">Centre City Plan</a>.</p>
    {!current && <p className="text-slate-600">Samples the midpoint of each {SHADOW_HOURS_STEP_MINUTES}-minute interval.</p>}
    {!validWindow && <p role="status">End time must be after start time.</p>}
    {run && !current && <p role="status" className="rounded bg-amber-100 p-2 font-semibold">
      {run.design === design ? 'Settings changed – recalculate' : 'Design changed – recalculate'}
    </p>}
    <div className="flex flex-wrap gap-1">
      <button type="button" className={action} disabled={!calculate || !selectedArea || !validWindow || busy} onClick={() => void runCalculation()}>Calculate</button>
      {busy && <button type="button" className={action} onClick={cancel}>Cancel</button>}
    </div>
    {progress !== null && <label className="block">
      {progress === 0 ? 'Preparing design geometry…' : 'Calculating shadow · ' + Math.round(progress * 100) + '%'}
      <progress className="mt-1 block w-full accent-teal-800" value={progress} max={1} />
    </label>}
    {notice && <p role="status">{notice}</p>}
    {current && <>
      <div>
        <p className="font-semibold">Hours in shadow</p>
        <span aria-hidden="true" className="my-1 block h-3 rounded bg-gradient-to-r from-indigo-50 to-indigo-950" />
        <div className="flex justify-between"><span>0 h</span><span>{hours(current.daylightMinutes)}</span></div>
        <p className="text-slate-600">
          {current.cellSize.toFixed(1)} m grid · {current.sampleCount} midpoint samples at {SHADOW_HOURS_STEP_MINUTES}-minute intervals · {(current.calculationMs / 1000).toFixed(2)} s
        </p>
      </div>
      <label className="block">Highlight above (hours)
        <input type="number" className={classForInput} min={0} max={current.windowMinutes / 60} step={0.25} value={settings.threshold / 60}
          onChange={event => {
            if (event.target.validity.valid) updateSettings({ ...settings, threshold: Math.round(Number(event.target.value) * 60) });
          }} />
      </label>
      <fieldset className="grid grid-cols-2 gap-1">
        <legend className="pb-1 font-semibold">Inspect a point</legend>
        <p className="col-span-2 pb-1">Click the map or choose a grid cell.</p>
        <label>Grid column
          <input type="number" className={classForInput} min={1} max={current.columns} value={(cell?.column ?? Math.floor(current.columns / 2)) + 1}
            onChange={event => {
              if (event.target.value && event.target.validity.valid) {
                onInspect({ column: Number(event.target.value) - 1, row: cell?.row ?? Math.floor(current.rows / 2) });
              }
            }} />
        </label>
        <label>Grid row
          <input type="number" className={classForInput} min={1} max={current.rows} value={(cell?.row ?? Math.floor(current.rows / 2)) + 1}
            onChange={event => {
              if (event.target.value && event.target.validity.valid) {
                onInspect({ row: Number(event.target.value) - 1, column: cell?.column ?? Math.floor(current.columns / 2) });
              }
            }} />
        </label>
        {!cell && <button type="button" className={action + ' col-span-2'} onClick={() => onInspect({
          column: Math.floor(current.columns / 2), row: Math.floor(current.rows / 2),
        })}>Inspect centre cell</button>}
      </fieldset>
      {point !== undefined && <p role="status" className="rounded bg-indigo-50 p-2">
        {Number.isFinite(point)
          ? hours(current.daylightMinutes - point) + ' sun · ' + hours(point) + ' shadow' +
            (current.windowMinutes > current.daylightMinutes ? ' · ' + hours(current.windowMinutes - current.daylightMinutes) + ' night' : '')
          : 'This point is outside the study area.'}
      </p>}
    </>}
    {comparisonKey && <ShadowHoursComparisonPanel key={comparisonKey} preferenceKey={comparisonKey}
      run={current ? run : null} settings={settings} area={selectedArea} cell={cell} busy={busy} />}
  </div>;
}
function ShadowHoursComparisonPanel({
  preferenceKey, run, settings, area, cell, busy,
}: {
  preferenceKey: string;
  run: ShadowHoursRun | null;
  settings: ShadowSettings;
  area: ShadowArea | undefined;
  cell: ShadowCell | null;
  busy: boolean;
}) {
  const [baseline, setBaseline] = useState(() => loadShadowHoursBaseline(preferenceKey));
  const [saveFailed, setSaveFailed] = useState(false);
  const matches = baseline && shadowHoursBaselineMatches(baseline, settings, area);
  const comparison = useMemo(() => baseline && matches && run
    ? compareShadowHours(baseline, run, settings.threshold) : null, [baseline, matches, run, settings.threshold]);
  const point = comparison?.status === 'ready' && cell ? comparison.point(cell) : null;

  function saveBaseline() {
    if (!run) return;
    const saved = saveShadowHoursBaseline(preferenceKey, run);
    setSaveFailed(!saved);
    if (saved) setBaseline(saved);
  }

  return <section className="space-y-2 border-t border-slate-200 pt-2" aria-label="Compare shadow studies">
    <p className="font-semibold">Compare with a baseline</p>
    <p className="text-slate-600" aria-live="polite">{baseline
      ? 'Saved baseline in this browser · ' + baseline.study.areaLabel + ' · ' + baseline.study.date
        + ' · ' + minuteLabel(baseline.study.start) + '–' + minuteLabel(baseline.study.end) + ' Alberta Time'
      : 'Save a calculated proposal study to compare after editing.'}</p>
    {((baseline && !matches) || comparison?.status === 'settings') &&
      <p role="status">Match the baseline date, study window and area, including its original boundary.</p>}
    {comparison?.status === 'ground' && run?.grid.groundSource &&
      <p role="status">The baseline and proposal must use the same ground source.</p>}
    {comparison?.status === 'grid' && <p role="status">The baseline and proposal must use the same study grid.</p>}
    {matches && !busy && (!run || comparison?.status === 'baseline') &&
      <p className="text-slate-600">Calculate an edited proposal to compare.</p>}
    {comparison?.status === 'ready' && <div className="space-y-1">
      <p>Average shadow change · {shadowChangeFormat.format(comparison.averageChangeMinutes)} min</p>
      <p>
        Area above {hours(settings.threshold)} of shadow · {shadowAreaFormat.format(comparison.baselineAreaM2)} m² → {shadowAreaFormat.format(comparison.proposalAreaM2)} m² (estimated)
      </p>
      {point && <p role="status">Selected point · {hours(point.before)} → {hours(point.after)} in shadow</p>}
    </div>}
    {run && !run.grid.groundSource && <p role="status">Calculate again to record the ground source.</p>}
    <button type="button" className={action} disabled={busy || !run?.grid.groundSource} onClick={saveBaseline}>
      {baseline ? 'Update baseline' : 'Save baseline in this browser'}
    </button>
    {saveFailed && <p role="status">Could not save the baseline in this browser.</p>}
  </section>;
}
