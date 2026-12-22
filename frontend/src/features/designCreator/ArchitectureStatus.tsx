import { useEffect, useState } from 'react';
import { api, authApi } from '@/services/api';
import { useAuthStore } from '@/store';

export function refreshArchitectureCredits() {
  const account = useAuthStore.getState().user?.id;
  if (!account) return;
  void authApi
    .me()
    .then((user) => {
      const state = useAuthStore.getState();
      if (state.user?.id === account && user.id === account) state.setUser(user);
    })
    .catch(() => {
      /* Keep the last visible balance if the network is down. */
    });
}

// Poll only while a recently submitted model is running and the dialog is closed.
export function ArchitectureStatus({
  projectId,
  id,
  onOpen,
}: {
  projectId: string;
  id: string;
  onOpen: () => void;
}) {
  const [label, setLabel] = useState('Generating building…');
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const { data } = await api.get('/api/v1/architecture/' + projectId + '/jobs');
        if (stopped) return;
        const current = data.jobs.find((item: { id: string }) => item.id === id);
        if (!current) return;
        if (['ready', 'failed', 'cancelled'].includes(current.stage)) {
          setLabel(
            current.stage === 'ready'
              ? 'Building ready · Open Your models'
              : current.stage === 'failed'
                ? 'Generation failed · Review'
                : 'Generation cancelled',
          );
          refreshArchitectureCredits();
          return;
        }
      } catch {
        if (!stopped) setLabel('Reconnect to check your building');
      }
      if (!stopped) timer = setTimeout(check, 6000);
    }
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, projectId]);
  return (
    <div role="status">
      <button
        className="min-h-11 w-full rounded-lg bg-lime-100 px-2 text-sm font-bold"
        type="button"
        onClick={onOpen}
      >
        {label}
      </button>
    </div>
  );
}
