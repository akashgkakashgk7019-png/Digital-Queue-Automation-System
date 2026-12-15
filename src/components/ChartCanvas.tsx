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

interface ChartCanvasProps {
  type: 'bar' | 'line' | 'doughnut';
  labels: string[];
  values: number[];
  datasetLabel: string;
  colors?: string[];
  height?: number;
  dark?: boolean;
  emptyLabel?: string;
}

export const ChartCanvas: React.FC<ChartCanvasProps> = ({
  type,
  labels,
  values,
  datasetLabel,
  colors,
  height = 240,
  dark = false,
  emptyLabel = 'No Data',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const palette = colors || [
      '#0B2545',
      '#15803D',
      '#D97706',
      '#1D4ED8',
      '#0F766E',
      '#9333EA',
      '#B45309',
      '#475569',
    ];

    const textColor = dark ? '#CBD5E1' : '#475569';
    const gridColor = dark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const config: ChartConfiguration = {
      type,
      data: {
        labels: labels.length ? labels : [emptyLabel],
        datasets: [
          {
            label: datasetLabel,
            data: values.length ? values : [0],
            backgroundColor:
              type === 'line'
                ? 'rgba(11, 37, 69, 0.14)'
                : type === 'doughnut'
                ? palette
                : palette[0],
            borderColor: type === 'doughnut' ? (dark ? '#0F172A' : '#FFFFFF') : palette[0],
            borderWidth: type === 'doughnut' ? 2 : 2,
            fill: type === 'line',
            tension: 0.3,
            borderRadius: type === 'bar' ? 4 : undefined,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: prefersReduced ? false : { duration: 450, easing: 'easeOutQuart' },
        plugins: {
          legend: {
            display: type === 'doughnut',
            position: 'bottom',
            labels: {
              color: textColor,
              boxWidth: 12,
              font: { size: 11 },
            },
          },
        },
        scales:
          type === 'doughnut'
            ? undefined
            : {
                x: {
                  ticks: { color: textColor, font: { size: 11 } },
                  grid: { display: false },
                },
                y: {
                  beginAtZero: true,
                  ticks: { color: textColor, precision: 0, font: { size: 11 } },
                  grid: { color: gridColor },
                },
              },
      },
    };

    chartRef.current = new Chart(canvasRef.current, config);

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [type, labels, values, datasetLabel, colors, dark]);

  return (
    <div style={{ height }} className="relative w-full">
      <canvas ref={canvasRef} />
    </div>
  );
};
