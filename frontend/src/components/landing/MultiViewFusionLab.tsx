"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Layers, Play, Sparkles } from "lucide-react";
import { Frac, MathFormula } from "@/components/landing/MathFormula";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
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
    label: "Konsensus 3 View",
    desc: "Ketiga model memberi skor tinggi (≥ 0.25) → memicu bonus voting +β.",
    scores: { word2vec: 0.72, fasttext: 0.68, glove: 0.61 },
    ranks: { word2vec: 1, fasttext: 2, glove: 1 },
  },
  {
    id: "case_b",
    ref: "QS 2:155",
    label: "Pemulihan OOV GloVe",
    desc: "GloVe OOV (0.00), tetapi Word2Vec & FastText tetap menopang skor Multi-View.",
    scores: { word2vec: 0.64, fasttext: 0.59, glove: 0.0 },
    ranks: { word2vec: 3, fasttext: 4, glove: 15 },
  },
  {
    id: "case_c",
    ref: "QS 3:200",
    label: "Puncak Tunggal",
    desc: "Hanya 1 view melewati 0.25 → tidak mendapat bonus voting consensus.",
    scores: { word2vec: 0.58, fasttext: 0.22, glove: 0.19 },
    ranks: { word2vec: 5, fasttext: 12, glove: 14 },
  },
];

