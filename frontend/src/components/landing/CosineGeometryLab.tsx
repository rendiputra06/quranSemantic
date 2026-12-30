"use client";

import { useMemo, useState } from "react";
import { Compass } from "lucide-react";
import { Frac, MathFormula } from "@/components/landing/MathFormula";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { cn } from "@/lib/utils";

interface SampleVerseVector {
  id: string;
  ref: string;
  topic: string;
  excerpt: string;
  angleDeg: number;
}

const SAMPLE_VERSES: SampleVerseVector[] = [
  {
    id: "v1",
    ref: "QS 2:153",
    topic: "Sabar & Shalat",
    excerpt: "Jadikanlah sabar dan shalat sebagai penolongmu.",
    angleDeg: 18,
  },
  {
    id: "v2",
    ref: "QS 2:43",
    topic: "Shalat & Zakat",
    excerpt: "Dirikanlah shalat, tunaikanlah zakat, dan rukuklah.",
    angleDeg: 34,
  },
  {
    id: "v3",
    ref: "QS 2:183",
    topic: "Puasa & Taqwa",
    excerpt: "Diwajibkan atas kamu berpuasa agar kamu bertakwa.",
    angleDeg: 54,
  },
  {
    id: "v4",
    ref: "QS 58:11",
    topic: "Ilmu & Derajat",
    excerpt: "Allah meninggikan derajat orang beriman dan berilmu.",
    angleDeg: 76,
  },
];

