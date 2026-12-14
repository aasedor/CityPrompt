import { useCallback, useState } from 'react';
import { RenderStyleGuide } from './RenderStyleGuide';
import type { RenderStyleGuideProps } from './renderStyleGuideData';

/** Keep the dialog available with the render tools. Example images load on demand. */
export function RenderStyleGuideButton({disabled, className = '', ...props}: RenderStyleGuideProps & {disabled?: boolean; className?: string}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)} className={`min-h-11 text-left text-sm font-semibold underline underline-offset-4 disabled:opacity-40 ${className}`}>
      Compare styles & examples
    </button>
    {open && <RenderStyleGuide {...props} onClose={close} />}
  </>;
}
