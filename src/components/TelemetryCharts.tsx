import React, { useState } from 'react';
import type { TelemetryPoint } from '../types/machine.ts';

interface ChartSeriesProps {
  title: string;
  subtitle: string;
  unit: string;
  data: TelemetryPoint[];
  getValue: (p: TelemetryPoint) => number;
  getTarget?: (p: TelemetryPoint) => number;
  maxY: number;
  accentColor: string;
  targetLabel?: string;
}

const SingleTelemetryChart: React.FC<ChartSeriesProps> = ({
  title,
  subtitle,
  unit,
  data,
  getValue,
  getTarget,
  maxY,
  accentColor,
  targetLabel,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 520;
  const height = 180;
  const padLeft = 44;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const safeData = data.length > 0 ? data : [{ time: '--:--:--', rpm: 0, targetRpm: 0, weightG: 0, progressPct: 0 }];
  const maxVal = Math.max(maxY, ...safeData.map(getValue), ...(getTarget ? safeData.map(getTarget) : [0]));
  const yCeiling = maxVal > 0 ? maxVal : 100;

  const xFor = (i: number) =>
    safeData.length <= 1 ? padLeft + plotW / 2 : padLeft + (i / (safeData.length - 1)) * plotW;
  const yFor = (val: number) => padTop + plotH - (Math.max(0, val) / yCeiling) * plotH;

  const linePath = safeData
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(getValue(p)).toFixed(1)}`)
    .join(' ');

  const areaPath =
    safeData.length > 1
      ? `${linePath} L ${xFor(safeData.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const targetPath = getTarget
    ? safeData
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(getTarget(p)).toFixed(1)}`)
        .join(' ')
    : '';

  const latest = safeData[safeData.length - 1];
  const inspected = hoverIdx !== null && safeData[hoverIdx] ? safeData[hoverIdx] : latest;

  return (
    <div className="cf-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-[#102D27] dark:text-[#F2F5F3]">{title}</h4>
          <p className="text-xs text-[#77827C] dark:text-[#93A69D]">{subtitle}</p>
        </div>
        <div className="text-right">
          <div className="font-mono text-xl font-bold text-[#102D27] tabular-nums dark:text-[#F2F5F3]">
            {getValue(inspected).toFixed(unit === 'g' ? 1 : 0)}
            <span className="ml-1 text-xs font-normal text-[#77827C] dark:text-[#93A69D]">{unit}</span>
          </div>
          <div className="font-mono text-[11px] text-[#77827C] tabular-nums dark:text-[#93A69D]">
            {inspected.time}
            {getTarget && targetLabel ? ` · ${targetLabel}: ${getTarget(inspected).toFixed(0)} ${unit}` : ''}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full touch-pan-y cursor-crosshair overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
          onTouchEnd={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            if (safeData.length <= 1) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width - padLeft;
            const idx = Math.round((relX / plotW) * (safeData.length - 1));
            setHoverIdx(Math.max(0, Math.min(safeData.length - 1, idx)));
          }}
          onTouchMove={(e) => {
            if (safeData.length <= 1 || e.touches.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.touches[0].clientX - rect.left) / rect.width) * width - padLeft;
            const idx = Math.round((relX / plotW) * (safeData.length - 1));
            setHoverIdx(Math.max(0, Math.min(safeData.length - 1, idx)));
          }}
        >
          {/* Horizontal grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padTop + plotH * (1 - t);
            const val = Math.round(yCeiling * t);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.08"
                  className="text-[#102D27] dark:text-[#DDEBE1]"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono"
                  fill="#77827C"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill={accentColor} fillOpacity="0.1" />}
          {targetPath && (
            <path d={targetPath} fill="none" stroke="#D97706" strokeWidth="1.5" strokeDasharray="4 4" />
          )}
          <path d={linePath} fill="none" stroke={accentColor} strokeWidth="2.2" strokeLinejoin="round" />

          {/* Crosshair probe */}
          {hoverIdx !== null && safeData[hoverIdx] && (
            <g>
              <line
                x1={xFor(hoverIdx)}
                y1={padTop}
                x2={xFor(hoverIdx)}
                y2={padTop + plotH}
                stroke={accentColor}
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={xFor(hoverIdx)}
                cy={yFor(getValue(safeData[hoverIdx]))}
                r="4"
                fill={accentColor}
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* First and last timestamps */}
          <text x={padLeft} y={height - 6} fontSize="9" fontFamily="JetBrains Mono" fill="#77827C">
            {safeData[0].time}
          </text>
          <text x={width - padRight} y={height - 6} textAnchor="end" fontSize="9" fontFamily="JetBrains Mono" fill="#77827C">
            {safeData[safeData.length - 1].time}
          </text>
        </svg>
      </div>
    </div>
  );
};

interface TelemetryChartsProps {
  history: TelemetryPoint[];
  targetWeightG: number;
  maxRpmLimit: number;
}

export const TelemetryCharts: React.FC<TelemetryChartsProps> = ({
  history,
  targetWeightG,
  maxRpmLimit,
}) => {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <SingleTelemetryChart
        title="Motor RPM over Time"
        subtitle="TCRT5000 optical feedback vs. PWM target"
        unit="RPM"
        data={history}
        getValue={(p) => p.rpm}
        getTarget={(p) => p.targetRpm}
        maxY={maxRpmLimit}
        accentColor="#4E9B85"
        targetLabel="Target"
      />
      <SingleTelemetryChart
        title="Dispensing Weight over Time"
        subtitle="HX711 load-cell mass accumulation"
        unit="g"
        data={history}
        getValue={(p) => p.weightG}
        getTarget={() => targetWeightG}
        maxY={Math.max(300, Math.ceil(targetWeightG * 1.15))}
        accentColor="#183F35"
        targetLabel="Cutoff"
      />
      <SingleTelemetryChart
        title="Processing Progress"
        subtitle="End-to-end extraction & dispensing completion"
        unit="%"
        data={history}
        getValue={(p) => p.progressPct}
        maxY={100}
        accentColor="#2563EB"
      />
    </div>
  );
};
