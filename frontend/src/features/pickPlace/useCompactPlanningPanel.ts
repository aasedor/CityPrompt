import { useSyncExternalStore } from 'react';

// At these sizes the planning card would otherwise be below the visible editing controls.
const compact = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px), (max-height: 1099px)');

function subscribe(notify: () => void) {
  if (!compact) return () => {};
  compact.addEventListener('change', notify);
  return () => compact.removeEventListener('change', notify);
}

const read = () => Boolean(compact && compact.matches);
export function useCompactPlanningPanel() {
  return useSyncExternalStore(subscribe, read, () => false);
}
