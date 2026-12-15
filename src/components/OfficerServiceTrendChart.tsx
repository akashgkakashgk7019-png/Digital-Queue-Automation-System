import React, { useEffect, useRef, useState } from 'react';
import {
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { tr } from '../i18n/translations.ts';
import type { OfficerTrendPoint } from './officerTypes.ts';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler
);

interface OfficerServiceTrendChartProps {
  lang: 'en' | 'kn';
  daily: OfficerTrendPoint[];
  hourly: OfficerTrendPoint[];
  heightClass?: string;
}

export const OfficerServiceTrendChart: React.FC<OfficerServiceTrendChartProps> = ({
  lang,
  daily,
  hourly,
  heightClass = 'h-[155px]',
}) => {
  const hasHourlyActivity = hourly.some((p) => p.appointments > 0 || p.served > 0);
  const [mode, setMode] = useState<'hourly' | 'daily'>(hasHourlyActivity ? 'hourly' : 'daily');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (hasHourlyActivity) {
      setMode('hourly');
    } else {
      setMode('daily');
    }
  }, [hasHourlyActivity]);

  const points = mode === 'hourly' ? hourly : daily;
  const maxVal = Math.max(
    4,
    ...points.map((p) => Math.max(p.appointments, p.served))
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const blueGrad = ctx.createLinearGradient(0, 0, 0, 160);
    blueGrad.addColorStop(0, 'rgba(22, 117, 232, 0.22)');
    blueGrad.addColorStop(1, 'rgba(22, 117, 232, 0.02)');

    const greenGrad = ctx.createLinearGradient(0, 0, 0, 160);
    greenGrad.addColorStop(0, 'rgba(22, 163, 74, 0.20)');
    greenGrad.addColorStop(1, 'rgba(22, 163, 74, 0.02)');

    chartRef.current = new Chart(ctx, {
      type: 'line',
      data: {
        labels: points.map((p) => p.label),
        datasets: [
          {
            label: tr(lang, 'Appointments', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು'),
            data: points.map((p) => p.appointments),
            borderColor: '#1675E8',
            backgroundColor: blueGrad,
            borderWidth: 2.5,
            fill: true,
            tension: 0.35,
            pointRadius: 4.5,
            pointHoverRadius: 6,
            pointBackgroundColor: '#1675E8',
            pointBorderColor: '#FFFFFF',
            pointBorderWidth: 2,
          },
          {
            label: tr(lang, 'Served', 'ಸೇವೆ ನೀಡಲಾಗಿದೆ'),
            data: points.map((p) => p.served),
            borderColor: '#16A34A',
            backgroundColor: greenGrad,
            borderWidth: 2.5,
            fill: true,
            tension: 0.35,
            pointRadius: 4.5,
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
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: '#06265B',
            titleColor: '#FFFFFF',
            bodyColor: '#E2E8F0',
            titleFont: { size: 12, weight: 'bold' },
            bodyFont: { size: 12 },
            padding: 10,
            cornerRadius: 8,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: '#06265B',
              font: { size: 11, weight: 700 },
            },
          },
          y: {
            beginAtZero: true,
            suggestedMax: Math.ceil(maxVal * 1.2),
            ticks: {
              precision: 0,
              stepSize: maxVal <= 5 ? 1 : Math.ceil(maxVal / 3),
              color: '#334E73',
              font: { size: 11, weight: 700 },
            },
            grid: {
              color: 'rgba(148, 163, 184, 0.28)',
            },
          },
        },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [points, maxVal, lang]);

  return (
    <div className="bg-white rounded-2xl border border-[#C5DAF7] hover:border-[#8DBAF8] shadow-[0_6px_18px_rgba(6,38,91,0.08)] p-4 flex flex-col justify-between h-full transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2.5">
          <h3 className="text-[16px] font-extrabold text-[#06265B]">
            {tr(lang, 'Service Trend', 'ಸೇವಾ ಪ್ರವೃತ್ತಿ')}
          </h3>
          <div className="inline-flex rounded-full bg-[#EAF3FF] p-0.5 text-[11.5px] font-extrabold border border-[#C5DAF7]">
            <button
              type="button"
              onClick={() => setMode('hourly')}
              className={`px-2.5 py-0.5 rounded-full transition-colors cursor-pointer ${
                mode === 'hourly' ? 'bg-[#1675E8] text-white shadow-xs' : 'text-[#06265B] hover:bg-white/70'
              }`}
            >
              {tr(lang, 'Today', 'ಇಂದು')}
            </button>
            <button
              type="button"
              onClick={() => setMode('daily')}
              className={`px-2.5 py-0.5 rounded-full transition-colors cursor-pointer ${
                mode === 'daily' ? 'bg-[#1675E8] text-white shadow-xs' : 'text-[#06265B] hover:bg-white/70'
              }`}
            >
              {tr(lang, '7 Days', '7 ದಿನ')}
            </button>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[12px] font-extrabold text-[#06265B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1675E8]" />
            {tr(lang, 'Appointments', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
            {tr(lang, 'Served', 'ಸೇವೆ')}
          </span>
        </div>
      </div>

      <div className={`relative w-full ${heightClass}`}>
        <canvas ref={canvasRef} />
      </div>
    </div>
  );
};
