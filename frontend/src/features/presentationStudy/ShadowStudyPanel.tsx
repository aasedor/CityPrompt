import { useEffect, useRef, useState } from 'react';
import { SHADOW_SHEET_HOURS, calgaryStudyInstant, solarPosition, type StudyTime } from './solarPosition';
import { downloadStudyPng } from './studyPng';
import type { EditorFrame } from '@/components/viewer/globe/direct3dCapture';

const PRESETS = [['21 Mar', '03-21'], ['21 Jun', '06-21'], ['21 Sep', '09-21'], ['21 Dec', '12-21']];
const button = 'min-h-10 rounded-md border border-slate-300 px-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50';
const timeLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

export default function ShadowStudyPanel({ time, onChange, capture, latitude, longitude }: {
  time: StudyTime | null;
  onChange: (time: StudyTime | null) => void;
  capture?: (times: StudyTime[], signal: AbortSignal) => Promise<EditorFrame[]>;
  latitude: number;
  longitude: number;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const open = () => {
    setStatus('');
    onChange(time ? null : { date: `${new Date().getFullYear()}-06-21`, hour: 12 });
  };
  const download = async (sheet: boolean) => {
    if (!time || !capture || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const hours = sheet ? SHADOW_SHEET_HOURS : [time.hour];
    setBusy(true);
    setStatus(sheet ? 'Capturing four views…' : 'Capturing shadows…');
    try {
      const frames = await capture(hours.map(hour => ({ date: time.date, hour })), controller.signal);
      if (controller.signal.aborted) return;
      await downloadStudyPng(frames.map((frame, index) => ({
        imageUrl: frame.imageUrl,
        label: `${time.date} · ${timeLabel(hours[index])} Calgary · Google Maps context`,
      })), `shadow-study-${time.date}${sheet ? '-four-times' : '-' + time.hour}.png`);
      setStatus('PNG downloaded.');
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'The shadow study could not be captured.');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  const sun = time ? solarPosition(calgaryStudyInstant(time), latitude, longitude) : null;
  return <div className="space-y-2 rounded-lg border border-slate-300 p-2">
    <button type="button" className={`${button} w-full`} aria-expanded={Boolean(time)} onClick={open} disabled={busy}>Shadows</button>
    {time && <>
      <label className="block text-xs font-medium">Study date
        <input type="date" value={time.date} className="mt-1 block w-full rounded border border-slate-300 p-1"
          disabled={busy} onChange={event => { if (event.target.value) onChange({ ...time, date: event.target.value }); }} />
      </label>
      <div className="grid grid-cols-2 gap-1">
        {PRESETS.map(([label, date]) => <button key={date} type="button" className={button} disabled={busy}
          onClick={() => onChange({ ...time, date: `${time.date.slice(0, 4)}-${date}` })}>{label}</button>)}
      </div>
      <label className="block text-xs font-medium">Time in Calgary <output className="float-right">{timeLabel(time.hour)}</output>
        <input type="range" min={9} max={17} step={1} value={time.hour} disabled={busy}
          aria-label="Time in Calgary" aria-valuetext={timeLabel(time.hour)} className="block w-full accent-teal-800"
          onChange={event => onChange({ ...time, hour: Number(event.target.value) })} />
      </label>
      <p className="text-xs text-slate-700">Shadows from existing buildings are not shown.</p>
      {sun && sun.elevation <= 0 && <p className="text-xs text-slate-700">The sun is below the horizon.</p>}
      <div className="grid grid-cols-2 gap-1">
        <button type="button" className={button} disabled={!capture || busy} onClick={() => void download(false)}>Download PNG</button>
        <button type="button" className={button} disabled={!capture || busy} onClick={() => void download(true)}>Download 4-up</button>
      </div>
      {status && <p role="status" className="text-xs text-slate-700">{status}</p>}
    </>}
  </div>;
}
