import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { EditorFrame } from '@/components/viewer/globe/direct3dCapture';
import type { SavedRender } from '@/types';
import BeforeAfterPanel from './BeforeAfterPanel';

vi.mock('@/services/api', () => ({ resolveApiFileUrl: (url: string) => url }));

const frame: EditorFrame = {
  width: 960, height: 700, imageUrl: 'data:image/png;base64,c291cmNl',
  camera: {
    projection: 'perspective', position: [10, 20, 30], quaternion: [0, 0, 0, 1],
    projection_matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -2, 0],
    matrix_world: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1],
  },
};
const saved: SavedRender = {
  id: 'render', image_url: '/image.png', provenance_url: '/camera.json',
  camera_revision_sha256: 'verified-camera', style: 'Photo', prompt: '', created_at: '2026-12-10T15:00:00Z',
};

afterEach(() => vi.unstubAllGlobals());

it('swaps either side for a saved view and preserves the current image on a camera mismatch', async () => {
  let camera = frame.camera;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url === saved.provenance_url
    ? { ok: true, json: async () => ({ capture: { camera } }) }
    : { ok: true, blob: async () => new Blob(['image']) }));
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:asset'; }
    static revokeObjectURL() {}
  });
  vi.stubGlobal('Image', class {
    naturalWidth = frame.width;
    naturalHeight = frame.height;
    async decode() {}
  });
  const capture = vi.fn(async () => ({ proposed: frame, existing: frame }));
  render(<BeforeAfterPanel capture={capture} savedRenders={[saved]} />);
  const before = await screen.findByLabelText('Before image');
  fireEvent.change(before, { target: { value: saved.id } });
  await waitFor(() => expect(screen.getByRole('img', { name: 'Before view' })).toHaveAttribute('src', 'blob:asset'));
  const after = screen.getByLabelText('After image');
  camera = { ...frame.camera, position: [10, 20, 80] };
  fireEvent.change(after, { target: { value: saved.id } });
  expect(await screen.findByText('Choose an image saved at this same camera position and framing.')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'After view' })).toHaveAttribute('src', frame.imageUrl);
  camera = frame.camera;
  fireEvent.change(after, { target: { value: saved.id } });
  await waitFor(() => expect(screen.getByRole('img', { name: 'After view' })).toHaveAttribute('src', 'blob:asset'));
  expect(capture).toHaveBeenCalledOnce();
});
