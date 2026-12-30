"use client";

import { useState } from "react";
import type { PcaPoint } from "@/lib/types/api";

export function ScatterPlot2D({
  points,
  onSelectVerse,
}: {
  points: PcaPoint[];
  onSelectVerse?: (surah: number, verse: number) => void;
}) {
  const [hovered, setHovered] = useState<PcaPoint | null>(null);

  if (!points || points.length < 2) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)]">
        Data titik proyeksi 2D belum cukup (minimal 2 ayat).
      </div>
    );
  }

  const width = 560;
  const height = 320;
  const pad = 42;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 0.001);
  const spanY = Math.max(maxY - minY, 0.001);

  const sx = (x: number) => pad + ((x - minX) / spanX) * (width - pad * 2);
  const sy = (y: number) => height - pad - ((y - minY) / spanY) * (height - pad * 2);

  const queryPoint = points.find((p) => p.type === "query");

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full"
          role="img"
          aria-label="Proyeksi 2D SVD kueri dan ayat teratas"
        >
          {/* Subtle grid lines */}
          {[0.25, 0.5, 0.75].map((t) => (
            <g key={t}>
              <line
                x1={pad}
                y1={pad + t * (height - pad * 2)}
                x2={width - pad}
                y2={pad + t * (height - pad * 2)}
                className="stroke-[var(--border)]"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <line
                x1={pad + t * (width - pad * 2)}
                y1={pad}
                x2={pad + t * (width - pad * 2)}
                y2={height - pad}
                className="stroke-[var(--border)]"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
            </g>
          ))}

          {/* Connecting lines from query to top verses */}
          {queryPoint &&
            points
              .filter((p) => p.type === "verse")
              .map((p) => (
                <line
                  key={`line-${p.label}`}
                  x1={sx(queryPoint.x)}
                  y1={sy(queryPoint.y)}
                  x2={sx(p.x)}
                  y2={sy(p.y)}
                  className="stroke-emerald-500/20"
                  strokeWidth={hovered?.label === p.label ? 2 : 1}
                />
              ))}

          {/* Verse points */}
          {points
            .filter((p) => p.type === "verse")
            .map((p) => {
              const isHover = hovered?.label === p.label;
              return (
                <g
                  key={p.label}
                  className="cursor-pointer"
                  onMouseEnter={() => setHovered(p)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => {
                    if (onSelectVerse && p.surah_number && p.verse_number) {
                      onSelectVerse(p.surah_number, p.verse_number);
                    }
                  }}
                >
                  <circle
                    cx={sx(p.x)}
                    cy={sy(p.y)}
                    r={isHover ? 9 : 6.5}
                    className="fill-teal-500/90 stroke-[var(--surface)] transition-all"
                    strokeWidth="2"
                  />
                  <text
                    x={sx(p.x)}
                    y={sy(p.y) - 11}
                    textAnchor="middle"
                    className="fill-[var(--text-muted)] text-[10px] font-medium"
                  >
                    {p.label}
                  </text>
                </g>
              );
            })}

          {/* Query point (emerald diamond) */}
          {queryPoint && (
            <g
              onMouseEnter={() => setHovered(queryPoint)}
              onMouseLeave={() => setHovered(null)}
            >
              <polygon
                points={`${sx(queryPoint.x)},${sy(queryPoint.y) - 10} ${sx(queryPoint.x) + 10},${sy(queryPoint.y)} ${sx(queryPoint.x)},${sy(queryPoint.y) + 10} ${sx(queryPoint.x) - 10},${sy(queryPoint.y)}`}
                className="fill-emerald-600 stroke-[var(--surface)]"
                strokeWidth="2.5"
              />
              <text
                x={sx(queryPoint.x)}
                y={sy(queryPoint.y) - 14}
                textAnchor="middle"
                className="fill-emerald-700 text-[11px] font-bold dark:fill-emerald-300"
              >
                Kueri
              </text>
            </g>
          )}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rotate-45 bg-emerald-600" />
            Vektor Kueri
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-teal-500" />
            Top Ayat (klik untuk Tafsir)
          </span>
        </div>
        <span>
          {hovered
            ? `${hovered.label} · (${hovered.x.toFixed(2)}, ${hovered.y.toFixed(2)})${
                hovered.similarity !== null && hovered.type === "verse"
                  ? ` · ${(hovered.similarity * 100).toFixed(1)}%`
                  : ""
              }`
            : "Arahkan kursor ke titik untuk detail koordinat"}
        </span>
      </div>
    </div>
  );
}

