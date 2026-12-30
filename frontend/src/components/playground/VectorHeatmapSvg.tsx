"use client";

import { useMemo, useState } from "react";
import type { ViewSegment } from "@/lib/types/api";
import { cn } from "@/lib/utils";

type ViewMode = "1d" | "2d";
type ColorPalette = "diverging" | "viridis";

interface VectorHeatmapSvgProps {
  values: number[];
  viewSegments?: ViewSegment[];
  title?: string;
}

const VIRIDIS_STOPS: Array<[number, number, number]> = [
  [68, 1, 84],     // 0.00
  [59, 82, 139],   // 0.25
  [33, 145, 140],  // 0.50
  [94, 201, 98],   // 0.75
  [253, 231, 37],  // 1.00
];

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function getViridisColor(tRaw: number): string {
  const t = Math.max(0, Math.min(1, tRaw));
  const scaled = t * (VIRIDIS_STOPS.length - 1);
  const idx = Math.min(Math.floor(scaled), VIRIDIS_STOPS.length - 2);
  const frac = scaled - idx;
  const c0 = VIRIDIS_STOPS[idx];
  const c1 = VIRIDIS_STOPS[idx + 1];
  return `rgb(${lerp(c0[0], c1[0], frac)}, ${lerp(c0[1], c1[1], frac)}, ${lerp(c0[2], c1[2], frac)})`;
}

function getDivergingColor(val: number, absMax: number): string {
  const norm = absMax > 1e-12 ? Math.max(-1, Math.min(1, val / absMax)) : 0;
  // Negative: Amber (#d97706 -> 217, 119, 6), Zero: Slate (#94a3b8 -> 148, 163, 184), Positive: Emerald (#059669 -> 5, 150, 105)
  if (norm >= 0) {
    return `rgb(${lerp(148, 5, norm)}, ${lerp(163, 150, norm)}, ${lerp(184, 105, norm)})`;
  }
  const t = -norm;
  return `rgb(${lerp(148, 217, t)}, ${lerp(163, 119, t)}, ${lerp(184, 6, t)})`;
}

function findSegmentLabel(idx: number, segments?: ViewSegment[]): string | null {
  if (!segments || segments.length === 0) return null;
  const hit = segments.find((s) => idx >= s.start_dim && idx < s.end_dim);
  return hit ? hit.label : null;
}

