import { CountChart } from './MetricCharts';
import type { TimeSeriesResponse } from '@/services/api';

interface Props {
  data: TimeSeriesResponse | null;
}

function formatDate(dateStr: string, granularity: string): string {
  const d = new Date(dateStr);
  if (granularity === 'month') return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  if (granularity === 'week') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function UserGrowthChart({ data }: Props) {
  if (!data) return null;

  const chartData = data.data.map((pt) => ({
    period: formatDate(pt.period, data.granularity),
    count: pt.count,
  }));

  return (
    <div className="card">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-primary-950/60">User Growth</h3>
        <span className="text-xs text-primary-950/50">{data.total_in_range} new users</span>
      </div>
      <div className="h-64">
        <CountChart label="Signups" periods={chartData.map(point => point.period)}
          series={[{ name: 'Signups', color: '#4e539a', values: chartData.map(point => point.count) }]} />
      </div>
    </div>
  );
}
