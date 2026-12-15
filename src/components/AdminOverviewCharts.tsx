import React, { useEffect, useRef } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';
import { useAuth } from '../context/AuthContext.tsx';
import { tr } from '../i18n/translations.ts';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler
);

interface TokenTrendChartProps {
  labels: string[];
  totalValues: number[];
  completedValues: number[];
  totalLabel: string;
  completedLabel: string;
  height?: number;
}

export const AdminTokenTrendChart: React.FC<TokenTrendChartProps> = ({
  labels,
  totalValues,
  completedValues,
  totalLabel,
  completedLabel,
  height = 240,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) chartRef.current.destroy();

    const ctx = canvasRef.current.getContext('2d');
    const blueGrad = ctx ? ctx.createLinearGradient(0, 0, 0, height) : 'rgba(20, 114, 245, 0.16)';
    if (ctx && typeof blueGrad !== 'string') {
      blueGrad.addColorStop(0, 'rgba(20, 114, 245, 0.22)');
      blueGrad.addColorStop(1, 'rgba(20, 114, 245, 0.01)');
    }
    const greenGrad = ctx ? ctx.createLinearGradient(0, 0, 0, height) : 'rgba(22, 163, 74, 0.14)';
    if (ctx && typeof greenGrad !== 'string') {
      greenGrad.addColorStop(0, 'rgba(22, 163, 74, 0.18)');
      greenGrad.addColorStop(1, 'rgba(22, 163, 74, 0.01)');
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: totalLabel,
            data: totalValues,
            borderColor: '#1472F5',
            backgroundColor: blueGrad,
            borderWidth: 2.5,
            fill: true,
            tension: 0.32,
            pointRadius: 4,
            pointHoverRadius: 6,
            pointBackgroundColor: '#1472F5',
            pointBorderColor: '#FFFFFF',
            pointBorderWidth: 2,
          },
          {
            label: completedLabel,
            data: completedValues,
            borderColor: '#16A34A',
            backgroundColor: greenGrad,
            borderWidth: 2.5,
            fill: true,
            tension: 0.32,
            pointRadius: 4,
            pointHoverRadius: 6,
            pointBackgroundColor: '#16A34A',
            pointBorderColor: '#FFFFFF',
            pointBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        animation: prefersReduced ? false : { duration: 420, easing: 'easeOutQuart' },
        plugins: {
          legend: {
            display: true,
            position: 'top',
            align: 'end',
            labels: {
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 9,
              boxHeight: 9,
              padding: 16,
              color: '#06265B',
              font: { size: 12, weight: 700 },
            },
          },
          tooltip: {
            backgroundColor: '#06265B',
            titleColor: '#FFFFFF',
            bodyColor: '#E2E8F0',
            padding: 10,
            cornerRadius: 8,
            displayColors: true,
          },
        },
        scales: {
          x: {
            ticks: { color: '#1E3A5F', font: { size: 11.5, weight: 700 } },
            grid: { display: false },
          },
          y: {
            beginAtZero: true,
            suggestedMax: Math.max(5, ...totalValues, ...completedValues) + 2,
            ticks: { color: '#334E73', precision: 0, font: { size: 11.5, weight: 600 } },
            grid: { color: 'rgba(148, 163, 184, 0.24)' },
          },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [labels, totalValues, completedValues, totalLabel, completedLabel, height]);

  return (
    <div style={{ height }} className="relative w-full">
      <canvas ref={canvasRef} />
    </div>
  );
};

interface ComplaintsDonutProps {
  items: Array<{ label: string; count: number; color: string }>;
  emptyText: string;
}

export const AdminComplaintsDonutChart: React.FC<ComplaintsDonutProps> = ({ items, emptyText }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  const { lang } = useAuth();
  const total = items.reduce((acc, item) => acc + item.count, 0);

  useEffect(() => {
    if (!canvasRef.current || total === 0) {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
      return;
    }
    if (chartRef.current) chartRef.current.destroy();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const config: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels: items.map((i) => i.label),
        datasets: [
          {
            data: items.map((i) => i.count),
            backgroundColor: items.map((i) => i.color),
            borderColor: '#FFFFFF',
            borderWidth: 2.5,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '56%',
        animation: prefersReduced ? false : { duration: 420, easing: 'easeOutQuart' },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#06265B',
            titleColor: '#FFFFFF',
            bodyColor: '#E2E8F0',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => {
                const v = Number(ctx.parsed || 0);
                const pct = total > 0 ? Math.round((v / total) * 100) : 0;
                return ` ${ctx.label}: ${v} (${pct}%)`;
              },
            },
          },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [items, total]);

  if (total === 0) {
    return (
      <div className="h-[220px] flex flex-col items-center justify-center text-center px-4">
        <div className="w-24 h-24 rounded-full border-8 border-slate-100 flex items-center justify-center mb-3">
          <span className="text-xl font-extrabold font-mono text-slate-400 tabular-nums">0</span>
        </div>
        <p className="text-xs font-semibold text-slate-500">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
      <div className="sm:col-span-5 relative h-[200px] flex items-center justify-center">
        <canvas ref={canvasRef} />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[28px] font-extrabold font-mono text-[#06265B] tabular-nums leading-none">
            {total}
          </span>
          <span className="text-[12px] font-extrabold text-[#334E73] mt-1">
            {tr(lang, 'Total', 'ಒಟ್ಟು')}
          </span>
        </div>
      </div>
      <div className="sm:col-span-7 space-y-2.5">
        {items.map((item) => {
          const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
          return (
            <div key={item.label} className="flex items-center justify-between gap-2 text-[13px]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="font-bold text-[#06265B] truncate">{item.label}</span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                <span className="font-extrabold text-[#06265B]">{item.count}</span>
                <span className="font-extrabold text-[#06265B] w-11 text-right">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface DepartmentBarChartProps {
  labels: string[];
  values: number[];
  datasetLabel: string;
  emptyText: string;
  height?: number;
}

const DEPT_BAR_PALETTE = [
  '#1675E8',
  '#16A34A',
  '#7C3AED',
  '#F59E0B',
  '#0891B2',
  '#94A3B8',
  '#F472B6',
  '#DC2626',
  '#0756C8',
  '#10B981',
];

export const AdminDepartmentBarChart: React.FC<DepartmentBarChartProps> = ({
  labels,
  values,
  datasetLabel,
  emptyText,
  height = 235,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current || labels.length === 0) {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
      return;
    }
    if (chartRef.current) chartRef.current.destroy();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const shortLabels = labels.map((l) => (l.length > 14 ? `${l.slice(0, 13)}…` : l));

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: shortLabels,
        datasets: [
          {
            label: datasetLabel,
            data: values,
            backgroundColor: labels.map((_, i) => DEPT_BAR_PALETTE[i % DEPT_BAR_PALETTE.length]),
            borderRadius: 7,
            maxBarThickness: 40,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: prefersReduced ? false : { duration: 420, easing: 'easeOutQuart' },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#06265B',
            titleColor: '#FFFFFF',
            bodyColor: '#E2E8F0',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              title: (items) => {
                const idx = items[0]?.dataIndex ?? 0;
                return labels[idx] || '';
              },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: '#06265B', font: { size: 11, weight: 700 } },
            grid: { display: false },
          },
          y: {
            beginAtZero: true,
            suggestedMax: Math.max(4, ...values) + 2,
            ticks: { color: '#334E73', precision: 0, font: { size: 11.5, weight: 600 } },
            grid: { color: 'rgba(148, 163, 184, 0.24)' },
          },
        },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [labels, values, datasetLabel]);

  if (labels.length === 0) {
    return (
      <div style={{ height }} className="flex items-center justify-center text-xs text-slate-500">
        {emptyText}
      </div>
    );
  }

  return (
    <div style={{ height }} className="relative w-full">
      <canvas ref={canvasRef} />
    </div>
  );
};