const QUERY_PRESETS = [
  { label: "sabar", angleDeg: 14 },
  { label: "shalat", angleDeg: 31 },
  { label: "puasa", angleDeg: 52 },
  { label: "ilmu", angleDeg: 74 },
];

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function CosineGeometryLab() {
  const [queryAngle, setQueryAngle] = useState(18);
  const [threshold, setThreshold] = useState(0.85);
  const [selectedId, setSelectedId] = useState("v1");

  const geometry = useMemo(() => {
    const qRad = degToRad(queryAngle);
    const qx = Math.cos(qRad);
    const qy = Math.sin(qRad);

    const coneHalfDeg = (Math.acos(Math.max(-1, Math.min(1, threshold))) * 180) / Math.PI;
    const coneStartDeg = Math.max(0, queryAngle - coneHalfDeg);
    const coneEndDeg = Math.min(90, queryAngle + coneHalfDeg);

    const verses = SAMPLE_VERSES.map((v) => {
      const vRad = degToRad(v.angleDeg);
      const vx = Math.cos(vRad);
      const vy = Math.sin(vRad);
      const cosSim = qx * vx + qy * vy;
      const deltaDeg = Math.abs(queryAngle - v.angleDeg);
      return {
        ...v,
        vx,
        vy,
        cosSim,
        deltaDeg,
        passed: cosSim >= threshold,
      };
    });

    const selected = verses.find((v) => v.id === selectedId) || verses[0];
    return { qx, qy, coneStartDeg, coneEndDeg, coneHalfDeg, verses, selected };
  }, [queryAngle, threshold, selectedId]);

  // SVG coordinate helpers (unit quarter-circle in quadrant I)
  const ox = 46;
  const oy = 264;
  const radius = 215;

  const toSvg = (x: number, y: number) => ({
    x: ox + x * radius,
    y: oy - y * radius,
  });

  const makeSectorPath = (startDeg: number, endDeg: number, r: number) => {
    const p1 = {
      x: ox + Math.cos(degToRad(startDeg)) * r,
      y: oy - Math.sin(degToRad(startDeg)) * r,
    };
    const p2 = {
      x: ox + Math.cos(degToRad(endDeg)) * r,
      y: oy - Math.sin(degToRad(endDeg)) * r,
    };
    return `M ${ox} ${oy} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 0 0 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z`;
  };

  const makeArcPath = (aDeg: number, bDeg: number, r: number) => {
    const s = Math.min(aDeg, bDeg);
    const e = Math.max(aDeg, bDeg);
    if (e - s < 0.5) return "";
    const p1 = {
      x: ox + Math.cos(degToRad(s)) * r,
      y: oy - Math.sin(degToRad(s)) * r,
    };
    const p2 = {
      x: ox + Math.cos(degToRad(e)) * r,
      y: oy - Math.sin(degToRad(e)) * r,
    };
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 0 0 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  };

  const qTip = toSvg(geometry.qx, geometry.qy);
  const sel = geometry.selected;
  const midArcDeg = (queryAngle + sel.angleDeg) / 2;
  const midArcPt = toSvg(
    Math.cos(degToRad(midArcDeg)) * 0.34,
    Math.sin(degToRad(midArcDeg)) * 0.34
  );

  return (
    <section id="word-embedding" className="scroll-mt-24 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--primary)]">
          <Compass className="h-3.5 w-3.5" />
          Bagian 1 · Fondasi Matematis
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
          Word Embedding &amp; Geometri Cosine Similarity
        </h2>
        <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-muted)]">
          Berdasarkan <em>Distributional Hypothesis</em>, kata-kata yang muncul dalam
          konteks serupa memiliki makna yang berdekatan. Setiap kata dipetakan menjadi
          vektor padat berdimensi tetap <strong>v ∈ ℝ<sup>d</sup></strong>, lalu setiap
          ayat direpresentasikan dengan <em>Mean Pooling</em> dan normalisasi L2 agar
          kemiripan makna dapat dihitung secara cepat melalui sudut antar vektor.
        </p>
      </div>

      {/* Formula cards */}
      <div className="grid gap-4 lg:grid-cols-2">
        <MathFormula
          title="Representasi Vektor Ayat (Mean Pooling + L2 Norm)"
          badge="Embedding Dokumen"
          variables={[
            { symbol: "Tᵢ", meaning: "himpunan token bermakna pada ayat ke-i" },
            { symbol: "v_w", meaning: "vektor kata berdimensi d dari model embedding" },
            { symbol: "‖dᵢ‖₂", meaning: "norma Euclidean: √(∑ dᵢ,ₖ²)" },
            { symbol: "d̂ᵢ", meaning: "vektor ayat ternormalisasi (panjang satuan = 1)" },
          ]}
        >
          <span>
            <strong>d</strong><sub>i</sub> =
          </span>
          <Frac num="1" den={<>|T<sub>i</sub>|</>} />
          <span>
            ∑<sub>w∈Tᵢ</sub> <strong>v</strong><sub>w</sub>
          </span>
          <span className="mx-2 text-[var(--text-muted)]">→</span>
          <span>
            <strong>d̂</strong><sub>i</sub> =
          </span>
          <Frac
            num={<><strong>d</strong><sub>i</sub></>}
            den={<>‖<strong>d</strong><sub>i</sub>‖<sub>2</sub></>}
          />
        </MathFormula>

        <MathFormula
          title="Cosine Similarity (Pada Vektor Ternormalisasi)"
          badge="Pengukuran Makna"
          variables={[
            { symbol: "q̂, d̂", meaning: "vektor satuan kueri dan vektor satuan ayat" },
            { symbol: "θ", meaning: "sudut antara vektor kueri dan vektor ayat" },
            { symbol: "sim ∈ [0,1]", meaning: "skor kemiripan setelah clip negatif" },
            { symbol: "τ", meaning: "ambang batas (threshold) penerimaan desimal" },
          ]}
        >
          <span>sim(<strong>q̂</strong>, <strong>d̂</strong>) = cos(θ) =</span>
          <Frac
            num={<><strong>q</strong> · <strong>d</strong></>}
            den={<>‖<strong>q</strong>‖<sub>2</sub> ‖<strong>d</strong>‖<sub>2</sub></>}
          />
          <span>=</span>
          <span>
            ∑<sub>k=1</sub><sup>d</sup> q̂<sub>k</sub> · d̂<sub>k</sub>
          </span>
        </MathFormula>
      </div>

      {/* Interactive 2D Unit-Circle Lab */}
      <Card>
        <CardHeader className="border-b border-[var(--border)] pb-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-bold text-[var(--text)]">
                Laboratorium Interaktif: Ruang Vektor 2D &amp; Sudut Cosine
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Putar sudut vektor kueri <strong>q̂</strong> atau ubah threshold{" "}
                <strong>τ</strong> untuk melihat kerucut penerimaan{" "}
                <code>cos(Δθ) ≥ τ</code> secara langsung.
              </p>
            </div>
            <Badge variant="emerald">
              Ilustrasi 2D · Skala d=2
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* SVG Canvas */}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3 lg:col-span-6">
              <svg
                viewBox="0 0 340 310"
                className="block h-auto w-full max-w-[380px]"
                role="img"
                aria-label="Diagram interaktif vektor satuan 2D dan cosine similarity"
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
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#d97706" />
                  </marker>
                  <marker
                    id="arrow-pass"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#059669" />
                  </marker>
                  <marker
                    id="arrow-fail"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
                  </marker>
                </defs>

                {/* Grid rings */}
                {[0.5, 1.0].map((r) => (
                  <path
                    key={r}
                    d={makeArcPath(0, 90, radius * r)}
                    fill="none"
                    stroke="var(--border)"
                    strokeWidth="1"
                    strokeDasharray={r === 0.5 ? "3 4" : undefined}
                  />
                ))}

                {/* Shaded acceptance cone */}
                {geometry.coneEndDeg > geometry.coneStartDeg && (
                  <path
                    d={makeSectorPath(
                      geometry.coneStartDeg,
                      geometry.coneEndDeg,
                      radius
                    )}
                    fill="rgba(5, 150, 105, 0.14)"
                    stroke="rgba(5, 150, 105, 0.35)"
                    strokeWidth="1"
                    strokeDasharray="4 3"
                  />
                )}

                {/* Axes */}
                <line
                  x1={ox}
                  y1={oy}
                  x2={ox + radius + 16}
                  y2={oy}
                  stroke="var(--text-muted)"
                  strokeWidth="1.2"
                />
                <line
                  x1={ox}
                  y1={oy}
                  x2={ox}
                  y2={oy - radius - 16}
                  stroke="var(--text-muted)"
                  strokeWidth="1.2"
                />
                <text
                  x={ox + radius + 14}
                  y={oy + 16}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-muted)"
                >
                  Dimensi 1 (x)
                </text>
                <text
                  x={ox + 8}
                  y={oy - radius - 10}
                  fontSize="10"
                  fill="var(--text-muted)"
                >
                  Dimensi 2 (y)
                </text>

                {/* Delta theta arc between query and selected verse */}
                {sel.deltaDeg > 1 && (
                  <>
                    <path
                      d={makeArcPath(queryAngle, sel.angleDeg, radius * 0.27)}
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="1.6"
                    />
                    <text
                      x={midArcPt.x}
                      y={midArcPt.y}
                      fontSize="10"
                      fontWeight="700"
                      fill="#d97706"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      Δθ {sel.deltaDeg.toFixed(0)}°
                    </text>
                  </>
                )}

                {/* Verse vectors */}
                {geometry.verses.map((v) => {
                  const tip = toSvg(v.vx, v.vy);
                  const lbl = toSvg(v.vx * 1.12, v.vy * 1.1);
                  const isSel = v.id === selectedId;
                  return (
                    <g
                      key={v.id}
                      onClick={() => setSelectedId(v.id)}
                      className="cursor-pointer"
                    >
                      <line
                        x1={ox}
                        y1={oy}
                        x2={tip.x}
                        y2={tip.y}
                        stroke={v.passed ? "#059669" : "#94a3b8"}
                        strokeWidth={isSel ? 3 : 2}
                        markerEnd={v.passed ? "url(#arrow-pass)" : "url(#arrow-fail)"}
                        opacity={isSel ? 1 : 0.78}
                      />
                      <circle
                        cx={tip.x}
                        cy={tip.y}
                        r={isSel ? 5.5 : 3.5}
                        fill={v.passed ? "#059669" : "#94a3b8"}
                        stroke="var(--surface)"
                        strokeWidth="1.5"
                      />
                      <text
                        x={lbl.x}
                        y={lbl.y}
                        fontSize="10"
                        fontWeight={isSel ? "700" : "600"}
                        fill={v.passed ? "var(--primary)" : "var(--text-muted)"}
                        textAnchor={v.angleDeg < 30 ? "start" : v.angleDeg > 65 ? "middle" : "start"}
                      >
                        {v.ref}
                      </text>
                    </g>
                  );
                })}

                {/* Query vector */}
                <line
                  x1={ox}
                  y1={oy}
                  x2={qTip.x}
                  y2={qTip.y}
                  stroke="#d97706"
                  strokeWidth="3"
                  markerEnd="url(#arrow-q)"
                />
                <circle
                  cx={qTip.x}
                  cy={qTip.y}
                  r="5"
                  fill="#d97706"
                  stroke="var(--surface)"
                  strokeWidth="1.5"
                />
                <text
                  x={ox + geometry.qx * (radius * 0.72) + (queryAngle < 45 ? -8 : 10)}
                  y={oy - geometry.qy * (radius * 0.72) + (queryAngle < 45 ? -10 : 4)}
                  fontSize="11"
                  fontWeight="700"
                  fill="#d97706"
                >
                  q̂ ({queryAngle}°)
                </text>
              </svg>

              <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
                  Vektor kueri <strong>q̂</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Lolos (≥ {threshold.toFixed(2)})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                  Tersaring (&lt; {threshold.toFixed(2)})
                </span>
              </div>
            </div>

            {/* Controls & live calculation */}
            <div className="space-y-5 lg:col-span-6">
              {/* Preset query chips */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--text)]">
                  Pilih Preset Topik Kueri
                </p>
                <div className="flex flex-wrap gap-2">
                  {QUERY_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setQueryAngle(preset.angleDeg)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                        Math.abs(queryAngle - preset.angleDeg) <= 3
                          ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                      )}
                    >
                      &ldquo;{preset.label}&rdquo; ({preset.angleDeg}°)
                    </button>
                  ))}
                </div>
              </div>

              {/* Sliders */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="cosine-angle-slider" className="font-semibold text-[var(--text)]">
                      Sudut Kueri θ<sub>q</sub>
                    </label>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                      {queryAngle}°
                    </span>
                  </div>
                  <input
                    id="cosine-angle-slider"
                    type="range"
                    min={0}
                    max={90}
                    step={1}
                    value={queryAngle}
                    onChange={(e) => setQueryAngle(Number(e.target.value))}
                    className="w-full accent-amber-600"
                  />
                  <p className="font-mono text-[10px] text-[var(--text-muted)]">
                    q̂ = ({geometry.qx.toFixed(3)}, {geometry.qy.toFixed(3)})
                  </p>
                </div>

                <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="cosine-threshold-slider" className="font-semibold text-[var(--text)]">
                      Threshold τ
                    </label>
                    <span className="font-mono font-bold text-[var(--primary)]">
                      {threshold.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="cosine-threshold-slider"
                    type="range"
                    min={0.3}
                    max={0.98}
                    step={0.02}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="w-full accent-emerald-600"
                  />
                  <p className="font-mono text-[10px] text-[var(--text-muted)]">
                    Batas sudut ±{geometry.coneHalfDeg.toFixed(1)}°
                  </p>
                </div>
              </div>

              {/* Verse selector list */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--text)]">
                  Pilih Ayat untuk Inspeksi Perhitungan Dot Product
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {geometry.verses.map((v) => {
                    const isSel = v.id === selectedId;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedId(v.id)}
                        className={cn(
                          "rounded-xl border p-2.5 text-left transition-all cursor-pointer",
                          isSel
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 shadow-xs"
                            : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/50"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[var(--text)]">
                            {v.ref}
                          </span>
                          <span
                            className={cn(
                              "font-mono text-xs font-bold",
                              v.passed ? "text-[var(--primary)]" : "text-[var(--text-muted)]"
                            )}
                          >
                            {v.cosSim.toFixed(4)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {v.topic} ({v.angleDeg}°)
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live arithmetic substitution */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 text-xs">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--text)]">
                    Substitusi Langsung: q̂ · {sel.ref}
                  </span>
                  <Badge variant={sel.passed ? "emerald" : "slate"}>
                    {sel.passed
                      ? `Lolos Threshold (≥ ${threshold.toFixed(2)})`
                      : `Tersaring (< ${threshold.toFixed(2)})`}
                  </Badge>
                </div>
                <p className="font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
                  q̂ = ({geometry.qx.toFixed(4)}, {geometry.qy.toFixed(4)})
                  <br />
                  d̂ = ({sel.vx.toFixed(4)}, {sel.vy.toFixed(4)})
                  <br />
                  cos({sel.deltaDeg.toFixed(1)}°) = ({geometry.qx.toFixed(3)} ×{" "}
                  {sel.vx.toFixed(3)}) + ({geometry.qy.toFixed(3)} ×{" "}
                  {sel.vy.toFixed(3)}) ={" "}
                  <strong className="text-[var(--primary)]">
                    {sel.cosSim.toFixed(4)}
                  </strong>
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

