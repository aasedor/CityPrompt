import ShadowHoursWorker from './shadowHours.worker?worker&inline';
import type { ShadowHoursInput, ShadowHoursResult } from './shadowHours';
import type { ShadowHoursWorkerMessage } from './shadowHours.worker';

/** Takes ownership of the triangle buffer and terminates the worker when the signal aborts. */
export async function startShadowHours(
  input: ShadowHoursInput,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
): Promise<ShadowHoursResult> {
  signal.throwIfAborted();
  if (typeof Worker === 'undefined') throw new Error('Shadow duration requires a browser with Web Workers.');
  const buffer = input.triangles.buffer;
  if (!(buffer instanceof ArrayBuffer)) throw new Error('Shadow duration requires a transferable geometry buffer.');

  const worker = new ShadowHoursWorker();
  let abort = () => {};
  try {
    return await new Promise<ShadowHoursResult>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<ShadowHoursWorkerMessage>) => {
        if (signal.aborted) return;
        if (data.type === 'progress') onProgress(data.fraction);
        else if (data.type === 'result') resolve(data.result);
        else reject(new Error(data.message));
      };
      worker.onerror = () => reject(new Error('The shadow duration worker failed to start or stopped unexpectedly.'));
      worker.onmessageerror = () => reject(new Error('The shadow duration result could not be read.'));
      worker.postMessage(input, [buffer]);
    });
  } finally {
    signal.removeEventListener('abort', abort);
    worker.terminate();
  }
}
