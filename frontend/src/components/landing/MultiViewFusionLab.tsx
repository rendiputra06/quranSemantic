"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { Frac, MathFormula } from "@/components/landing/MathFormula";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { apiFetch, ApiError } from "@/lib/api";
import type {
  MultiViewAggregation,
  PlaygroundSimulateResponse,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

interface IllustrativeCase {
  id: string;
  ref: string;
  label: string;
  desc: string;
  scores: { word2vec: number; fasttext: number; glove: number };
  ranks: { word2vec: number; fasttext: number; glove: number };
}

const CASES: IllustrativeCase[] = [
  {
    id: "case_a",
    ref: "QS 2:153",
    label: "Konsensus 3 view",
    desc: "Ketiga model memberi skor ≥ 0.25 sehingga bonus voting β ditambahkan.",
    scores: { word2vec: 0.72, fasttext: 0.68, glove: 0.61 },
    ranks: { word2vec: 1, fasttext: 2, glove: 1 },
  },
  {
    id: "case_b",
    ref: "QS 2:155",
    label: "GloVe OOV",
    desc: "GloVe bernilai 0.00, rata-rata hanya membagi bobot view yang aktif.",
    scores: { word2vec: 0.64, fasttext: 0.59, glove: 0.0 },
    ranks: { word2vec: 3, fasttext: 4, glove: 15 },
  },
  {
    id: "case_c",
    ref: "QS 3:200",
    label: "Satu view tinggi",
    desc: "Hanya 1 view melewati 0.25, bonus voting tidak berlaku.",
    scores: { word2vec: 0.58, fasttext: 0.22, glove: 0.19 },
    ranks: { word2vec: 5, fasttext: 12, glove: 14 },
  },
];

const WEIGHT_PRESETS = [
  { label: "1 : 1 : 1", w2v: 1.0, ft: 1.0, glove: 1.0 },
  { label: "1.5 : 1 : 0.8", w2v: 1.5, ft: 1.0, glove: 0.8 },
  { label: "0.8 : 1.5 : 0.8", w2v: 0.8, ft: 1.5, glove: 0.8 },
  { label: "0.8 : 0.8 : 1.5", w2v: 0.8, ft: 0.8, glove: 1.5 },
];

export function MultiViewFusionLab() {
  const [method, setMethod] = useState<MultiViewAggregation>("score_fusion");
  const [mode, setMode] = useState<"instant" | "live">("instant");

  const [wW2v, setWW2v] = useState(1.2);
  const [wFt, setWFt] = useState(1.0);
  const [wGlove, setWGlove] = useState(0.8);
  const [beta, setBeta] = useState(0.05);
  const [threshold, setThreshold] = useState(0.4);
  const [selectedCaseId, setSelectedCaseId] = useState("case_a");

  const [liveQuery, setLiveQuery] = useState("sabar dan shalat");
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveResult, setLiveResult] =
    useState<PlaygroundSimulateResponse | null>(null);

  const selectedCase = useMemo(
    () => CASES.find((c) => c.id === selectedCaseId) || CASES[0],
    [selectedCaseId]
  );

  const calc = useMemo(() => {
    const s1 = selectedCase.scores.word2vec;
    const s2 = selectedCase.scores.fasttext;
    const s3 = selectedCase.scores.glove;
    const rMax = 15;

    if (method === "rank_fusion") {
      const denom = Math.max(rMax * (wW2v + wFt + wGlove), 1e-6);
      const t1 = s1 > 0 ? wW2v * Math.max(0, rMax - selectedCase.ranks.word2vec) : 0;
      const t2 = s2 > 0 ? wFt * Math.max(0, rMax - selectedCase.ranks.fasttext) : 0;
      const t3 = s3 > 0 ? wGlove * Math.max(0, rMax - selectedCase.ranks.glove) : 0;
      const finalScore = Math.min((t1 + t2 + t3) / denom, 1.0);
      return {
        finalScore,
        passed: finalScore >= threshold,
        strongCount: [s1, s2, s3].filter((s) => s >= 0.25).length,
        detail: `[(${wW2v.toFixed(1)}×${Math.max(0, rMax - selectedCase.ranks.word2vec)}) + (${wFt.toFixed(1)}×${Math.max(0, rMax - selectedCase.ranks.fasttext)}) + (${wGlove.toFixed(1)}×${Math.max(0, rMax - selectedCase.ranks.glove)})] / ${denom.toFixed(1)} = ${finalScore.toFixed(4)}`,
      };
    }

    if (method === "concatenation") {
      const normFactor = Math.max(
        Math.sqrt(wW2v * wW2v + wFt * wFt + wGlove * wGlove) * Math.sqrt(3),
        1e-6
      );
      const numer = wW2v * s1 + wFt * s2 + wGlove * s3;
      const finalScore = Math.min(numer / normFactor, 1.0);
      return {
        finalScore,
        passed: finalScore >= threshold,
        strongCount: [s1, s2, s3].filter((s) => s >= 0.25).length,
        detail: `[(${wW2v.toFixed(1)}×${s1.toFixed(2)}) + (${wFt.toFixed(1)}×${s2.toFixed(2)}) + (${wGlove.toFixed(1)}×${s3.toFixed(2)})] / ${normFactor.toFixed(3)} = ${finalScore.toFixed(4)}`,
      };
    }

    const active = [
      { s: s1, w: wW2v },
      { s: s2, w: wFt },
      { s: s3, w: wGlove },
    ].filter((x) => x.s > 0 && x.w > 0);
    const denom = active.reduce((acc, x) => acc + x.w, 0);
    const weightedAvg =
      denom > 1e-6 ? active.reduce((acc, x) => acc + x.s * x.w, 0) / denom : 0;
    const strongCount = active.filter((x) => x.s >= 0.25).length;
    const bonusApplied = strongCount >= 2 ? beta : 0;
    const finalScore = Math.min(weightedAvg + bonusApplied, 1.0);
    return {
      finalScore,
      passed: finalScore >= threshold,
      strongCount,
      detail: `${weightedAvg.toFixed(4)} (rata-rata ${active.length} view aktif) + ${bonusApplied.toFixed(2)} (voting, ${strongCount} view ≥ 0.25) = ${finalScore.toFixed(4)}`,
    };
  }, [selectedCase, method, wW2v, wFt, wGlove, beta, threshold]);

  async function runLiveSimulation(e: React.FormEvent) {
    e.preventDefault();
    const q = liveQuery.trim();
    if (!q) {
      setLiveError("Masukkan kueri terlebih dahulu.");
      return;
    }
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await apiFetch<PlaygroundSimulateResponse>(
        "/playground/simulate",
        {
          method: "POST",
          body: JSON.stringify({
            query: q,
            model: "multiview",
            aggregation_method: method,
            model_weights: {
              word2vec: wW2v,
              fasttext: wFt,
              glove: wGlove,
            },
            voting_bonus: beta,
            limit: 5,
          }),
        }
      );
      setLiveResult(res.data);
    } catch (err) {
      setLiveError(
        err instanceof ApiError
          ? err.message
          : "Gagal menjalankan simulasi Multi-View."
      );
    } finally {
      setLiveLoading(false);
    }
  }

  return (
    <section
      id="multiview-embedding"
      className="scroll-mt-24 space-y-6 border-t border-[var(--border)] pt-12"
    >
      <div className="max-w-3xl space-y-2">
        <p className="font-mono text-xs font-semibold text-[var(--primary)]">
          03
        </p>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text)]">
          Multi-View Embedding dan tiga cara penggabungannya
        </h2>
        <p className="text-sm leading-relaxed text-[var(--text-muted)]">
          Word2Vec (200D, Wikipedia ID) luas pada sinonim umum, FastText (100D)
          menangkap imbuhan, dan GloVe (100D, Al-Quran) merekam kemunculan
          bersama antar kata dasar namun OOV pada bentuk berimbuhan. Multi-View
          menggabungkan ketiga view itu agar kekurangan satu model tertutup oleh
          model lain.
        </p>
      </div>

      {/* Method switcher */}
      <div
        role="tablist"
        aria-label="Metode fusi Multi-View"
        className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-1"
      >
        {(
          [
            { id: "score_fusion", label: "Weighted score + voting" },
            { id: "concatenation", label: "Concatenation (400D)" },
            { id: "rank_fusion", label: "Weighted rank fusion" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={method === tab.id}
            onClick={() => setMethod(tab.id)}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm cursor-pointer",
              method === tab.id
                ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {method === "score_fusion" && (
        <MathFormula
          title="Weighted score fusion + voting"
          note="dipakai sebagai default pencarian"
          variables={[
            { symbol: "ℳ", meaning: "view aktif dengan s_m > 0" },
            { symbol: "w_m, s_m", meaning: "bobot dan skor cosine model ke-m" },
            { symbol: "β", meaning: "bonus konsensus (default 0.05)" },
            {
              symbol: "𝕀[·]",
              meaning: "bernilai 1 jika ≥ 2 view mencapai ≥ 0.25",
            },
          ]}
        >
          <span>
            S<sub>MV</sub>(q, d) = min(1,
          </span>
          <Frac
            num={
              <>
                ∑<sub>m∈ℳ</sub> w<sub>m</sub> · s<sub>m</sub>(q, d)
              </>
            }
            den={
              <>
                ∑<sub>m∈ℳ</sub> w<sub>m</sub>
              </>
            }
          />
          <span>
            + β · 𝕀[∑<sub>m</sub> 𝕀(s<sub>m</sub> ≥ 0.25) ≥ 2])
          </span>
        </MathFormula>
      )}

      {method === "concatenation" && (
        <MathFormula
          title="Concatenation vektor (L2-normalized)"
          note="dipakai di Model Inspector"
          variables={[
            { symbol: "∥", meaning: "penggabungan vektor antar view" },
            { symbol: "d₁+d₂+d₃", meaning: "200 + 100 + 100 = 400 dimensi" },
            { symbol: "v̂_m", meaning: "vektor satuan model ke-m (nol jika OOV)" },
          ]}
        >
          <span>
            <strong>v</strong>
            <sub>MV</sub>(w) =
          </span>
          <Frac
            num={
              <>
                [<strong>v̂</strong>
                <sub>w2v</sub> ∥ <strong>v̂</strong>
                <sub>ft</sub> ∥ <strong>v̂</strong>
                <sub>glove</sub>]
              </>
            }
            den={
              <>
                ‖[<strong>v̂</strong>
                <sub>w2v</sub> ∥ <strong>v̂</strong>
                <sub>ft</sub> ∥ <strong>v̂</strong>
                <sub>glove</sub>]‖<sub>2</sub>
              </>
            }
          />
          <span>
            ∈ ℝ<sup>d₁+d₂+d₃</sup>
          </span>
        </MathFormula>
      )}

      {method === "rank_fusion" && (
        <MathFormula
          title="Weighted rank fusion"
          note="tidak terpengaruh beda skala cosine"
          variables={[
            { symbol: "R_max", meaning: "batas peringkat kandidat per model" },
            { symbol: "r_m(d)", meaning: "peringkat ayat d (0 = tertinggi)" },
            { symbol: "w_m", meaning: "bobot kontribusi view" },
          ]}
        >
          <span>
            S<sub>rank</sub>(q, d) =
          </span>
          <Frac
            num={
              <>
                ∑<sub>m∈ℳ</sub> w<sub>m</sub> · (R<sub>max</sub> − r<sub>m</sub>
                (d))
              </>
            }
            den={
              <>
                R<sub>max</sub> · ∑<sub>m∈ℳ</sub> w<sub>m</sub>
              </>
            }
          />
        </MathFormula>
      )}

      <div className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-[var(--text-muted)]">
              Rasio bobot
            </span>
            {WEIGHT_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setWW2v(p.w2v);
                  setWFt(p.ft);
                  setWGlove(p.glove);
                }}
                className="rounded-md border border-[var(--border)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode("instant")}
              className={cn(
                "rounded-md px-3 py-1 font-medium cursor-pointer",
                mode === "instant"
                  ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                  : "text-[var(--text-muted)]"
              )}
            >
              Simulasi 3 kasus
            </button>
            <button
              type="button"
              onClick={() => setMode("live")}
              className={cn(
                "rounded-md px-3 py-1 font-medium cursor-pointer",
                mode === "live"
                  ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                  : "text-[var(--text-muted)]"
              )}
            >
              Uji ke 6.236 ayat
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <SliderField
            id="mv-w-w2v"
            label="w_w2v"
            value={wW2v}
            min={0}
            max={3}
            step={0.1}
            display={wW2v.toFixed(1)}
            accentClass="accent-emerald-600"
            onChange={setWW2v}
          />
          <SliderField
            id="mv-w-ft"
            label="w_ft"
            value={wFt}
            min={0}
            max={3}
            step={0.1}
            display={wFt.toFixed(1)}
            accentClass="accent-teal-600"
            onChange={setWFt}
          />
          <SliderField
            id="mv-w-glove"
            label="w_glove"
            value={wGlove}
            min={0}
            max={3}
            step={0.1}
            display={wGlove.toFixed(1)}
            accentClass="accent-amber-600"
            onChange={setWGlove}
          />
          <SliderField
            id="mv-beta"
            label="Bonus β"
            value={beta}
            min={0}
            max={0.2}
            step={0.01}
            display={beta.toFixed(2)}
            accentClass="accent-emerald-600"
            onChange={setBeta}
          />
          <SliderField
            id="mv-threshold"
            label="Threshold τ"
            value={threshold}
            min={0.1}
            max={0.85}
            step={0.05}
            display={threshold.toFixed(2)}
            accentClass="accent-emerald-600"
            onChange={setThreshold}
          />
        </div>

        {mode === "instant" ? (
          <div className="grid gap-6 border-t border-[var(--border)] pt-5 lg:grid-cols-12">
            <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] lg:col-span-5">
              {CASES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCaseId(c.id)}
                  className={cn(
                    "w-full px-3.5 py-3 text-left transition-colors cursor-pointer",
                    selectedCaseId === c.id
                      ? "bg-[var(--primary-soft)]/50"
                      : "hover:bg-[var(--surface-muted)]/60"
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text)]">
                      {c.ref} ({c.label})
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      {c.scores.word2vec.toFixed(2)} /{" "}
                      {c.scores.fasttext.toFixed(2)} /{" "}
                      {c.scores.glove.toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
                    {c.desc}
                  </p>
                </button>
              ))}
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--text)]">
                  Skor {selectedCase.ref} ({calc.strongCount}/3 view ≥ 0.25)
                </p>
                <span
                  className={cn(
                    "font-mono text-xs font-semibold",
                    calc.passed
                      ? "text-[var(--primary)]"
                      : "text-[var(--text-muted)]"
                  )}
                >
                  {calc.passed
                    ? `Lolos (≥ ${threshold.toFixed(2)})`
                    : `Di bawah ${threshold.toFixed(2)}`}
                </span>
              </div>

              <div className="space-y-2.5">
                <ScoreBar
                  label="Word2Vec"
                  value={selectedCase.scores.word2vec}
                  colorClass="bg-emerald-500"
                />
                <ScoreBar
                  label="FastText"
                  value={selectedCase.scores.fasttext}
                  colorClass="bg-teal-500"
                />
                <ScoreBar
                  label="GloVe"
                  value={selectedCase.scores.glove}
                  colorClass="bg-amber-500"
                />
                <div className="border-t border-[var(--border)] pt-2.5">
                  <ScoreBar
                    label="Multi-View"
                    value={calc.finalScore}
                    colorClass="bg-[var(--primary)]"
                    bold
                    threshold={threshold}
                  />
                </div>
              </div>

              <p className="font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
                {calc.detail}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4 border-t border-[var(--border)] pt-5">
            <form
              onSubmit={runLiveSimulation}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <Input
                value={liveQuery}
                onChange={(e) => setLiveQuery(e.target.value)}
                placeholder="mis. sabar dan shalat"
                maxLength={150}
                className="flex-1"
              />
              <Button
                type="submit"
                disabled={liveLoading}
                className="shrink-0"
              >
                <Play className="h-4 w-4" />
                {liveLoading ? "Menghitung..." : "Jalankan"}
              </Button>
            </form>

            {liveError && <Alert variant="error">{liveError}</Alert>}

            {liveResult && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span>
                    Top {liveResult.results.length} ayat untuk{" "}
                    <span className="font-medium text-[var(--text)]">
                      {liveResult.query}
                    </span>
                    , {liveResult.duration_ms.toFixed(1)} ms
                  </span>
                  <Link
                    href="/playground/learn"
                    className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
                  >
                    Buka Simulasi Embedding <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                  {liveResult.results.map((item, idx) => (
                    <div key={item.id} className="p-3 text-xs">
                      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-semibold text-[var(--text)]">
                          <span className="mr-2 font-mono text-[11px] font-normal text-[var(--text-muted)]">
                            #{idx + 1}
                          </span>
                          QS {item.surah_name_latin} ({item.ref})
                          <span className="ml-2 font-mono text-[10px] font-normal text-[var(--text-muted)]">
                            {item.model_count} view
                          </span>
                        </span>
                        <span className="font-mono font-semibold text-[var(--primary)]">
                          {item.similarity.toFixed(4)}
                        </span>
                      </div>
                      <p className="line-clamp-2 leading-relaxed text-[var(--text-muted)]">
                        {item.translation_id}
                      </p>
                      {item.individual_scores && (
                        <p className="mt-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                          W2V {(item.individual_scores.word2vec ?? 0).toFixed(4)}{" "}
                          · FT {(item.individual_scores.fasttext ?? 0).toFixed(4)}{" "}
                          · GV {(item.individual_scores.glove ?? 0).toFixed(4)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function SliderField({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  accentClass,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  accentClass: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <label htmlFor={id} className="font-mono font-medium text-[var(--text)]">
          {label}
        </label>
        <span className="font-mono font-semibold text-[var(--primary)]">
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn("w-full", accentClass)}
      />
    </div>
  );
}

function ScoreBar({
  label,
  value,
  colorClass,
  bold,
  threshold,
}: {
  label: string;
  value: number;
  colorClass: string;
  bold?: boolean;
  threshold?: number;
}) {
  const pct = Math.max(0, Math.min(100, value * 100));
  const thrPct =
    threshold !== undefined ? Math.max(0, Math.min(100, threshold * 100)) : null;
  return (
    <div className="grid grid-cols-[84px_1fr_54px] items-center gap-2.5 text-xs">
      <span
        className={cn(
          bold
            ? "font-semibold text-[var(--text)]"
            : "text-[var(--text-muted)]"
        )}
      >
        {label}
      </span>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-200",
            colorClass
          )}
          style={{ width: `${pct}%` }}
        />
        {thrPct !== null && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[var(--text)]"
            style={{ left: `${thrPct}%` }}
            title={`Threshold ${threshold?.toFixed(2)}`}
          />
        )}
      </div>
      <span
        className={cn(
          "text-right font-mono",
          bold ? "font-semibold text-[var(--primary)]" : "text-[var(--text)]"
        )}
      >
        {value.toFixed(4)}
      </span>
    </div>
  );
}
