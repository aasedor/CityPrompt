import { expect, it, vi } from 'vitest';
import { Texture } from 'three';
import { PolicyMapTextureCache } from './policyMapTextures';

const smallTexture = () => new Texture(Object.assign(document.createElement('canvas'), { width: 8, height: 8 }));

it('reuses decoded maps and evicts only the least recently used unmounted maps', async () => {
  const load = vi.fn(async () => smallTexture());
  const cache = new PolicyMapTextureCache(load, 360);
  const overview = cache.acquire('overview');
  const first = await overview.texture;
  const dispose = vi.spyOn(first, 'dispose');
  const repeat = cache.acquire('overview');
  expect(await repeat.texture).toBe(first);
  repeat.release();
  expect(load).toHaveBeenCalledTimes(1);
  const detail = cache.acquire('detail');
  await detail.texture;
  expect(dispose).not.toHaveBeenCalled();
  overview.release();
  expect(dispose).toHaveBeenCalledOnce();
  detail.release();
  const retried = cache.acquire('overview');
  expect(await retried.texture).not.toBe(first);
  retried.release();
});

it('allows a failed texture request to be retried', async () => {
  const load = vi.fn(async () => smallTexture()).mockRejectedValueOnce(new Error('offline'));
  const cache = new PolicyMapTextureCache(load);
  const first = cache.acquire('map');
  await expect(first.texture).rejects.toThrow('offline');
  first.release();
  const next = cache.acquire('map');
  await expect(next.texture).resolves.toBeInstanceOf(Texture);
  next.release();
});
