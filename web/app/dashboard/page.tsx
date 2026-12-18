'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { reportsApi, DashboardStats } from '@/lib/api';

type ChartRange = number;

export default function DashboardPage() {
  const t = useTranslations();
  const router = useRouter();
  const [chartRange, setChartRange] = useState<ChartRange>(7);

  // Stats
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    loadStats(chartRange);
  }, [chartRange]);

  const loadStats = async (days: ChartRange) => {
    setStatsLoading(true);
    try {
      const data = await reportsApi.getStats(days);
      setStats(data);
    } catch (err) {
      console.error('Failed to load stats:', err);
    } finally {
      setStatsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('dashboard.title')}</h1>

      {/* Stats Cards */}
      {stats && (
        <div className="space-y-6">
          <DashboardSection title={t('dashboard.sections.now')}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard
                label={t('dashboard.stats.cylindersPending')}
                value={stats.cylindersReceived}
                color="amber"
                onClick={() => router.push('/filling')}
                sublabel={t('dashboard.stats.stillFilling')}
              />
              <StatCard
                label={t('dashboard.stats.ordersReadyForPickup')}
                value={stats.ordersReadyForPickup}
                color="green"
                onClick={() => router.push('/pickup?filter=pickup')}
                highlight={(stats.ordersAwaitingNotificationPickup ?? 0) > 0}
                sublabel={(stats.ordersAwaitingNotificationPickup ?? 0) > 0
                  ? t('dashboard.stats.awaitingNotification', { count: stats.ordersAwaitingNotificationPickup })
                  : t('dashboard.stats.readyForStorePickup')}
              />
              <StatCard
                label={t('dashboard.stats.ordersReadyForShipping')}
                value={stats.ordersReadyForShipping ?? 0}
                color="blue"
                onClick={() => router.push('/pickup?filter=shipping')}
                highlight={(stats.ordersAwaitingNotificationShipping ?? 0) > 0}
                sublabel={(stats.ordersAwaitingNotificationShipping ?? 0) > 0
                  ? t('dashboard.stats.awaitingNotification', { count: stats.ordersAwaitingNotificationShipping })
                  : t('dashboard.stats.readyForShipping')}
              />
              <StatCard
                label={t('dashboard.stats.ordersOpen')}
                value={stats.ordersOpen}
                color="gray"
                onClick={() => router.push('/filling')}
                sublabel={t('dashboard.stats.stillFilling')}
              />
            </div>
          </DashboardSection>

          <DashboardSection title={t('dashboard.sections.today')}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard
                label={t('dashboard.stats.filledToday')}
                value={stats.cylindersFilledToday}
                color="purple"
              />
              <StatCard
                label={t('dashboard.stats.completedToday')}
                value={stats.ordersCompletedToday}
                color="gray"
              />
              <StatCard
                label={t('dashboard.stats.receivedToday')}
                value={stats.cylindersReceivedToday ?? 0}
                color="blue"
              />
              <StatCard
                label={t('dashboard.stats.filledThisWeek')}
                value={stats.cylindersFilledThisWeek}
                color="purple"
                sublabel={t('dashboard.stats.last7Days')}
              />
            </div>
          </DashboardSection>

          <DashboardSection
            title={t('dashboard.sections.activity')}
            actions={
              <ChartRangeSelector
                value={chartRange}
                onChange={(value) => setChartRange(value)}
                t={t}
              />
            }
          >
            <DailyActivityChart points={stats.dailySeries} range={chartRange} t={t} />
          </DashboardSection>
        </div>
      )}

      {statsLoading && (
        <div className="space-y-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="p-4 border rounded-lg animate-pulse bg-muted/50 h-36" />
          ))}
        </div>
      )}

    </div>
  );
}

