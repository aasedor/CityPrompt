import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SHADOW_SEASONS, SHADOW_SHEET_HOURS, calgaryStudyInstant, daylightWindow, solarPosition, type StudyTime } from './solarPosition';
import ShadowCalendarControl from './ShadowCalendarControl';
import { downloadStudyPng } from './studyPng';
import { minuteLabel, type CaptureDesignShadows, type ShadowMode } from './shadowStudySettings';

const LAST_MINUTE = 1435;
const STEP = 5;
const button = 'min-h-11 rounded-md border border-slate-400 px-2 text-xs font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:opacity-50';
const modeLabel = { time: 'Shadows at a time', hours: 'Hours of shadow' };

export default function ShadowStudyPanel({
  time, onChange, mode = 'time', onModeChange, hoursControls, hoursLegend, capture, latitude, longitude,
  projectName, groundLabel,
}: {
  time: StudyTime;
  onChange: (time: StudyTime) => void;
  mode?: ShadowMode;
  onModeChange?: (mode: ShadowMode) => void;
  hoursControls?: ReactNode;
  hoursLegend?: string;
  capture?: CaptureDesignShadows;
  latitude: number;
  longitude: number;
  projectName?: string;
  groundLabel?: string;
}) {
  const [expanded, setExpanded] = useState(() => !window.matchMedia?.('(max-width: 639px)')?.matches);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState('');
  const pending = useRef<AbortController | null>(null);
  const animation = useRef<number | null>(null);
  const pausedAt = useRef<number | null>(null);
  const setting = useRef(onChange);
  setting.current = onChange;

  useEffect(() => () => {
    const controller = pending.current;
    pending.current = null;
    controller?.abort();
    if (animation.current !== null) cancelAnimationFrame(animation.current);
  }, []);

  const stop = () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    setPlaying(false);
  };
  const changeTime = (date: string, minutes: number) => {
    stop();
    pausedAt.current = null;
    onChange({ date, hour: Math.max(0, Math.min(LAST_MINUTE, minutes)) / 60 });
  };

  const daylight = useMemo(() => daylightWindow(time.date, latitude, longitude), [time.date, latitude, longitude]);
  const minutes = Math.round(time.hour * 60);
  const sun = solarPosition(calgaryStudyInstant(time), latitude, longitude);
  const play = () => {
    if (playing) {
      stop();
      return;
    }
    if (!daylight) return;
    const first = Math.ceil(daylight.sunrise / STEP) * STEP;
    const last = Math.floor(daylight.sunset / STEP) * STEP;
    const startAt = pausedAt.current ?? first;
    const duration = Math.max(1, 10_000 * (last - startAt) / Math.max(1, last - first));
    let begin: number | null = null;
    let previous = startAt;
    setting.current({ date: time.date, hour: startAt / 60 });
    setPlaying(true);
    const frame = (timestamp: number) => {
      begin ??= timestamp;
      const progress = Math.min(1, (timestamp - begin) / duration);
      const next = Math.min(last, startAt + STEP * Math.floor((last - startAt) * progress / STEP));
      if (next !== previous) {
        previous = next;
        pausedAt.current = next;
        setting.current({ date: time.date, hour: next / 60 });
      }
      if (progress >= 1) {
        animation.current = pausedAt.current = null;
        setPlaying(false);
      } else {
        animation.current = requestAnimationFrame(frame);
      }
    };
    animation.current = requestAnimationFrame(frame);
  };

  const download = async (format: 'view' | 'sheet' | 'seasonal') => {
    if (!capture || pending.current) return;
    stop();
    const controller = new AbortController();
    pending.current = controller;
    const hours = format === 'view' ? [time.hour] : SHADOW_SHEET_HOURS;
    const hoursMap = format === 'view' && mode === 'hours';
    const year = time.date.slice(0, 4);
    const dates = format === 'seasonal' ? SHADOW_SEASONS.map(([, day]) => year + '-' + day) : [time.date];
    const times = dates.flatMap(date => hours.map(hour => ({ date, hour })));
    setBusy(true);
    setStatus(format === 'seasonal' ? 'Preparing seasonal study…' : 'Capturing the shadow study…');
    try {
      if (format === 'seasonal') {
        const frames = await capture(times, controller.signal, {
          maxLongEdge: 900,
          onProgress: completed => setStatus('Capturing seasonal study · ' + completed + ' of ' + times.length),
        });
        controller.signal.throwIfAborted();
        setStatus('Preparing the PDF…');
        const { downloadSeasonalShadowPdf } = await import('./seasonalShadowPdf');
        await downloadSeasonalShadowPdf(frames, dates, projectName || 'CityPrompt proposal', groundLabel, controller.signal);
        setStatus('Seasonal PDF downloaded.');
        return;
      }
      const frames = await capture(hoursMap ? null : times, controller.signal);
      controller.signal.throwIfAborted();
      const suffix = format === 'sheet' ? 'four-times' : hoursMap ? 'hours' : minuteLabel(minutes).replace(':', '');
      await downloadStudyPng(frames.map((frame, index) => ({
        imageUrl: frame.imageUrl,
        label: hoursMap ? time.date + ' · ' + hoursLegend : time.date + ' · ' + minuteLabel(Math.round(hours[index] * 60)) + ' Alberta Time',
      })), 'design-shadows-' + time.date + '-' + suffix + '.png', {
        stamp: 'Shadows from your design only',
        legend: hoursMap ? modeLabel.hours + ' · Darker shading means more time in shadow'
          : modeLabel.time + ' · Dark overlay shows shadow',
      });
      setStatus('PNG downloaded.');
    } catch (error) {
      if (pending.current === controller) {
        setStatus(controller.signal.aborted ? 'Download cancelled.' : error instanceof Error ? error.message : 'The shadow study could not be captured.');
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  };

  const dayStart = (daylight?.sunrise ?? 0) * 100 / LAST_MINUTE;
  const dayEnd = (daylight?.sunset ?? 0) * 100 / LAST_MINUTE;
  const track = 'linear-gradient(to right, #cbd5e1 ' + dayStart + '%, #fbbf24 ' + dayStart + '% ' + dayEnd + '%, #cbd5e1 ' + dayEnd + '%)';
  return <section className="space-y-2 rounded-lg border border-slate-300 bg-white p-2" aria-label="Design shadow analysis">
    <h3 className="text-sm font-bold">Shadows from your design</h3>
    <p className="text-xs text-slate-700">Shows shadows cast by the buildings, parks and trees in your plan. Existing buildings and hills from the 3D map don't cast shadows here, so real shade near tall neighbours and slopes will be greater.</p>
    {groundLabel && <p className="text-xs text-slate-700">{groundLabel}</p>}
    <details open={expanded} onToggle={event => {
      setExpanded(event.currentTarget.open);
      if (!event.currentTarget.open && animation.current !== null) stop();
    }}>
      <summary className="cursor-pointer rounded py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-teal-800">Shadow controls</summary>
      <div className="space-y-3 pt-1">
        {onModeChange && <label className="block text-xs font-semibold">Analysis mode
          <select className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2" value={mode} disabled={busy}
            onChange={event => {
              stop();
              pausedAt.current = null;
              onModeChange(event.target.value as ShadowMode);
            }}>
            <option value="time">Shadows at a time</option>
            <option value="hours">Hours of shadow</option>
          </select>
        </label>}
        {mode === 'time' && <>
          <label className="block text-xs font-semibold">Time of day · Alberta Time <output className="float-right" aria-live="off">{minuteLabel(minutes)}</output>
            <span className="relative block">
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 top-1/2 h-2 -translate-y-1/2 rounded" style={{ background: track }}>
                {daylight && [dayStart, dayEnd].map(value => <span key={value} className="absolute top-0 h-2 w-px bg-slate-800" style={{ left: value + '%' }} />)}
              </span>
              <input type="range" min={0} max={LAST_MINUTE} step={STEP} value={minutes} disabled={busy}
                aria-label="Alberta Time" aria-valuetext={minuteLabel(minutes) + ' Alberta Time'}
                className="relative block h-10 w-full appearance-none bg-transparent accent-teal-800 focus-visible:outline-2 focus-visible:outline-teal-800"
                onChange={event => changeTime(time.date, Number(event.target.value))} />
            </span>
          </label>
          {daylight && <div className="flex flex-wrap justify-between gap-x-2 text-xs text-slate-700">
            <span>Sunrise {minuteLabel(daylight.sunrise)}</span>
            <span>Sunset {minuteLabel(daylight.sunset)}</span>
          </div>}
        </>}
        <ShadowCalendarControl date={time.date} onChange={date => changeTime(date, minutes)} disabled={busy} />
        {mode === 'time' ? <>
          <div className="grid grid-cols-[1fr_2fr_1fr] gap-1">
            <button type="button" className={button} aria-label="Previous 5 minutes" disabled={busy || minutes === 0}
              onClick={() => changeTime(time.date, minutes - STEP)}>−5</button>
            <button type="button" className={button} disabled={busy || !daylight} onClick={play}>{playing ? 'Pause' : 'Play daylight'}</button>
            <button type="button" className={button} aria-label="Next 5 minutes" disabled={busy || minutes === LAST_MINUTE}
              onClick={() => changeTime(time.date, minutes + STEP)}>+5</button>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-800">
            <span aria-hidden="true" className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-400">
              <span className="absolute top-0 text-[8px] font-bold">N</span>
              <span className="text-lg text-teal-900" style={{ transform: 'rotate(' + sun.azimuth + 'deg)' }}>↑</span>
            </span>
            <span>Azimuth {sun.azimuth.toFixed(1)}°<br />Elevation {sun.elevation.toFixed(1)}°</span>
          </div>
          {sun.elevation <= 0 && <p className="text-xs text-slate-700">The sun is below the horizon.</p>}
        </> : hoursControls}
        <div className="grid grid-cols-2 gap-1">
          <button type="button" className={button} disabled={!capture || busy || (mode === 'hours' && !hoursLegend)} onClick={() => void download('view')}>Download PNG</button>
          <button type="button" className={button} disabled={!capture || busy} onClick={() => void download('sheet')}>Download 4-up</button>
          <button type="button" className={button + ' col-span-2'} disabled={!capture || busy}
            onClick={() => void download('seasonal')}>Download seasonal PDF</button>
        </div>
        {busy && <button type="button" className={button} onClick={() => pending.current?.abort()}>Cancel download</button>}
        {status && <p role="status" className="text-xs text-slate-700">{status}</p>}
      </div>
    </details>
  </section>;
}
