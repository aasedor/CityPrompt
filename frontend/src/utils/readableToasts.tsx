import toast, { Toaster, ToastBar, type ToastOptions } from 'react-hot-toast';

/** Errors stay long enough to read and act on; students reported having to
 * repeat an action three times to finish reading a placement message. */
export const ERROR_TOAST_MS = 12_000;
export const SUCCESS_TOAST_MS = 4_000;

/** Repeating the same failed action replaces the visible message instead of
 * stacking copies. An explicit id from the caller always wins. */
export function readableErrorOptions(message: unknown, options?: ToastOptions): ToastOptions | undefined {
  if (options?.id || typeof message !== 'string' || !message.trim()) return options;
  return { ...options, id: `error:${message.trim()}` };
}

let installed = false;
export function installReadableErrorToasts(): void {
  if (installed) return;
  installed = true;
  const original = toast.error;
  toast.error = ((message: Parameters<typeof toast.error>[0], options?: ToastOptions) =>
    original(message, readableErrorOptions(message, options))) as typeof toast.error;
}

/** App toaster: errors persist and every non-loading toast has a close button. */
export function ReadableToaster() {
  return <Toaster position="bottom-right" toastOptions={{
    success: { duration: SUCCESS_TOAST_MS },
    error: { duration: ERROR_TOAST_MS },
  }}>
    {(t) => <ToastBar toast={t}>
      {({ icon, message }) => <>
        {icon}
        {message}
        {t.type !== 'loading' && <button type="button" aria-label="Dismiss message"
          className="ml-1 min-h-8 min-w-8 rounded-md text-base leading-none text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-700"
          onClick={() => toast.dismiss(t.id)}>×</button>}
      </>}
    </ToastBar>}
  </Toaster>;
}
