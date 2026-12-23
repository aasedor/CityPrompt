import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { Copy, X } from 'lucide-react';

type Props = { dialog:RefObject<HTMLDialogElement>; title:string; url:string; stop?:number; children:ReactNode };

export function ShareDialog({dialog, title, url, stop, children}:Props) {
  const address = useRef<HTMLInputElement>(null);
  const [message, announce] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      announce('Link copied');
    } catch {
      address.current?.focus();
      address.current?.select();
      announce('Copy the selected link from the address field.');
    }
  }
  return <dialog ref={dialog} className="hs-info" aria-labelledby="hv-share-title" onClose={() => announce('')}>
    <button className="hs-close" aria-label="Close sharing" onClick={() => dialog.current?.close()}><X/></button>
    <small>Hidden Valley{stop ? ' · C-10'+stop : ' · All locations'}</small>
    <h2 id="hv-share-title">Share {title}</h2>
    <p>Anyone with the link can open all seven locations without signing in.</p>
    <p>{children}</p>
    <div className="hs-copy">
      <input ref={address} readOnly value={url} aria-label="Review link" onFocus={e => e.currentTarget.select()}/>
      <button onClick={() => void copy()}><Copy/>Copy link</button>
    </div>
    <p role="status">{message}</p>
  </dialog>;
}
