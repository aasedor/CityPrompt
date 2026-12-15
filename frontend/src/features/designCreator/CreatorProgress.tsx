import { useEffect, useRef, useState } from 'react';
import { api } from '@/services/api';

type Stage = 'preparing' | 'research' | 'references' | 'design' | 'finishing';

type Props = {
  progressUrl?: string;
  kind: 'building' | 'park';
  research: boolean;
  editing?: boolean;
  fitted?: boolean;
};

export function CreatorProgress({ progressUrl, kind, research, editing, fitted }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>('preparing');
  const [elapsed, setElapsed] = useState(0);
  const [offline, setOffline] = useState(!progressUrl);

  useEffect(() => {
    // On phones the progress panel replaces a much shorter submit button.
    // Reveal the whole panel once, without moving focus on later updates.
    panel.current?.scrollIntoView?.({ block: 'nearest' });
    const start = Date.now();
    const tick = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function readStage() {
      if (!progressUrl || controller.signal.aborted) return;
      let next = 2500;
      try {
        const { data } = await api.get<{ stage: Stage }>(progressUrl, {
          signal: controller.signal,
          timeout: 6000,
        });
        if (controller.signal.aborted) return;
        setStage(data.stage);
        setOffline(false);
        if (data.stage === 'finishing') return;
      } catch {
        if (controller.signal.aborted) return;
        setOffline(true);
        next = 6000;
      }
      timer = setTimeout(readStage, next);
    }
    if (progressUrl) timer = setTimeout(readStage, 900);
    return () => {
      clearInterval(tick);
      clearTimeout(timer);
      controller.abort();
    };
  }, [progressUrl]);

  const phases: Stage[] = research
    ? ['preparing', 'research', 'references', 'design', 'finishing']
    : ['preparing', 'design', 'finishing'];
  const labels: Record<Stage, string> = {
    preparing: 'Preparing your request',
    research: kind === 'park' ? 'Looking up park references' : 'Looking up building references',
    references: 'Reviewing search results',
    design: editing
      ? 'Updating the marked design'
      : kind === 'building'
        ? 'Designing the building form and façades'
        : fitted
          ? 'Fitting paths and planting to your site'
          : 'Designing paths and planting',
    finishing: 'Receiving the result',
  };
  const step = phases.indexOf(stage);
  const known = !offline && step >= 0;
  const label = known ? labels[stage] : 'Waiting for your ' + kind + ' design';
  return (
    <div ref={panel} className="my-3 scroll-my-4 rounded-xl border border-teal-200 bg-white px-3 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p role="status" aria-atomic="true" className="font-bold text-teal-950">
          {label}
        </p>
        <span className="text-xs tabular-nums text-slate-600" aria-label="Elapsed time">
          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={kind === 'park' ? 'Park creation' : 'Building creation'}
        aria-valuemin={0}
        aria-valuemax={phases.length}
        aria-valuenow={known ? step : undefined}
        aria-valuetext={known ? 'Step ' + (step + 1) + ' of ' + phases.length + ' · ' + label : label}
        className="my-2 flex gap-1"
      >
        {phases.map((part, i) => (
          <span
            key={part}
            className={
              'h-2 flex-1 rounded-full ' +
              (!known || i === step
                ? 'bg-teal-500 motion-safe:animate-pulse'
                : i < step
                  ? 'bg-teal-800'
                  : 'bg-slate-200')
            }
          />
        ))}
      </div>
      <p className="text-xs text-slate-600">
        {known && (
          <strong>
            Step {step + 1} of {phases.length} ·{' '}
          </strong>
        )}
        {offline && progressUrl
          ? 'Live updates paused. Your request is still open.'
          : 'Keep this window open. This can take a few minutes.'}
      </p>
    </div>
  );
}
