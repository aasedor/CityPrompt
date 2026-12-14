import { CountChart } from './MetricCharts';
import type { CreationTrendsResponse } from '@/services/api';

interface Props {
  data: CreationTrendsResponse | null;
}

function formatDate(dateStr: string, granularity: string): string {
  const d = new Date(dateStr);
  if (granularity === 'month') return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  if (granularity === 'week') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function CreationTrendsChart({ data }: Props) {
  if (!data) return null;

  // Merge projects and buildings into a unified dataset keyed by period
  const periodMap = new Map<string, { period: string; projects: number; buildings: number }>();

  for (const pt of data.projects) {
    const label = formatDate(pt.period, data.granularity);
    const entry = periodMap.get(label) || { period: label, projects: 0, buildings: 0 };
    entry.projects = pt.count;
    periodMap.set(label, entry);
  }

  for (const pt of data.buildings) {
    const label = formatDate(pt.period, data.granularity);
    const entry = periodMap.get(label) || { period: label, projects: 0, buildings: 0 };
    entry.buildings = pt.count;
    periodMap.set(label, entry);
  }

  const chartData = Array.from(periodMap.values());

  return (
    <div className="card">
      <h3 className="mb-4 text-sm font-semibold text-primary-950/60">Creation Trends</h3>
      <div className="h-64">
        <CountChart label="Creation Trends" periods={chartData.map(point => point.period)}
          series={[
            { name: 'Projects', color: '#22c55e', values: chartData.map(point => point.projects) },
            { name: 'Buildings', color: '#a855f7', values: chartData.map(point => point.buildings) },
          ]} />
      </div>
    </div>
  );
}
