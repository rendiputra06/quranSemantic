"use client";

export interface BarChartDatum {
  label: string;
  precision: number;
  recall: number;
  f1: number;
}

export interface TrendChartPoint {
  label: string;
  precision: number;
  recall: number;
  f1: number;
}

export function MetricsBarChartSvg({ data }: { data: BarChartDatum[] }) {
  if (data.length === 0) return null;

  const width = Math.max(560, data.length * 100 + 80);
  const height = 260;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 64;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupW = plotW / data.length;
  const barW = Math.min(20, (groupW - 20) / 3);
  const yTicks = [0, 0.25, 0.5, 0.75, 1.0];

  const toY = (v: number) =>
    padTop + plotH - Math.max(0, Math.min(1, v)) * plotH;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
          Precision
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
          Recall
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
          F1-Score
        </span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-64 w-full min-w-[520px]"
          role="img"
          aria-label="Grafik batang perbandingan Precision, Recall, dan F1-Score"
        >
          {yTicks.map((t) => {
            const y = toY(t);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  strokeDasharray={t === 0 ? undefined : "4 4"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.65}
                >
                  {t.toFixed(2)}
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const gx = padLeft + idx * groupW + groupW / 2;
            const xStart = gx - (barW * 3 + 6) / 2;
            const bars = [
              { val: d.precision, color: "#10b981", offset: 0 },
              { val: d.recall, color: "#0ea5e9", offset: barW + 3 },
              { val: d.f1, color: "#f59e0b", offset: (barW + 3) * 2 },
            ];
            const shortLabel =
              d.label.length > 16 ? d.label.slice(0, 15) + "…" : d.label;

            return (
              <g key={`${d.label}-${idx}`}>
                {bars.map((b, bi) => {
                  const y = toY(b.val);
                  const h = Math.max(0, padTop + plotH - y);
                  return (
                    <g key={bi}>
                      <rect
                        x={xStart + b.offset}
                        y={y}
                        width={barW}
                        height={h}
                        rx={3}
                        fill={b.color}
                      >
                        <title>{`${d.label}: ${b.val.toFixed(4)}`}</title>
                      </rect>
                    </g>
                  );
                })}
                <text
                  x={gx}
                  y={padTop + plotH + 18}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.85}
                >
                  {shortLabel}
                </text>
                <text
                  x={gx}
                  y={padTop + plotH + 32}
                  textAnchor="middle"
                  fontSize="9"
                  fill="#f59e0b"
                  fontWeight={600}
                >
                  F1 {d.f1.toFixed(2)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function MetricsTrendChartSvg({
  points,
  xAxisLabel,
}: {
  points: TrendChartPoint[];
  xAxisLabel?: string;
}) {
  if (points.length === 0) return null;

  const width = 680;
  const height = 240;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 20;
  const padBottom = xAxisLabel ? 52 : 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const yTicks = [0, 0.25, 0.5, 0.75, 1.0];

  const toX = (idx: number) =>
    points.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (points.length - 1)) * plotW;
  const toY = (v: number) =>
    padTop + plotH - Math.max(0, Math.min(1, v)) * plotH;

  const buildPath = (key: "precision" | "recall" | "f1") =>
    points
      .map((p, idx) => `${idx === 0 ? "M" : "L"}${toX(idx).toFixed(1)},${toY(p[key]).toFixed(1)}`)
      .join(" ");

  const series: Array<{
    key: "precision" | "recall" | "f1";
    label: string;
    color: string;
  }> = [
    { key: "precision", label: "Precision", color: "#10b981" },
    { key: "recall", label: "Recall", color: "#0ea5e9" },
    { key: "f1", label: "F1-Score", color: "#f59e0b" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            {s.label}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full min-w-[480px]"
          role="img"
          aria-label="Grafik tren Precision, Recall, dan F1-Score"
        >
          {yTicks.map((t) => {
            const y = toY(t);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  strokeDasharray={t === 0 ? undefined : "4 4"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.65}
                >
                  {t.toFixed(2)}
                </text>
              </g>
            );
          })}

          {series.map((s) => (
            <g key={s.key}>
              {points.length > 1 && (
                <path
                  d={buildPath(s.key)}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {points.map((p, idx) => (
                <circle
                  key={`${s.key}-${idx}`}
                  cx={toX(idx)}
                  cy={toY(p[s.key])}
                  r={4}
                  fill={s.color}
                >
                  <title>{`${p.label} · ${s.label}: ${p[s.key].toFixed(4)}`}</title>
                </circle>
              ))}
            </g>
          ))}

          {points.map((p, idx) => (
            <text
              key={`x-${idx}`}
              x={toX(idx)}
              y={padTop + plotH + 18}
              textAnchor="middle"
              fontSize="10"
              fill="currentColor"
              opacity={0.8}
            >
              {p.label}
            </text>
          ))}

          {xAxisLabel && (
            <text
              x={padLeft + plotW / 2}
              y={height - 10}
              textAnchor="middle"
              fontSize="11"
              fill="currentColor"
              opacity={0.65}
            >
              {xAxisLabel}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}

