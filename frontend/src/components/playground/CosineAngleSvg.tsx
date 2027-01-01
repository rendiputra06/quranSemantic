"use client";

export function CosineAngleSvg({
  cosine,
  modelLabel,
  verseRef,
}: {
  cosine: number;
  modelLabel: string;
  verseRef: string;
}) {
  const clamped = Math.max(-1, Math.min(1, cosine));
  const angleRad = Math.acos(clamped);
  const angleDeg = (angleRad * 180) / Math.PI;

  const ox = 36;
  const oy = 122;
  const r = 90;

  const qx = ox + r;
  const qy = oy;

  const vx = ox + r * Math.cos(angleRad);
  const vy = oy - r * Math.sin(angleRad);

  const arcR = 34;
  const ax = ox + arcR * Math.cos(angleRad);
  const ay = oy - arcR * Math.sin(angleRad);
  const midRad = angleRad / 2;
  const lx = ox + (arcR + 18) * Math.cos(midRad);
  const ly = oy - (arcR + 18) * Math.sin(midRad);

  const anglePath = `M ${ox + arcR} ${oy} A ${arcR} ${arcR} 0 0 0 ${ax.toFixed(1)} ${ay.toFixed(1)}`;
  const refQuarterArc = `M ${ox + r} ${oy} A ${r} ${r} 0 0 0 ${ox} ${oy - r}`;

  const qLabelX = qx - 6;
  const qLabelY = qy + 18;
  const vLabelX = Math.min(220, Math.max(ox + 10, vx + 8));
  const vLabelY = Math.max(16, vy - 6);

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/30 p-4 sm:flex-row sm:justify-between">
      <svg
        width="260"
        height="150"
        viewBox="0 0 260 150"
        className="h-auto w-full max-w-[260px] shrink-0"
        role="img"
        aria-label={`Visualisasi sudut vektor ${angleDeg.toFixed(1)} derajat antara kueri dan QS. ${verseRef} pada model ${modelLabel}`}
      >
        <defs>
          <marker
            id="arrow-q"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" className="fill-emerald-600" />
          </marker>
          <marker
            id="arrow-v"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" className="fill-teal-500" />
          </marker>
        </defs>

        {/* Reference axes */}
        <line
          x1={ox}
          y1={oy}
          x2={ox + r + 18}
          y2={oy}
          className="stroke-[var(--border)]"
          strokeWidth="1"
        />
        <line
          x1={ox}
          y1={oy}
          x2={ox}
          y2={oy - r - 18}
          className="stroke-[var(--border)]"
          strokeWidth="1"
        />
        <path
          d={refQuarterArc}
          fill="none"
          className="stroke-[var(--border)]"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {/* Angle arc */}
        {angleDeg > 1 && (
          <path
            d={anglePath}
            fill="none"
            className="stroke-amber-500"
            strokeWidth="2"
          />
        )}

        {/* Query vector q */}
        <line
          x1={ox}
          y1={oy}
          x2={qx}
          y2={qy}
          className="stroke-emerald-600"
          strokeWidth="2.5"
          markerEnd="url(#arrow-q)"
        />
        <text
          x={qLabelX}
          y={qLabelY}
          textAnchor="end"
          className="fill-emerald-700 text-[10px] font-semibold dark:fill-emerald-400"
        >
          q (Kueri)
        </text>

        {/* Verse vector v */}
        <line
          x1={ox}
          y1={oy}
          x2={vx}
          y2={vy}
          className="stroke-teal-500"
          strokeWidth="2.5"
          markerEnd="url(#arrow-v)"
        />
        <text
          x={vLabelX}
          y={vLabelY}
          className="fill-teal-700 text-[10px] font-semibold dark:fill-teal-300"
        >
          v ({verseRef})
        </text>

        {/* Angle label */}
        <text
          x={lx}
          y={ly}
          className="fill-amber-700 font-mono text-[10px] font-bold dark:fill-amber-400"
        >
          θ≈{angleDeg.toFixed(1)}°
        </text>

        {/* Origin dot */}
        <circle cx={ox} cy={oy} r="3" className="fill-[var(--text)]" />
      </svg>

      <div className="space-y-1.5 text-center text-xs sm:text-left">
        <p className="font-semibold text-[var(--text)]">
          Sudut Geometris · {modelLabel}
        </p>
        <p className="font-mono text-base font-bold text-[var(--primary)]">
          cos({angleDeg.toFixed(1)}°) = {clamped.toFixed(4)}
        </p>
        <p className="max-w-xs leading-relaxed text-[var(--text-muted)]">
          <span className="font-mono text-[var(--text)]">0°</span> = searah
          (sangat mirip, skor <span className="font-mono">1.00</span>) ·{" "}
          <span className="font-mono text-[var(--text)]">90°</span> = tegak
          lurus (tidak mirip, skor <span className="font-mono">0.00</span>).
        </p>
      </div>
    </div>
  );
}