const WEIGHT_PRESETS = [
  { label: "Seimbang (1:1:1)", w2v: 1.0, ft: 1.0, glove: 1.0 },
  { label: "Fokus W2V (1.5:1:0.8)", w2v: 1.5, ft: 1.0, glove: 0.8 },
  { label: "Fokus FT (0.8:1.5:0.8)", w2v: 0.8, ft: 1.5, glove: 0.8 },
  { label: "Fokus GloVe (0.8:0.8:1.5)", w2v: 0.8, ft: 0.8, glove: 1.5 },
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

  // Live API mode
  const [liveQuery, setLiveQuery] = useState("sabar dan shalat");
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveResult, setLiveResult] = useState<PlaygroundSimulateResponse | null>(null);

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
        bonusApplied: 0,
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
        bonusApplied: 0,
        detail: `[(${wW2v.toFixed(1)}×${s1.toFixed(2)}) + (${wFt.toFixed(1)}×${s2.toFixed(2)}) + (${wGlove.toFixed(1)}×${s3.toFixed(2)})] / ${normFactor.toFixed(3)} = ${finalScore.toFixed(4)}`,
      };
    }

    // score_fusion (default)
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
      bonusApplied,
      detail: `${weightedAvg.toFixed(4)} (rata-rata ${active.length} view aktif) + ${bonusApplied.toFixed(2)} (bonus voting, ${strongCount} view ≥ 0.25) = ${finalScore.toFixed(4)}`,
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
          : "Gagal menjalankan simulasi live Multi-View."
      );
    } finally {
      setLiveLoading(false);
    }
  }

  return (
    <section id="multiview-embedding" className="scroll-mt-24 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--primary)]">
          <Layers className="h-3.5 w-3.5" />
          Bagian 3 · Fusi Tiga Ruang Vektor
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
          Multi-View Embedding &amp; Formulasi Fusi
        </h2>
        <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-muted)]">
          <strong>Multi-View Embedding</strong> memperlakukan Word2Vec, FastText, dan
          GloVe sebagai tiga sudut pandang (<em>view</em>) semantik yang saling
          melengkapi. Sistem menyediakan tiga strategi penggabungan matematis untuk
          pencarian maupun analisis representasi.
        </p>
      </div>

      {/* Method selector tabs */}
      <div
        role="tablist"
        aria-label="Metode Fusi Multi-View"
        className="inline-flex flex-wrap gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xs"
      >
        {(
          [
            { id: "score_fusion", label: "Weighted Score + Voting" },
            { id: "concatenation", label: "Multi-View Concatenation" },
            { id: "rank_fusion", label: "Weighted Rank Fusion" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={method === tab.id}
            onClick={() => setMethod(tab.id)}
            className={cn(
              "rounded-xl px-4 py-2 text-xs font-semibold transition-all sm:text-sm cursor-pointer",
              method === tab.id
                ? "bg-[var(--primary)] text-white shadow-xs"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Active Formula Display */}
      {method === "score_fusion" && (
        <MathFormula
          title="Weighted Score Fusion + Voting Consensus"
          badge="Default Pencarian"
          variables={[
            { symbol: "ℳ", meaning: "himpunan view aktif (s_m > 0)" },
            { symbol: "w_m, s_m", meaning: "bobot dan skor cosine dari model ke-m" },
            { symbol: "β", meaning: "bonus konsensus (default 0.05)" },
            { symbol: "𝕀[·]", meaning: "fungsi indikator bernilai 1 jika ≥ 2 view mencapai ≥ 0.25" },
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
          title="Multi-View Vector Concatenation (L2-Normalized)"
          badge="Digunakan di Model Inspector"
          variables={[
            { symbol: "‖ (operator)", meaning: "penggabungan (concatenation) vektor antar view" },
            { symbol: "d₁+d₂+d₃", meaning: "dimensi gabungan (200 + 100 + 100 = 400D)" },
            { symbol: "v̂_m", meaning: "vektor satuan dari model ke-m (nol jika OOV)" },
          ]}
        >
          <span>
            <strong>v</strong><sub>MV</sub>(w) =
          </span>
          <Frac
            num={
              <>
                [<strong>v̂</strong><sub>w2v</sub> ∥ <strong>v̂</strong>
                <sub>ft</sub> ∥ <strong>v̂</strong><sub>glove</sub>]
              </>
            }
            den={
              <>
                ‖[<strong>v̂</strong><sub>w2v</sub> ∥ <strong>v̂</strong>
                <sub>ft</sub> ∥ <strong>v̂</strong><sub>glove</sub>]‖<sub>2</sub>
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
          title="Weighted Rank Fusion"
          badge="Tahan Beda Skala Cosine"
          variables={[
            { symbol: "R_max", meaning: "batas peringkat kandidat teratas per model" },
            { symbol: "r_m(d)", meaning: "peringkat ayat d pada model ke-m (0 = terbaik)" },
            { symbol: "w_m", meaning: "bobot kontribusi masing-masing view" },
          ]}
        >
          <span>
            S<sub>rank</sub>(q, d) =
          </span>
          <Frac
            num={
              <>
                ∑<sub>m∈ℳ</sub> w<sub>m</sub> · (R<sub>max</sub> − r<sub>m</sub>(d))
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

      {/* Interactive Fusion Sandbox */}
      <Card>
        <CardHeader className="border-b border-[var(--border)] pb-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-bold text-[var(--text)]">
                Sandbox Interaktif Multi-View Fusion
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Geser bobot tiap model, bonus voting <strong>β</strong>, dan threshold{" "}
                <strong>τ</strong> untuk melihat dampaknya terhadap skor akhir.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-1 text-xs">
              <button
                type="button"
                onClick={() => setMode("instant")}
                className={cn(
                  "rounded-lg px-3 py-1.5 font-semibold cursor-pointer",
                  mode === "instant"
                    ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                    : "text-[var(--text-muted)]"
                )}
              >
                Simulasi Rumus Instan
              </button>
              <button
                type="button"
                onClick={() => setMode("live")}
                className={cn(
                  "rounded-lg px-3 py-1.5 font-semibold cursor-pointer",
                  mode === "live"
                    ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                    : "text-[var(--text-muted)]"
                )}
              >
                Uji Live (Korpus)
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6 pt-5">
          {/* Shared weight controls */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Preset bobot:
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
                  className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <SliderBox
                id="mv-w-w2v"
                label="Bobot w_w2v"
                value={wW2v}
                min={0}
                max={3}
                step={0.1}
                display={wW2v.toFixed(1)}
                accentClass="accent-emerald-600"
                onChange={setWW2v}
              />
              <SliderBox
                id="mv-w-ft"
                label="Bobot w_ft"
                value={wFt}
                min={0}
                max={3}
                step={0.1}
                display={wFt.toFixed(1)}
                accentClass="accent-teal-600"
                onChange={setWFt}
              />
              <SliderBox
                id="mv-w-glove"
                label="Bobot w_glove"
                value={wGlove}
                min={0}
                max={3}
                step={0.1}
                display={wGlove.toFixed(1)}
                accentClass="accent-amber-600"
                onChange={setWGlove}
              />
              <SliderBox
                id="mv-beta"
                label="Bonus Voting β"
                value={beta}
                min={0}
                max={0.2}
                step={0.01}
                display={beta.toFixed(2)}
                accentClass="accent-emerald-600"
                onChange={setBeta}
              />
              <SliderBox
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
          </div>

          {mode === "instant" ? (
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Case picker */}
              <div className="space-y-2.5 lg:col-span-5">
                <p className="text-xs font-semibold text-[var(--text)]">
                  Pilih Studi Kasus Ayat (Kueri: &ldquo;kesabaran menghadapi ujian&rdquo;)
                </p>
                {CASES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCaseId(c.id)}
                    className={cn(
                      "w-full rounded-xl border p-3 text-left transition-all cursor-pointer",
                      selectedCaseId === c.id
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]/45 shadow-xs"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]/50"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--text)]">
                        {c.ref} · {c.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {c.scores.word2vec.toFixed(2)} / {c.scores.fasttext.toFixed(2)} /{" "}
                        {c.scores.glove.toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
                      {c.desc}
                    </p>
                  </button>
                ))}
              </div>

              {/* Live score bars + arithmetic breakdown */}
              <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-4 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[var(--text)]">
                      Hasil Perhitungan: {selectedCase.ref}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {calc.strongCount} dari 3 view memiliki skor ≥ 0.25
                    </p>
                  </div>
                  <Badge variant={calc.passed ? "emerald" : "slate"}>
                    {calc.passed
                      ? `Lolos (≥ ${threshold.toFixed(2)})`
                      : `Tersaring (< ${threshold.toFixed(2)})`}
                  </Badge>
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

                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-[11px] leading-relaxed text-[var(--text)]">
                  {calc.detail}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={runLiveSimulation}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <Input
                  value={liveQuery}
                  onChange={(e) => setLiveQuery(e.target.value)}
                  placeholder="Masukkan kueri, mis. sabar dan shalat"
                  maxLength={150}
                  className="flex-1"
                />
                <Button type="submit" disabled={liveLoading} className="shrink-0">
                  <Play className="h-4 w-4" />
                  {liveLoading ? "Menghitung..." : "Uji Live (Korpus 6.236 Ayat)"}
                </Button>
              </form>

              {liveError && <Alert variant="error">{liveError}</Alert>}

              {liveResult && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <span>
                      Top {liveResult.results.length} ayat untuk{" "}
                      <strong className="text-[var(--text)]">
                        &ldquo;{liveResult.query}&rdquo;
                      </strong>{" "}
                      ({liveResult.duration_ms.toFixed(1)} ms)
                    </span>
                    <div className="flex items-center gap-3">
                      <Link
                        href="/playground"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                      >
                        Buka Simulator Penuh <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {liveResult.results.map((item, idx) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3 text-xs"
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              #{idx + 1}
                            </span>
                            <span className="font-bold text-[var(--text)]">
                              QS. {item.surah_name_latin} ({item.ref})
                            </span>
                            <Badge
                              variant={
                                item.similarity >= threshold ? "emerald" : "slate"
                              }
                            >
                              {item.model_count} view
                            </Badge>
                          </div>
                          <span className="font-mono font-bold text-[var(--primary)]">
                            {item.similarity.toFixed(4)}
                          </span>
                        </div>
                        <p className="line-clamp-2 leading-relaxed text-[var(--text-muted)]">
                          {item.translation_id}
                        </p>
                        {item.individual_scores && (
                          <div className="mt-2 flex flex-wrap gap-3 font-mono text-[10px] text-[var(--text-muted)]">
                            <span>
                              W2V: {(item.individual_scores.word2vec ?? 0).toFixed(4)}
                            </span>
                            <span>
                              FT: {(item.individual_scores.fasttext ?? 0).toFixed(4)}
                            </span>
                            <span>
                              GV: {(item.individual_scores.glove ?? 0).toFixed(4)}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!liveResult && !liveLoading && (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/30 p-4 text-xs text-[var(--text-muted)]">
                  <Sparkles className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                  <span>
                    Klik tombol <strong>Uji Live</strong> untuk menjalankan rumus{" "}
                    <code>{method}</code> dengan bobot di atas langsung ke 6.236 ayat
                    Al-Quran.
                  </span>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function SliderBox({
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
    <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-2.5">
      <div className="flex items-center justify-between text-[11px]">
        <label htmlFor={id} className="font-semibold text-[var(--text)]">
          {label}
        </label>
        <span className="font-mono font-bold text-[var(--primary)]">{display}</span>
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
  const thrPct = threshold !== undefined ? Math.max(0, Math.min(100, threshold * 100)) : null;
  return (
    <div className="grid grid-cols-[88px_1fr_54px] items-center gap-2.5 text-xs">
      <span
        className={cn(
          bold ? "font-bold text-[var(--text)]" : "font-medium text-[var(--text-muted)]"
        )}
      >
        {label}
      </span>
      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface)] ring-1 ring-[var(--border)]">
        <div
          className={cn("h-full rounded-full transition-all duration-200", colorClass)}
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
          bold ? "font-bold text-[var(--primary)]" : "text-[var(--text)]"
        )}
      >
        {value.toFixed(4)}
      </span>
    </div>
  );
}

