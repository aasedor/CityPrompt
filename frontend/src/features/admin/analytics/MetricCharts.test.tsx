import { expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ActiveUsersChart } from './ActiveUsersChart';
import { CreationTrendsChart } from './CreationTrendsChart';
import { GenerationStatsWidget } from './GenerationStatsWidget';
import { UserGrowthChart } from './UserGrowthChart';

const range = { range: '7d', granularity: 'day' };
const first = { period: '2026-12-01T12:00:00Z', count: 7 };
const last = { period: '2026-12-02T12:00:00Z', count: 3 };

it('exposes the values of both user charts, including a single sample and all-zero data', () => {
  const { container } = render(<>
    <ActiveUsersChart data={{ ...range, total_in_range: 7, data: [first] }} />
    <UserGrowthChart data={{ ...range, total_in_range: 0, data: [{ ...first, count: 0 }] }} />
  </>);
  expect(screen.getByRole('button', { name: /Active Users 7/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Signups 0/ })).toBeTruthy();
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});

it('keeps the two creation metrics aligned and exposes individual periods by keyboard and pointer', () => {
  render(<CreationTrendsChart data={{ ...range, projects: [first], buildings: [last] }} />);
  const a = screen.getByRole('button', { name: /Projects 7 · Buildings 0/ });
  const b = screen.getByRole('button', { name: /Projects 0 · Buildings 3/ });
  fireEvent.mouseEnter(a);
  expect(screen.getByRole('tooltip').textContent).toContain('Projects 7');
  fireEvent.keyDown(a, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(b);
  expect(screen.getByRole('tooltip').textContent).toContain('Buildings 3');
  fireEvent.keyDown(b, { key: 'Escape' });
  expect(screen.queryByRole('tooltip')).toBeNull();
});

it('shows aggregated statuses, retains unfamiliar states and handles an empty engine list', () => {
  const stats = { range: '7d', total_generations: 6, success_rate: 83.3 };
  const { container, rerender } = render(<GenerationStatsWidget data={{ ...stats,
    by_engine: { one: { completed: 2 }, two: { completed: 3, queued: 1 } } }} />);
  expect(screen.getByRole('button', { name: /completed 5/ })).toBeTruthy();
  fireEvent.mouseEnter(screen.getByRole('button', { name: /queued 1/ }));
  expect(container.querySelector('svg text')?.textContent).toBe('1');
  rerender(<GenerationStatsWidget data={{ ...stats, total_generations: 0, by_engine: {} }} />);
  expect(container.querySelector('svg text')?.textContent).toBe('0');
  expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
});