function DashboardSection({
  title,
  actions,
  children
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function ChartRangeSelector({
  value,
  onChange,
  t
}: {
  value: ChartRange;
  onChange: (value: ChartRange) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const presetOptions = [7, 30, 60, 90];
  const isCustom = !presetOptions.includes(value);

  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg border p-1 bg-muted/20">
      {presetOptions.map((option) => (
        <button
          key={option}
          onClick={() => onChange(option)}
          className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
            value === option
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent'
          }`}
        >
          {t(`dashboard.range.${option}d`)}
        </button>
      ))}
      <label className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${
        isCustom ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
      }`}>
        <span>{t('dashboard.range.custom')}</span>
        <input
          type="number"
          min={1}
          max={365}
          value={value}
          onChange={(event) => {
            const nextValue = Number(event.target.value);
            if (Number.isFinite(nextValue)) {
              onChange(Math.min(365, Math.max(1, nextValue)));
            }
          }}
          className={`w-16 rounded border px-1 py-0.5 text-xs ${
            isCustom ? 'bg-primary text-primary-foreground border-primary-foreground/40' : 'bg-background text-foreground'
          }`}
        />
      </label>
    </div>
  );
}

// Stat Card Component
function DailyActivityChart({
  points,
  range,
  t
}: {
  points: DashboardStats['dailySeries'];
  range: ChartRange;
  t: ReturnType<typeof useTranslations>;
}) {
  const width = 640;
  const height = 260;
  const isLongRange = range > 7;
  const padding = {
    top: 20,
    right: 12,
    bottom: 32,
    left: 26
  };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(1, ...points.flatMap((point) => [point.received, point.ready, point.delivered]));

  const toX = (index: number) => (
    padding.left + (points.length === 1 ? innerWidth / 2 : (index * innerWidth) / (points.length - 1))
  );

  const toY = (value: number) => (
    padding.top + innerHeight - (value / maxValue) * innerHeight
  );

  const buildPath = (values: number[]) => values
    .map((value, index) => `${index === 0 ? 'M' : 'L'} ${toX(index)} ${toY(value)}`)
    .join(' ');

  const series = [
    {
      key: 'received',
      label: t('dashboard.chart.received'),
      color: '#f59e0b',
      values: points.map((point) => point.received)
    },
    {
      key: 'ready',
      label: t('dashboard.chart.ready'),
      color: '#22c55e',
      values: points.map((point) => point.ready)
    },
    {
      key: 'delivered',
      label: t('dashboard.chart.delivered'),
      color: '#64748b',
      values: points.map((point) => point.delivered)
    }
  ] as const;

  return (
    <div className="border rounded-lg bg-muted/20 p-4 space-y-4">
      <div className="flex flex-wrap gap-3 text-sm">
        {series.map((item) => (
          <div key={item.key} className="flex items-center gap-2 text-muted-foreground">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            <span>{item.label}</span>
          </div>
        ))}
      </div>

      <div>
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const value = Math.round(maxValue * ratio);
            const y = toY(value);

            return (
              <g key={ratio}>
                <line
                  x1={padding.left}
                  x2={width - padding.right}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.12"
                />
                <text
                  x={padding.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted-foreground text-[10px]"
                >
                  {value}
                </text>
              </g>
            );
          })}

          {series.map((item) => (
            <path
              key={item.key}
              d={buildPath(item.values)}
              fill="none"
              stroke={item.color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {series.map((item) =>
            item.values.map((value, index) => (
              <circle
                key={`${item.key}-${points[index].date}`}
                cx={toX(index)}
                cy={toY(value)}
                r="4"
                fill={item.color}
              />
            ))
          )}

          {points.map((point, index) => {
            const shouldRenderLabel = !isLongRange || index === 0 || index === points.length - 1 || index % (range === 30 ? 5 : 10) === 0;

            if (!shouldRenderLabel) {
              return null;
            }

            return (
              <text
                key={point.date}
                x={toX(index)}
                y={height - 10}
                textAnchor="middle"
                className="fill-muted-foreground text-[10px]"
              >
                {formatShortDate(point.date)}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function formatShortDate(date: string) {
  const parsed = new Date(`${date}T00:00:00`);

  return parsed.toLocaleDateString('pt-PT', {
    day: '2-digit',
    month: '2-digit'
  });
}

function StatCard({
  label,
  value,
  color,
  highlight = false,
  sublabel,
  onClick,
}: {
  label: string;
  value: number;
  color: 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'gray';
  highlight?: boolean;
  sublabel?: string;
  onClick?: () => void;
}) {
  const colorClasses = {
    blue: 'border-blue-200 dark:border-blue-800',
    green: 'border-green-200 dark:border-green-800',
    amber: 'border-amber-200 dark:border-amber-800',
    red: 'border-red-200 dark:border-red-800',
    purple: 'border-purple-200 dark:border-purple-800',
    gray: 'border-gray-200 dark:border-gray-700',
  };

  const valueClasses = {
    blue: 'text-blue-600 dark:text-blue-400',
    green: 'text-green-600 dark:text-green-400',
    amber: 'text-amber-600 dark:text-amber-400',
    red: 'text-red-600 dark:text-red-400',
    purple: 'text-purple-600 dark:text-purple-400',
    gray: 'text-gray-600 dark:text-gray-400',
  };

  const Component = onClick ? 'button' : 'div';

  return (
    <Component
      className={`p-4 border-2 rounded-lg text-left ${colorClasses[color]} ${highlight ? 'bg-opacity-10 animate-pulse' : ''} ${onClick ? 'cursor-pointer hover:bg-muted/50 transition-colors' : ''}`}
      onClick={onClick}
    >
      <div className={`text-2xl font-bold ${valueClasses[color]}`}>{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
      {sublabel && (
        <div className="text-xs text-amber-600 dark:text-amber-400 mt-1">{sublabel}</div>
      )}
    </Component>
  );
}
