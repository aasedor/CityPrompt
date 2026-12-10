import { calculateShadowHours, type ShadowHoursInput, type ShadowHoursResult } from './shadowHours';

export type ShadowHoursWorkerMessage =
  | { type: 'progress'; fraction: number }
  | { type: 'result'; result: ShadowHoursResult }
  | { type: 'error'; message: string };

const scope = self as unknown as Pick<Worker, 'onmessage' | 'postMessage'>;
scope.onmessage = ({ data }: MessageEvent<ShadowHoursInput>) => {
  try {
    let lastUpdate = -Infinity;
    const result = calculateShadowHours(data, (fraction) => {
      const now = performance.now();
      if (fraction !== 0 && fraction !== 1 && now - lastUpdate < 50) return;
      lastUpdate = now;
      scope.postMessage({ type: 'progress', fraction } satisfies ShadowHoursWorkerMessage);
    });
    scope.postMessage(
      { type: 'result', result } satisfies ShadowHoursWorkerMessage,
      [result.shadowMinutes.buffer],
    );
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : 'Shadow duration calculation failed.',
    } satisfies ShadowHoursWorkerMessage);
  }
};
