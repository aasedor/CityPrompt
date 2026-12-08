import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { classifyRenderer, GpuAdviceNotice, gpuAdviceNeeded, LOW_FPS } from './gpuAdvice';

describe('GPU advice', () => {
  it.each([
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete'],
    ['ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete'],
    ['Apple M2', 'discrete'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'software'],
    [null, 'unknown'],
  ])('classifies %s as %s', (renderer, kind) => {
    expect(classifyRenderer(renderer)).toBe(kind);
  });

  it('advises on slow frames or software drawing, never after dismissal or on a fast discrete GPU', () => {
    expect(gpuAdviceNeeded({ renderer: 'x', kind: 'discrete', fps: LOW_FPS - 1 }, false)).toBe(true);
    expect(gpuAdviceNeeded({ renderer: 'x', kind: 'software', fps: 55 }, false)).toBe(true);
    expect(gpuAdviceNeeded({ renderer: 'x', kind: 'integrated', fps: 45 }, false)).toBe(false);
    expect(gpuAdviceNeeded({ renderer: 'x', kind: 'discrete', fps: 60 }, false)).toBe(false);
    expect(gpuAdviceNeeded({ renderer: 'x', kind: 'software', fps: 5 }, true)).toBe(false);
    expect(gpuAdviceNeeded(null, false)).toBe(false);
  });

  it('offers Economy detail and the graphics-card steps', () => {
    const economy = vi.fn(), dismiss = vi.fn();
    render(<GpuAdviceNotice check={{ renderer: 'Intel UHD', kind: 'integrated', fps: 12 }} quality="balanced" onEconomy={economy} onDismiss={dismiss} />);
    expect(screen.getByRole('status', { name: '3D performance tip' })).toHaveTextContent('about 12 frames per second');
    fireEvent.click(screen.getByRole('button', { name: 'Use Economy 3D detail' }));
    expect(economy).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Use the faster graphics card' }));
    expect(screen.getByText(/High performance/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(dismiss).toHaveBeenCalledOnce();
  });
});
