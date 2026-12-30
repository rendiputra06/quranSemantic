"use client";

import { useMemo, useState } from "react";
import { Cpu } from "lucide-react";
import { Frac, MathFormula } from "@/components/landing/MathFormula";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

type ModelTab = "word2vec" | "fasttext" | "glove";

const SAMPLE_SENTENCE = [
  "jadikanlah",
  "sabar",
  "dan",
  "shalat",
  "sebagai",
  "penolongmu",
];

const FASTTEXT_PRESETS = ["kesabaran", "bersabar", "penolongmu", "keilmuan", "shalatnya"];

const GLOVE_TOKENS = ["sabar", "shalat", "pahala", "zakat"];
const GLOVE_COOC: number[][] = [
  [0, 14, 19, 3],
  [14, 0, 11, 42],
  [19, 11, 0, 16],
  [3, 42, 16, 0],
];

function extractCharNgrams(word: string, minN: number, maxN: number): string[] {
  const cleaned = word.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!cleaned) return [];
  const wrapped = `<${cleaned}>`;
  const out: string[] = [];
  const seen = new Set<string>();
  for (let n = minN; n <= maxN; n++) {
    for (let i = 0; i <= wrapped.length - n; i++) {
      const ng = wrapped.slice(i, i + n);
      if (!seen.has(ng) && ng !== wrapped) {
        seen.add(ng);
        out.push(ng);
      }
    }
  }
  return out;
}

