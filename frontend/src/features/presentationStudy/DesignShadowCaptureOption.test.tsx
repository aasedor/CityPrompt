import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobeAIRenderPanel } from '@/components/viewer/globe/GlobeAIRenderPanel';
import { StreetViewPanel } from '@/components/viewer/StreetViewPanel';
import { useAuthStore, useViewerStore } from '@/store';
import type { SiteZone } from '@/types';
import type { StudyTime } from './solarPosition';

vi.mock('@/components/viewer/globe/RecoverImageAttempts', () => ({ RecoverImageAttempts: () => null }));
vi.mock('@/components/viewer/globe/useDirect3DRender', async importOriginal => ({
  ...await importOriginal<typeof import('@/components/viewer/globe/useDirect3DRender')>(),
  useDirect3DRender: () => ({ renderDirect3D: vi.fn() }),
}));
vi.mock('@/components/viewer/useImageModelChoice', () => ({
  useImageModelChoice: () => ({
    imageModel: 'gpt-image-2',
    setImageModel: vi.fn(),
    availability: {
      default_model: 'gpt-image-2', credit_balance: 1000, credit_exempt: false,
      models: [{ id: 'gpt-image-2', available: true, minimum_credit_cost: 33 }],
    },
  }),
}));
vi.mock('@/services/api', async importOriginal => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return { ...actual, rendersApi: { ...actual.rendersApi, list: vi.fn().mockResolvedValue([]) } };
});

const winterTime: StudyTime = { date: '2027-12-21', hour: 16.25 };
const siteZones: SiteZone[] = [{
  id: 'park', zone_type: 'green_space', project_id: 'shadow-test',
  coordinates: [[-114.08, 51.04], [-114.079, 51.04], [-114.079, 51.041], [-114.08, 51.041]],
  color: '#abcdef', sort_order: 0, created_at: '2026-10-29', updated_at: '2026-10-29',
  properties: { community_3d: {
    schema_version: 1, state: 'compiled', kind: 'park', generator: 'park_kit',
    compiled_at: '2026-10-29', source_hash: 'a'.repeat(64), representation_hash: 'b'.repeat(64),
  } },
}];

beforeEach(() => {
  vi.stubEnv('VITE_ENABLE_CLASSIC_POLYGON_RENDER', 'false');
  vi.stubEnv('VITE_SHADOW_STUDY', '1');
  useAuthStore.setState({
    user: { id: 'editor', email: 'editor@example.test', role: 'editor', is_active: true,
      render_credits: 1000, created_at: '2026-10-29' },
    isAuthenticated: true, isLoading: false,
  });
  useViewerStore.setState({ streetViewPegman: { position: [-114.08, 51.04], angle: 0, isGenerating: false } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const panels = [
  { view: 'aerial', preview: 'Check source details', export: 'Export current 3D view · free' },
  { view: 'street', preview: 'Preview 3D view', export: null },
] as const;

async function show(view: typeof panels[number]['view'], time?: StudyTime, native = true) {
  // Stop at the capture boundary before any provider dispatch.
  const capture = vi.fn().mockRejectedValue(new Error('Capture stopped for this test'));
  const client = new QueryClient();
  await act(async () => {
    render(<QueryClientProvider client={client}>
      {view === 'aerial'
        ? <GlobeAIRenderPanel canvas={document.createElement('canvas')} camera={new THREE.PerspectiveCamera()}
            buildings={[]} terrainHeight={0} siteZones={siteZones} projectId="shadow-test"
            captureDirect3D={native ? capture : undefined} shadowCaptureTime={time} />
        : <StreetViewPanel siteZones={siteZones} projectId="shadow-test" detailsRevision={0}
            globeCapture={native ? capture : undefined} shadowCaptureTime={time} />}
    </QueryClientProvider>);
  });
  return capture;
}

const optionLabel = 'Include design shadows';

async function clickAction(name: string) {
  const button = screen.getByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  await act(async () => { fireEvent.click(button); });
}

describe.each(panels)('design shadows in the $view panel', ({ view, preview, export: exportSource }) => {
  it('keeps the ordinary native preview when the classroom switch is off', async () => {
    vi.stubEnv('VITE_SHADOW_STUDY', '0');
    const capture = await show(view, winterTime);
    expect(screen.queryByRole('checkbox', { name: optionLabel })).not.toBeInTheDocument();
    await clickAction(preview);
    expect(capture.mock.lastCall?.[0]).not.toHaveProperty('designShadowTime');
  });

  it('hides the option without a study time', async () => {
    await show(view);
    expect(screen.queryByRole('checkbox', { name: optionLabel })).not.toBeInTheDocument();
  });

  it('hides the option without a native capture', async () => {
    await show(view, winterTime, false);
    expect(screen.queryByRole('checkbox', { name: optionLabel })).not.toBeInTheDocument();
  });

  it('forwards the checked time to both the free and paid native actions', async () => {
    const capture = await show(view, winterTime);
    const option = screen.getByRole('checkbox', { name: optionLabel });
    expect(option).not.toBeChecked();
    expect(option).toHaveAccessibleDescription('2027-12-21 · 16:15 Alberta Time');

    await clickAction(preview);
    expect(capture.mock.lastCall?.[0]).not.toHaveProperty('designShadowTime');
    await clickAction('Render');
    expect(capture.mock.lastCall?.[0]).not.toHaveProperty('designShadowTime');
    expect(capture).toHaveBeenCalledTimes(2);

    fireEvent.click(option);
    expect(option).toBeChecked();
    await clickAction(preview);
    expect(capture.mock.lastCall?.[0]?.designShadowTime).toEqual(winterTime);
    if (exportSource) {
      await clickAction(exportSource);
      expect(capture.mock.lastCall?.[0]?.designShadowTime).toEqual(winterTime);
    }
    await clickAction('Render');
    expect(capture.mock.lastCall?.[0]?.designShadowTime).toEqual(winterTime);
    expect(capture).toHaveBeenCalledTimes(exportSource ? 5 : 4);
  });
});
