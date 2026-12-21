'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AGING_BUCKETS } from '@cartera/contracts';
import { formatMoney, formatMoneyCompact, formatMonth } from '@/shared/lib/format';
import { useMediaQuery } from '@/shared/lib/use-media-query';
import type { BlockProps } from '../types';
import { ChartFrame, LegendItem } from './chart-frame';

// Los colores salen de tokens; las gráficas no llevan literales.
const AXIS = { fontSize: 12, fill: 'var(--muted-fg)' } as const;
const TOOLTIP = {
  contentStyle: {
    border: 'none',
    borderRadius: 'var(--radius)',
    boxShadow: 'var(--shadow-ring)',
    fontSize: 13,
    color: 'var(--ink-2)',
  },
  cursor: { fill: 'var(--neutral-20)' },
} as const;

const money = (value: unknown) => formatMoney(Number(value));
export function BarChartBlock({ block }: BlockProps<'bar_chart'>) {
  // En pantallas angostas las etiquetas ceden espacio a las barras.
  const wide = useMediaQuery('(min-width: 768px)');
  const labelWidth = wide ? 176 : 104;
  const maxChars = wide ? 26 : 14;
  // Una sola línea por etiqueta: sin esto la librería parte los nombres largos en dos renglones.
  const shorten = (label: string) =>
    label.length > maxChars ? `${label.slice(0, maxChars - 1)}…` : label;

  return (
    <ChartFrame title={block.title} ariaLabel={block.aria_label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={block.items}
          layout="vertical"
          margin={{ top: 0, right: 56, bottom: 0, left: 0 }}
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="label"
            width={labelWidth}
            tick={{ ...AXIS, width: 400 }}
            tickFormatter={shorten}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip formatter={(value) => [money(value), 'Saldo']} {...TOOLTIP} />
          <Bar
            dataKey="value"
            fill="var(--chart-1)"
            radius={[0, 6, 6, 0]}
            barSize={22}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="value"
              position="right"
              formatter={(value) => formatMoneyCompact(Number(value))}
              style={AXIS}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function LineChartBlock({ block }: BlockProps<'line_chart'>) {
  const data = block.points.map((point) => ({ ...point, label: formatMonth(point.month) }));
  return (
    <ChartFrame
      title={block.title}
      ariaLabel={block.aria_label}
      legend={
        <span className="flex gap-3">
          <LegendItem color="var(--chart-1)" label="Cobrado" />
          <LegendItem color="var(--chart-4)" label="Facturado" />
        </span>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis
            tick={AXIS}
            tickFormatter={formatMoneyCompact}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip
            formatter={(value, name) => [
              money(value),
              name === 'amount_collected' ? 'Cobrado' : 'Facturado',
            ]}
            {...TOOLTIP}
            cursor={{ stroke: 'var(--line)' }}
          />
          <Line
            type="monotone"
            dataKey="amount_invoiced"
            stroke="var(--chart-4)"
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="amount_collected"
            stroke="var(--chart-1)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: 'var(--chart-1)' }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

const BUCKET_LABELS: Record<(typeof AGING_BUCKETS)[number], string> = {
  current: 'Al corriente',
  '1-30': '1 a 30 días',
  '31-60': '31 a 60',
  '61-90': '61 a 90',
  '90+': 'Más de 90',
};

export function AgingChartBlock({ block }: BlockProps<'aging_chart'>) {
  const data = block.buckets.map((bucket) => ({ ...bucket, label: BUCKET_LABELS[bucket.bucket] }));
  return (
    <ChartFrame title={block.title} ariaLabel={block.aria_label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: 4 }}>
          <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval={0} />
          <YAxis hide />
          <Tooltip
            formatter={(value, _name, item) => [
              `${money(value)} en ${(item.payload as { invoices: number }).invoices} facturas`,
              'Saldo',
            ]}
            {...TOOLTIP}
          />
          <Bar dataKey="amount" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {data.map((bucket) => (
              <Cell
                key={bucket.bucket}
                fill={bucket.bucket === 'current' ? 'var(--chart-1)' : 'var(--overdue-fg)'}
                fillOpacity={
                  bucket.bucket === 'current'
                    ? 1
                    : 0.35 + AGING_BUCKETS.indexOf(bucket.bucket) * 0.16
                }
              />
            ))}
            <LabelList
              dataKey="amount"
              position="top"
              formatter={(value) => formatMoneyCompact(Number(value))}
              style={AXIS}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