export function VectorHeatmapSvg({
  values,
  viewSegments,
  title = "Visualisasi Vektor",
}: VectorHeatmapSvgProps) {
  const [mode, setMode] = useState<ViewMode>("1d");
  const [palette, setPalette] = useState<ColorPalette>("diverging");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { minVal, maxVal, absMax } = useMemo(() => {
    if (values.length === 0) {
      return { minVal: 0, maxVal: 0, absMax: 1 };
    }
    let mn = values[0];
    let mx = values[0];
    for (let i = 1; i < values.length; i++) {
      if (values[i] < mn) mn = values[i];
      if (values[i] > mx) mx = values[i];
    }
    const am = Math.max(Math.abs(mn), Math.abs(mx), 1e-6);
    return { minVal: mn, maxVal: mx, absMax: am };
  }, [values]);

  const colorFor = (v: number): string => {
    if (palette === "diverging") {
      return getDivergingColor(v, absMax);
    }
    const span = maxVal - minVal;
    const t = span > 1e-12 ? (v - minVal) / span : 0.5;
    return getViridisColor(t);
  };

  if (values.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-center text-xs text-[var(--text-muted)]">
        Data vektor tidak tersedia untuk divisualisasikan.
      </div>
    );
  }

  const n = values.length;
  const hasMultiSegments = Boolean(viewSegments && viewSegments.length > 1);

  // 1D spectrum geometry
  const width1D = 600;
  const barTop = hasMultiSegments ? 22 : 6;
  const barHeight = 56;
  const height1D = barTop + barHeight + 8;
  const cellW1D = width1D / n;

  // 2D matrix geometry (20 columns)
  const cols2D = 20;
  const rows2D = Math.ceil(n / cols2D);
  const cellSize2D = 18;
  const gap2D = 2;
  const width2D = cols2D * (cellSize2D + gap2D) + gap2D;
  const height2D = rows2D * (cellSize2D + gap2D) + gap2D;

  const activeVal = hoverIdx !== null ? values[hoverIdx] : null;
  const activeSeg =
    hoverIdx !== null ? findSegmentLabel(hoverIdx, viewSegments) : null;

  const gradientCss =
    palette === "diverging"
      ? "linear-gradient(to right, rgb(217,119,6), rgb(148,163,184), rgb(5,150,105))"
      : "linear-gradient(to right, rgb(68,1,84), rgb(59,82,139), rgb(33,145,140), rgb(94,201,98), rgb(253,231,37))";

  return (
    <div className="space-y-2.5">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setMode("1d")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              mode === "1d"
                ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            Spektrum 1D
          </button>
          <button
            type="button"
            onClick={() => setMode("2d")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              mode === "2d"
                ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            Grid 2D
          </button>
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setPalette("diverging")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              palette === "diverging"
                ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            Diverging
          </button>
          <button
            type="button"
            onClick={() => setPalette("viridis")}
            className={cn(
              "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
              palette === "viridis"
                ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            Viridis
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-2">
        {mode === "1d" ? (
          <svg
            viewBox={`0 0 ${width1D} ${height1D}`}
            className="block h-auto w-full"
            role="img"
            aria-label={`${title} (${n} dimensi)`}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {hasMultiSegments &&
              viewSegments!.map((seg) => {
                const xStart = seg.start_dim * cellW1D;
                const segW = seg.dimension * cellW1D;
                return (
                  <g key={seg.model_id}>
                    <text
                      x={xStart + segW / 2}
                      y={14}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill="var(--text-muted)"
                    >
                      {seg.label} ({seg.dimension}D){seg.found ? "" : " · OOV"}
                    </text>
                  </g>
                );
              })}

            {values.map((val, idx) => (
              <rect
                key={idx}
                x={idx * cellW1D}
                y={barTop}
                width={Math.max(cellW1D + 0.35, 0.8)}
                height={barHeight}
                fill={colorFor(val)}
                opacity={hoverIdx === null || hoverIdx === idx ? 1 : 0.72}
                tabIndex={0}
                onMouseEnter={() => setHoverIdx(idx)}
                onFocus={() => setHoverIdx(idx)}
                onBlur={() => setHoverIdx(null)}
                className="outline-none"
              />
            ))}

            {hoverIdx !== null && (
              <rect
                x={hoverIdx * cellW1D}
                y={barTop - 1}
                width={Math.max(cellW1D, 2)}
                height={barHeight + 2}
                fill="none"
                stroke="var(--text)"
                strokeWidth="1.5"
                pointerEvents="none"
              />
            )}

            {hasMultiSegments &&
              viewSegments!.slice(1).map((seg) => {
                const xDiv = seg.start_dim * cellW1D;
                return (
                  <line
                    key={`div-${seg.model_id}`}
                    x1={xDiv}
                    y1={barTop - 4}
                    x2={xDiv}
                    y2={barTop + barHeight + 4}
                    stroke="var(--text)"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                    pointerEvents="none"
                  />
                );
              })}
          </svg>
        ) : (
          <div className="max-h-60 overflow-y-auto">
            <svg
              viewBox={`0 0 ${width2D} ${height2D}`}
              className="block h-auto w-full"
              role="img"
              aria-label={`${title} grid 2D (${n} dimensi)`}
              onMouseLeave={() => setHoverIdx(null)}
            >
              {values.map((val, idx) => {
                const r = Math.floor(idx / cols2D);
                const c = idx % cols2D;
                const x = gap2D + c * (cellSize2D + gap2D);
                const y = gap2D + r * (cellSize2D + gap2D);
                const isHovered = hoverIdx === idx;
                return (
                  <rect
                    key={idx}
                    x={x}
                    y={y}
                    width={cellSize2D}
                    height={cellSize2D}
                    rx={2.5}
                    fill={colorFor(val)}
                    stroke={isHovered ? "var(--text)" : "none"}
                    strokeWidth={isHovered ? 1.8 : 0}
                    tabIndex={0}
                    onMouseEnter={() => setHoverIdx(idx)}
                    onFocus={() => setHoverIdx(idx)}
                    onBlur={() => setHoverIdx(null)}
                    className="outline-none"
                  />
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Hover readout & scale legend */}
      <div className="flex flex-col gap-2 text-[11px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-[18px] font-mono">
          {hoverIdx !== null && activeVal !== null ? (
            <span className="text-[var(--text)]">
              Dimensi <strong>d{hoverIdx + 1}</strong>
              {activeSeg ? ` (${activeSeg})` : ""}:{" "}
              <strong
                className={
                  activeVal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                }
              >
                {activeVal.toFixed(6)}
              </strong>
            </span>
          ) : (
            <span>Arahkan kursor ke heatmap untuk inspeksi nilai dimensi.</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px]">
          <span>{(palette === "diverging" ? -absMax : minVal).toFixed(3)}</span>
          <span
            className="inline-block h-2 w-24 rounded-full border border-[var(--border)]"
            style={{ background: gradientCss }}
            aria-hidden="true"
          />
          {palette === "diverging" && <span className="sr-only">0</span>}
          <span>{(palette === "diverging" ? absMax : maxVal).toFixed(3)}</span>
        </div>
      </div>
    </div>
  );
}

