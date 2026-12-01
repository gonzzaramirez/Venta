'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatARS, formatARSCompact, formatAxisDay } from '@/lib/format';
import { cn } from '@/lib/utils';

export type TrendPoint = {
  date: string;
  value: number;
  count?: number;
};

/**
 * Serie temporal con ejes legibles: grilla, valores en el eje Y, fechas en el X,
 * área suave y lectura del último punto. Un gráfico que se entiende sin hover.
 */
export function TrendChart({
  data,
  height = 220,
  className,
}: {
  data: TrendPoint[];
  height?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 640;
      setWidth(Math.max(280, next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pad = { top: 22, right: 12, bottom: 26, left: 46 };
  const innerW = Math.max(80, width - pad.left - pad.right);
  const innerH = Math.max(60, height - pad.top - pad.bottom);

  const { points, path, area, ticks, maxValue } = useMemo(() => {
    const values = data.map((d) => d.value);
    const max = Math.max(...values, 1);
    const divisions = 5;
    const step = niceStep(max / divisions);
    const niceMax = step * divisions;
    const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;
    const pts = data.map((d, i) => ({
      ...d,
      x: pad.left + stepX * i,
      y: pad.top + innerH - (d.value / niceMax) * innerH,
    }));
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const fill =
      pts.length > 0
        ? `${line} L${pts[pts.length - 1].x.toFixed(1)},${pad.top + innerH} L${pts[0].x.toFixed(1)},${pad.top + innerH} Z`
        : '';
    const gridTicks = Array.from({ length: divisions + 1 }, (_, index) => ({
      y: pad.top + (innerH * index) / divisions,
      value: niceMax - step * index,
    }));
    return { points: pts, path: line, area: fill, ticks: gridTicks, maxValue: niceMax };
  }, [data, innerW, innerH, pad.left, pad.top]);

  const active = hover !== null ? points[hover] : null;
  const labelIndices = useMemo(() => {
    const capacity = Math.max(3, Math.floor(innerW / 78));
    const step = Math.max(1, Math.ceil(data.length / capacity));
    const set = new Set<number>();
    for (let i = data.length - 1; i >= 0; i -= step) set.add(i);
    return set;
  }, [data.length, innerW]);

  if (data.length === 0) return null;

  return (
    <div className={cn('relative w-full', className)} ref={wrapRef}>
      <svg
        aria-label="Ventas por día"
        height={height}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - box.left;
          let closest = 0;
          let min = Number.POSITIVE_INFINITY;
          points.forEach((p, i) => {
            const d = Math.abs(p.x - x);
            if (d < min) {
              min = d;
              closest = i;
            }
          });
          setHover(min < 40 ? closest : null);
        }}
        role="img"
        width={width}
      >
        <defs>
          <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#9fe870" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#9fe870" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => (
          <g key={tick.y}>
            <line
              stroke="#e2e7d9"
              strokeDasharray={tick.value === 0 ? undefined : '3 4'}
              x1={pad.left}
              x2={pad.left + innerW}
              y1={tick.y}
              y2={tick.y}
            />
            <text
              fill="#66735f"
              fontSize="10.5"
              textAnchor="end"
              x={pad.left - 8}
              y={tick.y + 3.5}
            >
              {formatARSCompact(tick.value)}
            </text>
          </g>
        ))}

        <path d={area} fill="url(#trend-fill)" />
        <path
          d={path}
          fill="none"
          stroke="#163300"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />

        {points.map((p, i) => (
          <g key={p.date}>
            {labelIndices.has(i) ? (
              <text
                fill="#66735f"
                fontSize="10.5"
                textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
                x={p.x}
                y={height - 6}
              >
                {formatAxisDay(p.date)}
              </text>
            ) : null}
            {i === points.length - 1 ? (
              <>
                <circle cx={p.x} cy={p.y} fill="#163300" r="3.5" stroke="#fff" strokeWidth="2" />
                <text
                  fill="#0f1d07"
                  fontSize="11.5"
                  fontWeight="600"
                  textAnchor="middle"
                  x={clamp(p.x, pad.left + 30, pad.left + innerW - 30)}
                  y={Math.max(12, p.y - 10)}
                >
                  {formatARS(p.value)}
                </text>
              </>
            ) : null}
          </g>
        ))}

        {active ? (
          <g pointerEvents="none">
            <line
              stroke="#163300"
              strokeDasharray="3 3"
              strokeOpacity="0.5"
              x1={active.x}
              x2={active.x}
              y1={pad.top}
              y2={pad.top + innerH}
            />
            <circle cx={active.x} cy={active.y} fill="#163300" r="4" stroke="#fff" strokeWidth="2" />
          </g>
        ) : null}
      </svg>

      {active ? (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg bg-forest-ink px-2.5 py-1.5 text-[11.5px] leading-tight text-paper shadow-lg"
          style={{
            left: clamp(active.x, 60, width - 60),
            top: Math.max(0, active.y - 46),
          }}
        >
          <p className="font-medium text-lime-voltage">{formatARS(active.value)}</p>
          <p className="text-paper/70">
            {formatAxisDay(active.date)}
            {typeof active.count === 'number' ? ` · ${active.count} ventas` : ''}
          </p>
        </div>
      ) : null}

      <span className="sr-only">Máximo del período: {formatARS(maxValue)}</span>
    </div>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function niceStep(value: number) {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const ladder = [1, 2, 2.5, 5, 10];
  const step = ladder.find((option) => normalized <= option) ?? 10;
  return step * magnitude;
}

