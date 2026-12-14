import { readBrowserPreference, writeBrowserPreference } from '@/utils/browserPreferences';
import { fnv1aHash } from '@/utils/seededRandom';
import type { ShadowHoursResult } from './shadowHours';
import type { ShadowArea, ShadowCell, ShadowHoursRun, ShadowSettings } from './shadowStudySettings';

const OUTSIDE = 0xffff;
const MAX_BASELINE_CELLS = 120_000;
const MAX_STORED_LENGTH = Math.ceil(MAX_BASELINE_CELLS * 2 / 3) * 4 + 4096;
const GRID_TOLERANCE_METRES = 0.001;

interface StudyIdentity {
  date: string;
  start: number;
  end: number;
  areaId: string;
  areaLabel: string;
  areaFingerprint: string;
}

type GridGeometry = Pick<ShadowHoursResult, 'minEast' | 'minNorth' | 'cellSize' | 'rows' | 'columns' | 'daylightMinutes' | 'sampleCount'>;
type BaselineGrid = GridGeometry & { groundSource: string };

interface ShadowHoursBaseline {
  study: StudyIdentity;
  grid: BaselineGrid;
  designFingerprint: string;
  minutes: Uint16Array;
}

type StoredBaseline = Omit<ShadowHoursBaseline, 'minutes'> & { version: 1; minutes: string };

type ShadowHoursComparison =
  | { status: 'settings' | 'ground' | 'grid' | 'baseline' }
  | {
    status: 'ready';
    averageChangeMinutes: number;
    baselineAreaM2: number;
    proposalAreaM2: number;
    point(cell: ShadowCell): { before: number; after: number } | null;
  };

const shortString = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 256;
const fingerprint = (value: string) => value.length.toString(36) + '-' + fnv1aHash(value).toString(36);
const areaFingerprint = (area: ShadowArea) => fingerprint(JSON.stringify(area.coordinates));