export function EmbeddingModelsExplorer() {
  const [activeTab, setActiveTab] = useState<ModelTab>("word2vec");

  // Word2Vec interactive state
  const [centerIdx, setCenterIdx] = useState(1);
  const [windowSize, setWindowSize] = useState(2);

  // FastText interactive state
  const [ftWord, setFtWord] = useState("kesabaran");
  const [ftRange, setFtRange] = useState<"3-5" | "3-4" | "4-6">("3-5");

  // GloVe interactive state
  const [xMax, setXMax] = useState(100);
  const [alpha, setAlpha] = useState(0.75);

  const w2vPairs = useMemo(() => {
    const target = SAMPLE_SENTENCE[centerIdx];
    const pairs: Array<{ target: string; context: string; offset: number }> = [];
    for (let i = 0; i < SAMPLE_SENTENCE.length; i++) {
      if (i === centerIdx) continue;
      if (Math.abs(i - centerIdx) <= windowSize) {
        pairs.push({
          target,
          context: SAMPLE_SENTENCE[i],
          offset: i - centerIdx,
        });
      }
    }
    return pairs;
  }, [centerIdx, windowSize]);

  const ftNgrams = useMemo(() => {
    const [minStr, maxStr] = ftRange.split("-");
    return extractCharNgrams(ftWord, Number(minStr), Number(maxStr));
  }, [ftWord, ftRange]);

  const gloveCurve = useMemo(() => {
    const maxX = 160;
    const pts: Array<{ x: number; y: number }> = [];
    for (let x = 0; x <= maxX; x += 2) {
      const fx = x < xMax ? Math.pow(x / xMax, alpha) : 1.0;
      pts.push({ x, y: fx });
    }
    const w = 360;
    const h = 175;
    const padL = 38;
    const padR = 16;
    const padT = 16;
    const padB = 30;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const toSvg = (x: number, y: number) => ({
      sx: padL + (x / maxX) * pw,
      sy: padT + (1 - y) * ph,
    });
    const pathD = pts
      .map((p, i) => {
        const { sx, sy } = toSvg(p.x, p.y);
        return `${i === 0 ? "M" : "L"} ${sx.toFixed(1)} ${sy.toFixed(1)}`;
      })
      .join(" ");
    const capPt = toSvg(Math.min(xMax, maxX), 1.0);
    return { w, h, padL, padR, padT, padB, pw, ph, pathD, capPt, toSvg };
  }, [xMax, alpha]);

  return (
    <section id="arsitektur-model" className="scroll-mt-24 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--primary)]">
          <Cpu className="h-3.5 w-3.5" />
          Bagian 2 · Tiga Arsitektur Dasar
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
          Eksplorasi Word2Vec, FastText, dan GloVe
        </h2>
        <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-muted)]">
          Masing-masing model menangkap aspek semantik yang berbeda: konteks lokal,
          struktur morfologi sub-kata, hingga statistik co-occurrence global. Pilih tab
          di bawah untuk mempelajari rumus dan mencoba simulasi interaktifnya.
        </p>
      </div>

      {/* Model tabs */}
      <div
        role="tablist"
        aria-label="Arsitektur Word Embedding"
        className="inline-flex flex-wrap gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xs"
      >
        {(
          [
            { id: "word2vec", label: "Word2Vec (Skip-Gram)" },
            { id: "fasttext", label: "FastText (Subword)" },
            { id: "glove", label: "GloVe (Co-occurrence)" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "rounded-xl px-4 py-2 text-xs font-semibold transition-all sm:text-sm cursor-pointer",
              activeTab === tab.id
                ? "bg-[var(--primary)] text-white shadow-xs"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="pt-6">
          {activeTab === "word2vec" && (
            <div className="space-y-5">
              <div className="grid gap-4 lg:grid-cols-2">
                <MathFormula
                  title="Fungsi Objektif Skip-Gram"
                  badge="Konteks Lokal"
                  variables={[
                    { symbol: "T", meaning: "jumlah total token dalam korpus" },
                    { symbol: "c", meaning: "ukuran jendela konteks kiri & kanan" },
                    { symbol: "wₜ", meaning: "kata target (tengah)" },
                    { symbol: "wₜ₊ⱼ", meaning: "kata konteks di sekitar wₜ" },
                  ]}
                >
                  <span>ℒ =</span>
                  <Frac num="1" den="T" />
                  <span>
                    ∑<sub>t=1</sub><sup>T</sup> ∑<sub>-c ≤ j ≤ c, j≠0</sub> log P(w
                    <sub>t+j</sub> | w<sub>t</sub>)
                  </span>
                </MathFormula>

                <MathFormula
                  title="Probabilitas Softmax"
                  badge="Vektor Target & Konteks"
                  variables={[
                    { symbol: "v_w", meaning: "vektor input kata pusat wᵢ" },
                    { symbol: "v′_w", meaning: "vektor output kata konteks wₒ" },
                    { symbol: "W", meaning: "ukuran total kosakata" },
                  ]}
                >
                  <span>
                    P(w<sub>O</sub> | w<sub>I</sub>) =
                  </span>
                  <Frac
                    num={
                      <>
                        exp(<strong>v′</strong><sub>wₒ</sub><sup>⊤</sup>{" "}
                        <strong>v</strong><sub>wᵢ</sub>)
                      </>
                    }
                    den={
                      <>
                        ∑<sub>w=1</sub><sup>W</sup> exp(<strong>v′</strong>
                        <sub>w</sub><sup>⊤</sup> <strong>v</strong><sub>wᵢ</sub>)
                      </>
                    }
                  />
                </MathFormula>
              </div>

              {/* Interactive Context Window Visualizer */}
              <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text)]">
                      Simulator Jendela Konteks Skip-Gram
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Klik salah satu kata sebagai kata pusat <strong>w<sub>t</sub></strong>{" "}
                      dan atur ukuran jendela <strong>c</strong>.
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-xs">
                    <span className="px-2 text-[var(--text-muted)]">c =</span>
                    {[1, 2, 3].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setWindowSize(val)}
                        className={cn(
                          "rounded-lg px-2.5 py-1 font-mono font-semibold cursor-pointer",
                          windowSize === val
                            ? "bg-[var(--primary)] text-white"
                            : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                        )}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {SAMPLE_SENTENCE.map((tok, idx) => {
                    const isCenter = idx === centerIdx;
                    const dist = Math.abs(idx - centerIdx);
                    const inContext = !isCenter && dist <= windowSize;
                    return (
                      <button
                        key={`${tok}-${idx}`}
                        type="button"
                        onClick={() => setCenterIdx(idx)}
                        className={cn(
                          "rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all cursor-pointer",
                          isCenter
                            ? "border-[var(--primary)] bg-[var(--primary)] text-white shadow-sm"
                            : inContext
                              ? "border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--primary)]/50"
                        )}
                      >
                        <span>{tok}</span>
                        <span className="ml-1.5 font-mono text-[10px] opacity-80">
                          {isCenter ? "wₜ" : inContext ? `${idx - centerIdx > 0 ? "+" : ""}${idx - centerIdx}` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Pasangan Latih (target → konteks) yang Dihasilkan ({w2vPairs.length}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {w2vPairs.map((pair, idx) => (
                      <span
                        key={idx}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--text)]"
                      >
                        <strong className="text-[var(--primary)]">{pair.target}</strong>{" "}
                        → <span className="text-amber-700 dark:text-amber-300">{pair.context}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "fasttext" && (
            <div className="space-y-5">
              <MathFormula
                title="Komposisi Vektor Sub-kata (Character N-grams)"
                badge="Tangguh terhadap OOV"
                variables={[
                  { symbol: "G_w", meaning: "himpunan n-gram karakter dari kata bertanda batas <w>" },
                  { symbol: "z_w", meaning: "vektor kata utuh (jika ada di kosakata)" },
                  { symbol: "z_g", meaning: "vektor masing-masing fragmen karakter n-gram g" },
                  { symbol: "v_w", meaning: "vektor akhir hasil penjumlahan kata utuh & rata-rata sub-kata" },
                ]}
              >
                <span>
                  <strong>v</strong><sub>w</sub> = <strong>z</strong><sub>w</sub> +
                </span>
                <Frac num="1" den={<>|G<sub>w</sub>|</>} />
                <span>
                  ∑<sub>g ∈ G<sub>w</sub></sub> <strong>z</strong><sub>g</sub>
                </span>
              </MathFormula>

              <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4">
                <div className="grid gap-3 md:grid-cols-12 md:items-end">
                  <div className="md:col-span-6">
                    <label
                      htmlFor="fasttext-word-input"
                      className="mb-1.5 block text-xs font-semibold text-[var(--text)]"
                    >
                      Uji Dekomposisi Sub-kata Bahasa Indonesia
                    </label>
                    <Input
                      id="fasttext-word-input"
                      value={ftWord}
                      onChange={(e) => setFtWord(e.target.value)}
                      placeholder="Contoh: kesabaran"
                      maxLength={32}
                    />
                  </div>
                  <div className="md:col-span-6">
                    <span className="mb-1.5 block text-xs font-semibold text-[var(--text)]">
                      Rentang Panjang N-gram
                    </span>
                    <div className="inline-flex gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-xs">
                      {(["3-5", "3-4", "4-6"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setFtRange(r)}
                          className={cn(
                            "rounded-lg px-3 py-1 font-mono font-semibold cursor-pointer",
                            ftRange === r
                              ? "bg-[var(--primary)] text-white"
                              : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                          )}
                        >
                          {r} gram
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-muted)]">Preset:</span>
                  {FASTTEXT_PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setFtWord(p)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-xs font-medium cursor-pointer",
                        ftWord.trim().toLowerCase() === p
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--primary)]"
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      Token berbatas:{" "}
                      <code className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-bold text-[var(--primary)]">
                        &lt;{ftWord.trim().toLowerCase().replace(/[^a-z0-9]/g, "") || "..."}&gt;
                      </code>
                    </span>
                    <Badge variant="teal">|G_w| = {ftNgrams.length} sub-kata</Badge>
                  </div>
                  <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pt-1">
                    {ftNgrams.length === 0 ? (
                      <span className="text-xs text-[var(--text-muted)]">
                        Ketik minimal 3 huruf untuk melihat fragmen sub-kata.
                      </span>
                    ) : (
                      ftNgrams.map((ng) => {
                        const isRootHit = ng.includes("sabar") || ng.includes("ilmu") || ng.includes("shalat") || ng.includes("tolong");
                        return (
                          <span
                            key={ng}
                            className={cn(
                              "rounded-md border px-2 py-0.5 font-mono text-[11px]",
                              isRootHit
                                ? "border-[var(--primary)] bg-[var(--primary-soft)] font-semibold text-[var(--primary)]"
                                : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]"
                            )}
                          >
                            {ng}
                          </span>
                        );
                      })
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    Imbuhan seperti <em>ke-...-an</em> atau <em>ber-</em> tetap berbagi
                    fragmen karakter dengan kata dasarnya, sehingga kata langka atau OOV
                    masih menghasilkan vektor bermakna.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "glove" && (
            <div className="space-y-5">
              <div className="grid gap-4 lg:grid-cols-2">
                <MathFormula
                  title="Fungsi Biaya GloVe (Weighted Least Squares)"
                  badge="Statistik Global"
                  variables={[
                    { symbol: "Xᵢⱼ", meaning: "frekuensi muncul bersamaan kata i dan j" },
                    { symbol: "wᵢ, w̃ⱼ", meaning: "vektor kata dan vektor konteks" },
                    { symbol: "bᵢ, b̃ⱼ", meaning: "bias skalar kata i dan j" },
                    { symbol: "f(Xᵢⱼ)", meaning: "pembobot agar kata sangat umum tidak mendominasi" },
                  ]}
                >
                  <span>J =</span>
                  <span>
                    ∑<sub>i,j=1</sub><sup>V</sup> f(X<sub>ij</sub>)(
                    <strong>w</strong><sub>i</sub><sup>⊤</sup> <strong>w̃</strong>
                    <sub>j</sub> + b<sub>i</sub> + b̃<sub>j</sub> − log X<sub>ij</sub>)
                    <sup>2</sup>
                  </span>
                </MathFormula>

                <MathFormula
                  title="Fungsi Pembobotan f(x)"
                  badge="Redaman Frekuensi"
                  variables={[
                    { symbol: "x_max", meaning: "ambang saturasi bobot (umumnya 100)" },
                    { symbol: "α", meaning: "pangkat kelengkungan (umumnya 0.75)" },
                  ]}
                >
                  <span>f(x) = min</span>
                  <span>(1,</span>
                  <span>
                    (<Frac num="x" den={<span>x<sub>max</sub></span>} />)
                    <sup>α</sup>
                  </span>
                  <span>)</span>
                </MathFormula>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                {/* Weighting curve SVG */}
                <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--text)]">
                      Kurva Interaktif Fungsi Pembobotan f(x)
                    </h3>
                    <span className="font-mono text-[11px] text-[var(--primary)]">
                      x<sub>max</sub>={xMax}, α={alpha.toFixed(2)}
                    </span>
                  </div>

                  <svg
                    viewBox={`0 0 ${gloveCurve.w} ${gloveCurve.h}`}
                    className="block h-auto w-full rounded-xl border border-[var(--border)] bg-[var(--surface)]"
                    role="img"
                    aria-label="Kurva fungsi pembobotan GloVe f(x)"
                  >
                    {/* Grid */}
                    {[0, 0.5, 1.0].map((yv) => {
                      const { sy } = gloveCurve.toSvg(0, yv);
                      return (
                        <g key={yv}>
                          <line
                            x1={gloveCurve.padL}
                            y1={sy}
                            x2={gloveCurve.w - gloveCurve.padR}
                            y2={sy}
                            stroke="var(--border)"
                            strokeDasharray="3 3"
                          />
                          <text
                            x={gloveCurve.padL - 6}
                            y={sy + 3}
                            textAnchor="end"
                            fontSize="9"
                            fill="var(--text-muted)"
                          >
                            {yv.toFixed(1)}
                          </text>
                        </g>
                      );
                    })}
                    {[0, 40, 80, 120, 160].map((xv) => {
                      const { sx } = gloveCurve.toSvg(xv, 0);
                      return (
                        <text
                          key={xv}
                          x={sx}
                          y={gloveCurve.h - 10}
                          textAnchor="middle"
                          fontSize="9"
                          fill="var(--text-muted)"
                        >
                          {xv}
                        </text>
                      );
                    })}
                    {/* Axes */}
                    <line
                      x1={gloveCurve.padL}
                      y1={gloveCurve.padT}
                      x2={gloveCurve.padL}
                      y2={gloveCurve.h - gloveCurve.padB}
                      stroke="var(--text-muted)"
                      strokeWidth="1"
                    />
                    <line
                      x1={gloveCurve.padL}
                      y1={gloveCurve.h - gloveCurve.padB}
                      x2={gloveCurve.w - gloveCurve.padR}
                      y2={gloveCurve.h - gloveCurve.padB}
                      stroke="var(--text-muted)"
                      strokeWidth="1"
                    />
                    {/* Curve */}
                    <path
                      d={gloveCurve.pathD}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="2.5"
                    />
                    {/* Saturation marker */}
                    <line
                      x1={gloveCurve.capPt.sx}
                      y1={gloveCurve.capPt.sy}
                      x2={gloveCurve.capPt.sx}
                      y2={gloveCurve.h - gloveCurve.padB}
                      stroke="#d97706"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={gloveCurve.capPt.sx}
                      cy={gloveCurve.capPt.sy}
                      r="4"
                      fill="#d97706"
                    />
                    <text
                      x={Math.min(gloveCurve.capPt.sx + 6, gloveCurve.w - 64)}
                      y={gloveCurve.capPt.sy - 4}
                      fontSize="9"
                      fontWeight="700"
                      fill="#d97706"
                    >
                      x_max={xMax}
                    </text>
                  </svg>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <label htmlFor="glove-xmax" className="font-medium text-[var(--text)]">
                          x<sub>max</sub>
                        </label>
                        <span className="font-mono text-[var(--primary)]">{xMax}</span>
                      </div>
                      <input
                        id="glove-xmax"
                        type="range"
                        min={20}
                        max={150}
                        step={5}
                        value={xMax}
                        onChange={(e) => setXMax(Number(e.target.value))}
                        className="w-full accent-emerald-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <label htmlFor="glove-alpha" className="font-medium text-[var(--text)]">
                          α (eksponen)
                        </label>
                        <span className="font-mono text-[var(--primary)]">
                          {alpha.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="glove-alpha"
                        type="range"
                        min={0.25}
                        max={1.0}
                        step={0.05}
                        value={alpha}
                        onChange={(e) => setAlpha(Number(e.target.value))}
                        className="w-full accent-emerald-600"
                      />
                    </div>
                  </div>
                </div>

                {/* Mini Co-occurrence Matrix */}
                <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 lg:col-span-5">
                  <h3 className="text-sm font-bold text-[var(--text)]">
                    Ilustrasi Matriks Co-occurrence X<sub>ij</sub>
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                    <table className="w-full text-center text-xs">
                      <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--text-muted)]">
                        <tr>
                          <th className="p-2 text-left">Kata</th>
                          {GLOVE_TOKENS.map((t) => (
                            <th key={t} className="p-2">{t}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] font-mono">
                        {GLOVE_TOKENS.map((rowTok, ri) => (
                          <tr key={rowTok}>
                            <td className="p-2 text-left font-sans font-semibold text-[var(--text)]">
                              {rowTok}
                            </td>
                            {GLOVE_COOC[ri].map((val, ci) => {
                              const intensity = val / 42;
                              return (
                                <td
                                  key={ci}
                                  className="p-2"
                                  style={{
                                    backgroundColor:
                                      val === 0
                                        ? "transparent"
                                        : `rgba(5, 150, 105, ${(0.08 + intensity * 0.42).toFixed(2)})`,
                                  }}
                                >
                                  {val}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    <strong>Catatan Korpus Aktif:</strong> Model pretrained GloVe Al-Quran
                    menggunakan token <em>kata dasar (stemmed)</em> seperti{" "}
                    <code>sabar</code> dan <code>coba</code>, sehingga unggul pada
                    statistik domain Al-Quran.
                  </p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Summary Comparison Matrix */}
      <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-3 font-semibold">Model</th>
              <th className="px-4 py-3 font-semibold">Basis Pelatihan</th>
              <th className="px-4 py-3 font-semibold">Unit Representasi</th>
              <th className="px-4 py-3 font-semibold">Penanganan OOV</th>
              <th className="px-4 py-3 font-semibold">Dimensi Aktif</th>
              <th className="px-4 py-3 font-semibold">Peran di Multi-View</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] text-[var(--text)]">
            <tr>
              <td className="px-4 py-3 font-bold text-[var(--primary)]">Word2Vec</td>
              <td className="px-4 py-3 text-[var(--text-muted)]">Prediksi konteks lokal (window)</td>
              <td className="px-4 py-3">Kata utuh</td>
              <td className="px-4 py-3"><Badge variant="amber">Terbatas</Badge></td>
              <td className="px-4 py-3 font-mono">200D</td>
              <td className="px-4 py-3 text-[var(--text-muted)]">Menangkap sinonim &amp; analogi umum</td>
            </tr>
            <tr>
              <td className="px-4 py-3 font-bold text-teal-600 dark:text-teal-400">FastText</td>
              <td className="px-4 py-3 text-[var(--text-muted)]">Skip-Gram + sub-kata</td>
              <td className="px-4 py-3">Kata + character n-gram</td>
              <td className="px-4 py-3"><Badge variant="emerald">Tangguh (N-gram)</Badge></td>
              <td className="px-4 py-3 font-mono">100D</td>
              <td className="px-4 py-3 text-[var(--text-muted)]">Menangkap variasi imbuhan Indonesia</td>
            </tr>
            <tr>
              <td className="px-4 py-3 font-bold text-amber-600 dark:text-amber-400">GloVe</td>
              <td className="px-4 py-3 text-[var(--text-muted)]">Co-occurrence global (log Xᵢⱼ)</td>
              <td className="px-4 py-3">Kata dasar (stemmed)</td>
              <td className="px-4 py-3"><Badge variant="amber">Terbatas</Badge></td>
              <td className="px-4 py-3 font-mono">100D</td>
              <td className="px-4 py-3 text-[var(--text-muted)]">Menangkap ko-kemunculan domain ayat</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

