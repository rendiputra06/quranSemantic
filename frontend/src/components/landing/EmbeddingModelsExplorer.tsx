"use client";

import { useMemo, useState } from "react";
import { Frac, MathFormula } from "@/components/landing/MathFormula";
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

const FASTTEXT_PRESETS = [
  "kesabaran",
  "bersabar",
  "penolongmu",
  "keilmuan",
  "shalatnya",
];

const GLOVE_TOKENS = ["sabar", "shalat", "pahala", "zakat"];
const GLOVE_COOC: number[][] = [
  [0, 14, 19, 3],
  [14, 0, 11, 42],
  [19, 11, 0, 16],
  [3, 42, 16, 0],
];

function extractCharNgrams(
  word: string,
  minN: number,
  maxN: number
): string[] {
  const cleaned = word
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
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

  const [centerIdx, setCenterIdx] = useState(1);
  const [windowSize, setWindowSize] = useState(2);

  const [ftWord, setFtWord] = useState("kesabaran");
  const [ftRange, setFtRange] = useState<"3-5" | "3-4" | "4-6">("3-5");

  const [xMax, setXMax] = useState(100);
  const [alpha, setAlpha] = useState(0.75);

  const w2vPairs = useMemo(() => {
    const target = SAMPLE_SENTENCE[centerIdx];
    const pairs: Array<{ target: string; context: string }> = [];
    for (let i = 0; i < SAMPLE_SENTENCE.length; i++) {
      if (i === centerIdx) continue;
      if (Math.abs(i - centerIdx) <= windowSize) {
        pairs.push({ target, context: SAMPLE_SENTENCE[i] });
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
    return { w, h, padL, padR, padT, padB, pathD, capPt, toSvg };
  }, [xMax, alpha]);

  return (
    <section
      id="arsitektur-model"
      className="scroll-mt-24 space-y-6 border-t border-[var(--border)] pt-12"
    >
      <div className="max-w-3xl space-y-2">
        <p className="font-mono text-xs font-semibold text-[var(--primary)]">
          02
        </p>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text)]">
          Word2Vec, FastText, dan GloVe
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-muted)]">
          Ketiga model membentuk vektor dari sinyal teks yang berbeda. Word2Vec
          belajar dari prediksi konteks sekitar, FastText memecah kata ke fragmen
          karakter n-gram, dan GloVe memfaktorisasi matriks kemunculan bersama
          global.
        </p>
      </div>

      {/* Underline tabs */}
      <div
        role="tablist"
        aria-label="Arsitektur Word Embedding"
        className="flex flex-wrap gap-6 border-b border-[var(--border)]"
      >
        {(
          [
            { id: "word2vec", label: "Word2Vec (Skip-Gram)" },
            { id: "fasttext", label: "FastText (Sub-kata)" },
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
              "-mb-px border-b-2 pb-2.5 text-sm font-semibold transition-colors cursor-pointer",
              activeTab === tab.id
                ? "border-[var(--primary)] text-[var(--primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-5">
        {activeTab === "word2vec" && (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <MathFormula
                title="Objektif Skip-Gram"
                variables={[
                  { symbol: "T", meaning: "total token korpus" },
                  { symbol: "c", meaning: "lebar jendela kiri dan kanan" },
                  { symbol: "wₜ", meaning: "kata pusat" },
                ]}
              >
                <span>ℒ =</span>
                <Frac num="1" den="T" />
                <span>
                  ∑<sub>t=1</sub>
                  <sup>T</sup> ∑<sub>-c ≤ j ≤ c, j≠0</sub> log P(w
                  <sub>t+j</sub> | w<sub>t</sub>)
                </span>
              </MathFormula>

              <MathFormula
                title="Probabilitas Softmax"
                variables={[
                  { symbol: "v_w", meaning: "vektor input kata pusat" },
                  { symbol: "v′_w", meaning: "vektor output kata konteks" },
                  { symbol: "W", meaning: "ukuran kosakata" },
                ]}
              >
                <span>
                  P(w<sub>O</sub> | w<sub>I</sub>) =
                </span>
                <Frac
                  num={
                    <>
                      exp(<strong>v′</strong>
                      <sub>wₒ</sub>
                      <sup>⊤</sup> <strong>v</strong>
                      <sub>wᵢ</sub>)
                    </>
                  }
                  den={
                    <>
                      ∑<sub>w=1</sub>
                      <sup>W</sup> exp(<strong>v′</strong>
                      <sub>w</sub>
                      <sup>⊤</sup> <strong>v</strong>
                      <sub>wᵢ</sub>)
                    </>
                  }
                />
              </MathFormula>
            </div>

            <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <p className="text-xs text-[var(--text-muted)]">
                  Klik kata di kalimat berikut sebagai kata pusat w<sub>t</sub>{" "}
                  dan ubah lebar jendela c.
                </p>
                <div className="inline-flex items-center gap-1 text-xs">
                  <span className="mr-1 font-mono text-[var(--text-muted)]">
                    c =
                  </span>
                  {[1, 2, 3].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setWindowSize(val)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 font-mono font-semibold cursor-pointer",
                        windowSize === val
                          ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                          : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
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
                        "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer",
                        isCenter
                          ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                          : inContext
                            ? "border-amber-500/60 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                            : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--primary)]/50"
                      )}
                    >
                      <span>{tok}</span>
                      <span className="ml-1.5 font-mono text-[10px] opacity-80">
                        {isCenter
                          ? "wₜ"
                          : inContext
                            ? `${idx - centerIdx > 0 ? "+" : ""}${idx - centerIdx}`
                            : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="border-t border-[var(--border)] pt-3 font-mono text-xs leading-relaxed text-[var(--text-muted)]">
                Pasangan latih ({w2vPairs.length}):{" "}
                {w2vPairs.map((pair, idx) => (
                  <span key={idx}>
                    {idx > 0 ? ", " : ""}
                    <span className="text-[var(--text)]">
                      ({pair.target} → {pair.context})
                    </span>
                  </span>
                ))}
              </p>
            </div>
          </>
        )}

        {activeTab === "fasttext" && (
          <>
            <MathFormula
              title="Komposisi vektor sub-kata"
              variables={[
                {
                  symbol: "G_w",
                  meaning: "himpunan n-gram karakter dari kata berbatas <w>",
                },
                {
                  symbol: "z_w",
                  meaning: "vektor kata utuh (jika ada di kosakata)",
                },
                { symbol: "z_g", meaning: "vektor fragmen n-gram g" },
              ]}
            >
              <span>
                <strong>v</strong>
                <sub>w</sub> = <strong>z</strong>
                <sub>w</sub> +
              </span>
              <Frac
                num="1"
                den={
                  <>
                    |G<sub>w</sub>|
                  </>
                }
              />
              <span>
                ∑<sub>g ∈ G<sub>w</sub></sub> <strong>z</strong>
                <sub>g</sub>
              </span>
            </MathFormula>

            <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="grid gap-3 md:grid-cols-12 md:items-end">
                <div className="md:col-span-6">
                  <label
                    htmlFor="fasttext-word-input"
                    className="mb-1.5 block text-xs font-medium text-[var(--text)]"
                  >
                    Kata bahasa Indonesia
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
                  <span className="mb-1.5 block text-xs font-medium text-[var(--text)]">
                    Rentang n-gram
                  </span>
                  <div className="inline-flex gap-1 text-xs">
                    {(["3-5", "3-4", "4-6"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setFtRange(r)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 font-mono font-semibold cursor-pointer",
                          ftRange === r
                            ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                            : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                        )}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {FASTTEXT_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setFtWord(p)}
                    className={cn(
                      "rounded-md border px-2.5 py-0.5 text-xs cursor-pointer",
                      ftWord.trim().toLowerCase() === p
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] font-medium text-[var(--primary)]"
                        : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span>
                    Token berbatas{" "}
                    <code className="font-semibold text-[var(--text)]">
                      &lt;
                      {ftWord
                        .trim()
                        .toLowerCase()
                        .replace(/[^a-z0-9]/g, "") || "..."}
                      &gt;
                    </code>
                  </span>
                  <span className="font-mono text-[var(--primary)]">
                    |G_w| = {ftNgrams.length}
                  </span>
                </div>
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pt-1">
                  {ftNgrams.length === 0 ? (
                    <span className="text-xs text-[var(--text-muted)]">
                      Ketik minimal 3 huruf.
                    </span>
                  ) : (
                    ftNgrams.map((ng) => {
                      const isRootHit =
                        ng.includes("sabar") ||
                        ng.includes("ilmu") ||
                        ng.includes("shalat") ||
                        ng.includes("tolong");
                      return (
                        <span
                          key={ng}
                          className={cn(
                            "rounded border px-2 py-0.5 font-mono text-[11px]",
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
                  Kata berimbuhan seperti kesabaran dan bersabar berbagi fragmen
                  sabar, sehingga FastText tetap membentuk vektor meski kata
                  utuhnya tidak ada di kosakata latih.
                </p>
              </div>
            </div>
          </>
        )}

        {activeTab === "glove" && (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <MathFormula
                title="Fungsi biaya GloVe"
                variables={[
                  { symbol: "Xᵢⱼ", meaning: "frekuensi muncul bersama kata i, j" },
                  { symbol: "wᵢ, w̃ⱼ", meaning: "vektor kata dan konteks" },
                  { symbol: "bᵢ, b̃ⱼ", meaning: "bias skalar" },
                ]}
              >
                <span>J =</span>
                <span>
                  ∑<sub>i,j=1</sub>
                  <sup>V</sup> f(X<sub>ij</sub>)(
                  <strong>w</strong>
                  <sub>i</sub>
                  <sup>⊤</sup> <strong>w̃</strong>
                  <sub>j</sub> + b<sub>i</sub> + b̃<sub>j</sub> − log X
                  <sub>ij</sub>)<sup>2</sup>
                </span>
              </MathFormula>

              <MathFormula
                title="Pembobot frekuensi f(x)"
                variables={[
                  { symbol: "x_max", meaning: "titik saturasi bobot" },
                  { symbol: "α", meaning: "eksponen redaman" },
                ]}
              >
                <span>f(x) = min(1, (</span>
                <Frac
                  num="x"
                  den={
                    <span>
                      x<sub>max</sub>
                    </span>
                  }
                />
                <span>
                  )<sup>α</sup>)
                </span>
              </MathFormula>
            </div>

            <div className="grid gap-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text)]">
                    Kurva f(x)
                  </span>
                  <span className="font-mono text-[var(--primary)]">
                    x<sub>max</sub>={xMax}, α={alpha.toFixed(2)}
                  </span>
                </div>

                <svg
                  viewBox={`0 0 ${gloveCurve.w} ${gloveCurve.h}`}
                  className="block h-auto w-full rounded-lg border border-[var(--border)] bg-[var(--bg)]"
                  role="img"
                  aria-label="Kurva fungsi pembobotan GloVe f(x)"
                >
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
                  <path
                    d={gloveCurve.pathD}
                    fill="none"
                    stroke="#059669"
                    strokeWidth="2.5"
                  />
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
                      <label
                        htmlFor="glove-xmax"
                        className="font-medium text-[var(--text)]"
                      >
                        x<sub>max</sub>
                      </label>
                      <span className="font-mono text-[var(--primary)]">
                        {xMax}
                      </span>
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
                      <label
                        htmlFor="glove-alpha"
                        className="font-medium text-[var(--text)]"
                      >
                        α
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

              <div className="space-y-3 lg:col-span-5">
                <p className="text-xs font-semibold text-[var(--text)]">
                  Contoh matriks X<sub>ij</sub>
                </p>
                <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                  <table className="w-full text-center text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--text-muted)]">
                      <tr>
                        <th className="p-2 text-left">Kata</th>
                        {GLOVE_TOKENS.map((t) => (
                          <th key={t} className="p-2">
                            {t}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] font-mono">
                      {GLOVE_TOKENS.map((rowTok, ri) => (
                        <tr key={rowTok}>
                          <td className="p-2 text-left font-sans font-medium text-[var(--text)]">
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
                  File pretrained <code>alquran_vectors.txt</code> menyimpan
                  token kata dasar (stemmed) seperti <code>sabar</code> dan{" "}
                  <code>coba</code>. Kueri berimbuhan seperti{" "}
                  <code>kesabaran</code> akan terbaca OOV pada GloVe.
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Plain comparison table */}
      <div className="overflow-x-auto border-t border-[var(--border)] pt-2">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <tr>
              <th className="py-2.5 pr-4 font-semibold">Model</th>
              <th className="px-4 py-2.5 font-semibold">Basis pelatihan</th>
              <th className="px-4 py-2.5 font-semibold">Unit</th>
              <th className="px-4 py-2.5 font-semibold">Penanganan OOV</th>
              <th className="py-2.5 pl-4 text-right font-semibold">Dimensi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] text-[var(--text)]">
            <tr>
              <td className="py-2.5 pr-4 font-semibold">Word2Vec</td>
              <td className="px-4 py-2.5 text-[var(--text-muted)]">
                Prediksi konteks lokal (Wikipedia ID)
              </td>
              <td className="px-4 py-2.5">Kata utuh</td>
              <td className="px-4 py-2.5 text-[var(--text-muted)]">
                Kosakata tetap
              </td>
              <td className="py-2.5 pl-4 text-right font-mono">200D</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-semibold">FastText</td>
              <td className="px-4 py-2.5 text-[var(--text-muted)]">
                Skip-Gram + sub-kata
              </td>
              <td className="px-4 py-2.5">Kata + character n-gram</td>
              <td className="px-4 py-2.5 text-[var(--primary)]">
                Sub-kata n-gram
              </td>
              <td className="py-2.5 pl-4 text-right font-mono">100D</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-semibold">GloVe</td>
              <td className="px-4 py-2.5 text-[var(--text-muted)]">
                Co-occurrence global (korpus Al-Quran)
              </td>
              <td className="px-4 py-2.5">Kata dasar (stemmed)</td>
              <td className="px-4 py-2.5 text-[var(--text-muted)]">
                Kosakata tetap (kata dasar)
              </td>
              <td className="py-2.5 pl-4 text-right font-mono">100D</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
