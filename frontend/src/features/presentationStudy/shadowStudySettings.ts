import { useCallback, useEffect, useState } from 'react';
import { useAuthStore } from '@/store';
import { readBrowserPreference, writeBrowserPreference } from '@/utils/browserPreferences';
import type { ShadowHoursResult } from './shadowHours';
import type { StudyTime } from './solarPosition';
import type { EditorFrame } from '@/components/viewer/globe/direct3dCapture';

export type ShadowMode = 'time' | 'hours';

export interface ShadowSettings {
  time: StudyTime;
  mode: ShadowMode;
  areaId: string;
  start: number;
  end: number;
  threshold: number;
}

export interface ShadowArea {
  id: string;
  label: string;
  coordinates: readonly (readonly [number, number])[];
}

export interface ShadowCell {
  column: number;
  row: number;
}

export interface ShadowHoursRun {
  design: string;
  settings: ShadowSettings;
  area: ShadowArea;
  grid: ShadowHoursResult;
}

export type CalculateShadowHours = (
  request: { area: ShadowArea; date: string; start: number; end: number },
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) => Promise<ShadowHoursResult>;

export interface ShadowHoursView {
  grid: ShadowHoursResult;
  threshold: number;
  cell: ShadowCell | null;
  onInspect: (cell: ShadowCell | null) => void;
}

export interface ShadowStudyFrame extends EditorFrame {
  diagram?: {
    outline: readonly (readonly [number, number])[];
    metresPerPixel?: number;
    northRadians?: number;
  };
}

export type CaptureDesignShadows = (
  times: StudyTime[] | null,
  signal: AbortSignal,
  options?: { maxLongEdge?: number; onProgress?: (completed: number) => void },
) => Promise<ShadowStudyFrame[]>;

export function minuteLabel(minutes: number): string {
  const hour = String(Math.floor(minutes / 60)).padStart(2, '0');
  return hour + ':' + String(minutes % 60).padStart(2, '0');
}

export function readShadowSettings(key: string | null): ShadowSettings {
  const initial: ShadowSettings = {
    time: { date: new Date(Date.now() - 6 * 3600000).getUTCFullYear() + '-06-21', hour: 12 },
    mode: 'time', areaId: 'site', start: 600, end: 960, threshold: 0,
  };
  if (!key) return initial;
  try {
    const saved = JSON.parse(readBrowserPreference(key) ?? 'null') as Partial<ShadowSettings> | null;
    if (!saved) return initial;
    const time = saved.time;
    const date = time?.date;
    const minute = Math.round((time?.hour ?? -1) * 60);
    const valid = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && minute >= 0 && minute <= 1435
      && minute % 5 === 0 && new Date(date).toISOString().startsWith(date);
    const hours = [saved.start, saved.end].every(value => Number.isInteger(value) && value! >= 0 && value! <= 1439);
    return {
      time: valid ? { date, hour: minute / 60 } : initial.time,
      mode: saved.mode === 'hours' ? 'hours' : 'time',
      areaId: typeof saved.areaId === 'string' ? saved.areaId : initial.areaId,
      start: hours ? saved.start! : initial.start,
      end: hours ? saved.end! : initial.end,
      threshold: Number.isFinite(saved.threshold) && saved.threshold! >= 0 ? saved.threshold! : 0,
    };
  } catch {
    return initial;
  }
}

function useStoredShadowSettings(key: string | null) {
  const [record, remember] = useState(() => ({ key, settings: readShadowSettings(key) }));
  const update = useCallback((settings: ShadowSettings) => {
    remember({ key, settings });
    if (key) writeBrowserPreference(key, JSON.stringify(settings));
  }, [key]);
  return [record.key === key ? record.settings : readShadowSettings(key), update] as const;
}

function useEnabledShadowTool(projectId: string | undefined) {
  const userId = useAuthStore(state => state.user?.id);
  const key = projectId ? 'cityprompt:design-shadows:' + (userId ?? 'local') + ':' + projectId : null;
  const [shadowSettings, setShadowSettings] = useStoredShadowSettings(key);
  const [shadowOpen, setShadowOpen] = useState(false);
  const [shadowRun, setShadowRun] = useState<{ projectId: string | undefined; value: ShadowHoursRun } | null>(null);
  const [shadowCell, setShadowCell] = useState<ShadowCell | null>(null);
  useEffect(() => { setShadowOpen(false); }, [projectId]);
  const comparisonKey = key ? key + ':baseline' : undefined;
  return { shadowSettings, setShadowSettings, shadowOpen, setShadowOpen, shadowRun, setShadowRun, shadowCell, setShadowCell, comparisonKey };
}

export const useShadowTool = import.meta.env.VITE_SHADOW_STUDY === '1'
  ? useEnabledShadowTool : () => null;

export function currentShadowHours(run: ShadowHoursRun | null, settings: ShadowSettings, design: string) {
  return Boolean(run && run.design === design && run.area.id === settings.areaId
    && run.settings.time.date === settings.time.date && run.settings.start === settings.start && run.settings.end === settings.end);
}