function validStudy(study: StudyIdentity | undefined): study is StudyIdentity {
  if (!study || typeof study.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(study.date)) return false;
  const date = new Date(study.date + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === study.date
    && Number.isInteger(study.start) && Number.isInteger(study.end)
    && study.start >= 0 && study.end <= 1440 && study.start < study.end
    && shortString(study.areaId) && shortString(study.areaLabel) && shortString(study.areaFingerprint);
}

function validGrid(grid: (GridGeometry & { groundSource?: string }) | undefined, windowMinutes: number): grid is BaselineGrid {
  return Boolean(grid && Number.isFinite(grid.minEast) && Number.isFinite(grid.minNorth)
    && Number.isFinite(grid.cellSize) && grid.cellSize > 0
    && Number.isInteger(grid.columns) && grid.columns > 0 && Number.isInteger(grid.rows) && grid.rows > 0
    && grid.columns * grid.rows <= MAX_BASELINE_CELLS
    && Number.isInteger(grid.daylightMinutes) && grid.daylightMinutes >= 0 && grid.daylightMinutes <= windowMinutes
    && Number.isInteger(grid.sampleCount) && grid.sampleCount > 0 && grid.sampleCount <= windowMinutes
    && shortString(grid.groundSource));
}

function validMinutes(value: number, daylight: number) {
  return Number.isInteger(value) && value >= 0 && value <= daylight;
}

export function loadShadowHoursBaseline(key: string): ShadowHoursBaseline | null {
  const raw = readBrowserPreference(key);
  if (!raw || raw.length > MAX_STORED_LENGTH) return null;
  try {
    const record = JSON.parse(raw) as Partial<StoredBaseline> | null;
    if (record?.version !== 1 || !validStudy(record.study) || !shortString(record.designFingerprint)
      || typeof record.minutes !== 'string') return null;
    const { study, grid, designFingerprint } = record;
    if (!validGrid(grid, study.end - study.start)) return null;
    const count = grid.columns * grid.rows;
    if (record.minutes.length !== Math.ceil(count * 2 / 3) * 4) return null;
    const bytes = atob(record.minutes);
    if (bytes.length !== count * 2) return null;
    const minutes = new Uint16Array(count);
    let hasSamples = false;
    for (let index = 0; index < count; index++) {
      const value = bytes.charCodeAt(index * 2) + bytes.charCodeAt(index * 2 + 1) * 256;
      if (value !== OUTSIDE) {
        if (!validMinutes(value, grid.daylightMinutes)) return null;
        hasSamples = true;
      }
      minutes[index] = value;
    }
    return hasSamples ? { study, grid, designFingerprint, minutes } : null;
  } catch {
    return null;
  }
}

export function saveShadowHoursBaseline(key: string, run: ShadowHoursRun): ShadowHoursBaseline | null {
  const { area, settings } = run;
  const study: StudyIdentity = {
    date: settings.time.date, start: settings.start, end: settings.end,
    areaId: area.id, areaLabel: area.label.slice(0, 256), areaFingerprint: areaFingerprint(area),
  };
  const { minEast, minNorth, rows, columns, cellSize, daylightMinutes, sampleCount, groundSource, shadowMinutes, windowMinutes } = run.grid;
  const grid = { minEast, minNorth, rows, columns, cellSize, daylightMinutes, sampleCount, groundSource };
  if (!validStudy(study) || windowMinutes !== study.end - study.start || !validGrid(grid, windowMinutes)
    || shadowMinutes.length !== columns * rows) return null;

  const minutes = new Uint16Array(shadowMinutes.length);
  let bytes = '';
  let hasSamples = false;
  for (let index = 0; index < shadowMinutes.length; index++) {
    const sample = shadowMinutes[index];
    const outside = Number.isNaN(sample);
    if (!outside) {
      if (!validMinutes(sample, daylightMinutes)) return null;
      hasSamples = true;
    }
    const value = outside ? OUTSIDE : sample;
    minutes[index] = value;
    // Encode the low byte first, independent of the platform's native typed-array byte order.
    bytes += String.fromCharCode(value & 255, value >>> 8);
  }
  if (!hasSamples) return null;
  const designFingerprint = fingerprint(run.design);
  const record: StoredBaseline = { version: 1, study, grid, designFingerprint, minutes: btoa(bytes) };
  const raw = JSON.stringify(record);
  if (raw.length > MAX_STORED_LENGTH) return null;
  writeBrowserPreference(key, raw);
  return readBrowserPreference(key) === raw ? { study, grid, designFingerprint, minutes } : null;
}

export function shadowHoursBaselineMatches(
  baseline: ShadowHoursBaseline,
  settings: ShadowSettings,
  area: ShadowArea | undefined,
): boolean {
  const { study } = baseline;
  return Boolean(area && study.areaId === area.id && study.areaFingerprint === areaFingerprint(area)
    && study.date === settings.time.date && study.start === settings.start && study.end === settings.end);
}

export function compareShadowHours(
  baseline: ShadowHoursBaseline,
  proposal: ShadowHoursRun,
  threshold: number,
): ShadowHoursComparison {
  if (!shadowHoursBaselineMatches(baseline, proposal.settings, proposal.area)) return { status: 'settings' };
  const from = baseline.grid;
  const to = proposal.grid;
  if (!to.groundSource || from.groundSource !== to.groundSource) return { status: 'ground' };
  if (!validGrid(to, to.windowMinutes) || to.windowMinutes !== baseline.study.end - baseline.study.start
    || from.rows !== to.rows || from.columns !== to.columns
    || from.sampleCount !== to.sampleCount || from.daylightMinutes !== to.daylightMinutes
    || Math.abs(from.minEast - to.minEast) > GRID_TOLERANCE_METRES
    || Math.abs(from.minNorth - to.minNorth) > GRID_TOLERANCE_METRES
    || Math.abs(from.cellSize - to.cellSize) * Math.max(to.rows, to.columns) > GRID_TOLERANCE_METRES
    || baseline.minutes.length !== to.shadowMinutes.length) return { status: 'grid' };
  if (baseline.designFingerprint === fingerprint(proposal.design)) return { status: 'baseline' };

  let cells = 0;
  let changeMinutes = 0;
  let baselineAbove = 0;
  let proposalAbove = 0;
  for (let index = 0; index < baseline.minutes.length; index++) {
    const before = baseline.minutes[index];
    const after = to.shadowMinutes[index];
    const outside = before === OUTSIDE;
    if (outside !== Number.isNaN(after)) return { status: 'grid' };
    if (outside) continue;
    if (!validMinutes(after, to.daylightMinutes)) return { status: 'grid' };
    cells++;
    changeMinutes += after - before;
    if (before > threshold) baselineAbove++;
    if (after > threshold) proposalAbove++;
  }
  if (cells === 0) return { status: 'grid' };

  const cellAreaM2 = to.cellSize ** 2;
  return {
    status: 'ready',
    averageChangeMinutes: changeMinutes / cells,
    baselineAreaM2: baselineAbove * cellAreaM2,
    proposalAreaM2: proposalAbove * cellAreaM2,
    point({ row, column }) {
      if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || column < 0
        || row >= to.rows || column >= to.columns) return null;
      const index = row * to.columns + column;
      const before = baseline.minutes[index];
      return before === OUTSIDE ? null : { before, after: to.shadowMinutes[index] };
    },
  };
}
