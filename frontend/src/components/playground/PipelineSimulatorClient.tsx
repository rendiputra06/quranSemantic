"use client";

import { useCallback, useMemo, useState } from "react";
import {
  BookOpen,
  Clock,
  Expand,
  FlaskConical,
  Layers,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { PipelineFlowchartSvg } from "@/components/playground/PipelineFlowchartSvg";
import { ScatterPlot2D } from "@/components/playground/ScatterPlot2D";
import { VectorGridModal } from "@/components/playground/VectorGridModal";
import { VerseDetailDrawer } from "@/components/search/VerseDetailDrawer";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import type {
  BaseModelType,
  MultiViewAggregation,
  NeighborsResponse,
  PlaygroundSimulateResponse,
  VectorSummary,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

const PRESETS = [
  {
    label: "Kesabaran",
    query: "kesabaran menghadapi cobaan",
    groundTruth: "2:153, 2:155, 3:200, 16:42, 94:5",
  },
  {
    label: "Ibadah & Shalat",
    query: "ibadah shalat",
    groundTruth: "2:43, 2:110, 2:238, 20:14, 29:45",
  },
  {
    label: "Anak Yatim",
    query: "menyayangi anak yatim",
    groundTruth: "2:220, 4:2, 4:10, 93:9, 107:2",
  },
  {
    label: "Orang Tua",
    query: "berbuat baik kepada orang tua",
    groundTruth: "2:83, 4:36, 17:23, 31:14, 46:15",
  },
];

function parseRefs(raw: string): Set<string> {
  return new Set(
    raw
      .split(/[,;\s]+/)
      .map((s) => s.trim().replace(/^qs\.?\s*/i, ""))
      .filter((s) => /^\d+:\d+$/.test(s))
  );
}

export function PipelineSimulatorClient() {
  const [mode, setMode] = useState<"single" | "multiview">("single");
  const [singleModel, setSingleModel] = useState<BaseModelType>("word2vec");
  const [aggregation, setAggregation] =
    useState<MultiViewAggregation>("score_fusion");
  const [query, setQuery] = useState("kesabaran menghadapi cobaan");
  const [tokenWeights, setTokenWeights] = useState<Record<string, number>>({});
  const [modelWeights, setModelWeights] = useState({
    word2vec: 1.0,
    fasttext: 1.0,
    glove: 1.0,
  });
  const [votingBonus, setVotingBonus] = useState(0.05);
  const [limit, setLimit] = useState(30);

  const [activeStep, setActiveStep] = useState(1);
  const [threshold, setThreshold] = useState(0.35);
  const [groundTruthText, setGroundTruthText] = useState(
    "2:153, 2:155, 3:200, 16:42, 94:5"
  );

  const [simData, setSimData] = useState<PlaygroundSimulateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [neighbors, setNeighbors] = useState<NeighborsResponse | null>(null);
  const [neighborsLoading, setNeighborsLoading] = useState(false);

  const [vectorModal, setVectorModal] = useState<{
    title: string;
    vector: VectorSummary;
  } | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<{
    surah: number;
    verse: number;
  } | null>(null);

  const activeModelId = mode === "multiview" ? "multiview" : singleModel;

  const runSimulation = useCallback(
    async (overrides?: {
      q?: string;
      m?: "single" | "multiview";
      sm?: BaseModelType;
      tw?: Record<string, number>;
      mw?: { word2vec: number; fasttext: number; glove: number };
      agg?: MultiViewAggregation;
    }) => {
      const q = (overrides?.q ?? query).trim();
      if (!q) {
        setError("Masukkan kueri terlebih dahulu.");
        return;
      }
      const nextMode = overrides?.m ?? mode;
      const nextSingle = overrides?.sm ?? singleModel;
      const nextModelId = nextMode === "multiview" ? "multiview" : nextSingle;

      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<PlaygroundSimulateResponse>(
          "/playground/simulate",
          {
            method: "POST",
            body: JSON.stringify({
              query: q,
              model: nextModelId,
              aggregation_method: overrides?.agg ?? aggregation,
              token_weights: overrides?.tw ?? tokenWeights,
              model_weights: overrides?.mw ?? modelWeights,
              voting_bonus: votingBonus,
              limit,
            }),
          }
        );
        setSimData(res.data);
        if (activeStep === 1 && !overrides) {
          setActiveStep(2);
        }
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Gagal menjalankan simulasi."
        );
      } finally {
        setLoading(false);
      }
    },
    [
      activeStep,
      aggregation,
      limit,
      mode,
      modelWeights,
      query,
      singleModel,
      tokenWeights,
      votingBonus,
    ]
  );

  async function inspectNeighbors(word: string) {
    setNeighborsLoading(true);
    try {
      const res = await apiFetch<NeighborsResponse>(
        `/playground/neighbors?word=${encodeURIComponent(word)}&model=${activeModelId}`
      );
      setNeighbors(res.data);
    } catch {
      setNeighbors(null);
    } finally {
      setNeighborsLoading(false);
    }
  }

  function handleReset() {
    setQuery("");
    setTokenWeights({});
    setSimData(null);
    setNeighbors(null);
    setError(null);
    setActiveStep(1);
    setThreshold(0.35);
    setGroundTruthText("");
  }

  // Real-time client-side evaluation metrics from threshold & groundTruthText
  const evalMetrics = useMemo(() => {
    const gt = parseRefs(groundTruthText);
    const results = simData?.results || [];
    const passed = results.filter((r) => r.similarity >= threshold);
    const foundRefs = new Set(passed.map((r) => r.ref));

    const tpList = [...foundRefs].filter((ref) => gt.has(ref));
    const fpList = [...foundRefs].filter((ref) => !gt.has(ref));
    const fnList = [...gt].filter((ref) => !foundRefs.has(ref));

    const tp = tpList.length;
    const fp = fpList.length;
    const fn = fnList.length;
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    return { passed, tp, fp, fn, tpList, fpList, fnList, precision, recall, f1, gtCount: gt.size };
  }, [groundTruthText, simData, threshold]);

  return (
    <div className="space-y-6">
      {/* Configuration Header */}
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <FlaskConical className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-bold text-[var(--text)]">
                Pipeline Simulator
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Simulasikan alur pencarian semantik Single Model maupun Multi-View
                3 Model secara interaktif.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1">
            <button
              type="button"
              onClick={() => setMode("single")}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                mode === "single"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              Single Model
            </button>
            <button
              type="button"
              onClick={() => setMode("multiview")}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                mode === "multiview"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              Multi-View 3 Model
            </button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSimulation();
            }}
            className="grid gap-3 md:grid-cols-12 md:items-end"
          >
            <div className="md:col-span-5">
              <label
                htmlFor="pg-query"
                className="mb-1 block text-xs font-medium text-[var(--text)]"
              >
                Kueri Simulasi (Bebas)
              </label>
              <Input
                id="pg-query"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ketik kueri bebas atau pilih preset..."
              />
            </div>

            {mode === "single" ? (
              <div className="md:col-span-3">
                <label
                  htmlFor="pg-model"
                  className="mb-1 block text-xs font-medium text-[var(--text)]"
                >
                  Model Embedding
                </label>
                <Select
                  id="pg-model"
                  value={singleModel}
                  onChange={(e) =>
                    setSingleModel(e.target.value as BaseModelType)
                  }
                >
                  <option value="word2vec">Word2Vec</option>
                  <option value="fasttext">FastText (Subword)</option>
                  <option value="glove">GloVe</option>
                </Select>
              </div>
            ) : (
              <div className="md:col-span-3">
                <label
                  htmlFor="pg-agg"
                  className="mb-1 block text-xs font-medium text-[var(--text)]"
                >
                  Strategi Agregasi
                </label>
                <Select
                  id="pg-agg"
                  value={aggregation}
                  onChange={(e) =>
                    setAggregation(e.target.value as MultiViewAggregation)
                  }
                >
                  <option value="score_fusion">Score Fusion (+ Voting)</option>
                  <option value="rank_fusion">Rank Fusion (Borda)</option>
                  <option value="concatenation">Vector Concatenation</option>
                </Select>
              </div>
            )}

            <div className="md:col-span-1">
              <label
                htmlFor="pg-limit"
                className="mb-1 block text-xs font-medium text-[var(--text)]"
              >
                Limit
              </label>
              <Select
                id="pg-limit"
                value={String(limit)}
                onChange={(e) => setLimit(Number(e.target.value))}
              >
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="30">30</option>
                <option value="50">50</option>
              </Select>
            </div>

            <div className="flex gap-2 md:col-span-3">
              <Button
                type="submit"
                disabled={loading}
                className="flex-1"
              >
                <Play className="h-4 w-4" />
                {loading ? "Memproses..." : "Simulasikan"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleReset}
                title="Reset"
              >
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
          </form>

          {mode === "multiview" && (
            <div className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 p-3.5 sm:grid-cols-4">
              {(["word2vec", "fasttext", "glove"] as const).map((mid) => (
                <div key={mid}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="capitalize text-[var(--text-muted)]">
                      Bobot {mid}
                    </span>
                    <span className="font-semibold text-[var(--text)]">
                      {modelWeights[mid].toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={0.1}
                    value={modelWeights[mid]}
                    onChange={(e) =>
                      setModelWeights((prev) => ({
                        ...prev,
                        [mid]: Number(e.target.value),
                      }))
                    }
                    className="h-2 w-full cursor-pointer accent-emerald-600"
                  />
                </div>
              ))}
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-[var(--text-muted)]">Voting Bonus</span>
                  <span className="font-semibold text-[var(--text)]">
                    +{votingBonus.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.2}
                  step={0.01}
                  value={votingBonus}
                  onChange={(e) => setVotingBonus(Number(e.target.value))}
                  className="h-2 w-full cursor-pointer accent-emerald-600"
                />
              </div>
            </div>
          )}

          {/* Presets */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Preset riset:</span>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setQuery(p.query);
                  setGroundTruthText(p.groundTruth);
                  setTokenWeights({});
                  runSimulation({ q: p.query, tw: {} });
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Main Split Workspace */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Step Detail Panel (8 cols) */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex-wrap">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Inspeksi Tahap #{activeStep}
            </h2>
            {simData && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5" />
                {simData.duration_ms.toFixed(2)} ms
                <Badge variant="emerald">
                  {simData.query_vector.dimensions}d
                </Badge>
              </div>
            )}
          </CardHeader>

          <CardContent className="min-h-[380px]">
            {loading ? (
              <div className="space-y-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-44 w-full" />
              </div>
            ) : !simData ? (
              <div className="flex h-72 flex-col items-center justify-center text-center text-[var(--text-muted)]">
                <FlaskConical className="h-10 w-10 opacity-40" />
                <p className="mt-3 text-sm font-medium text-[var(--text)]">
                  Belum ada data simulasi
                </p>
                <p className="mt-1 max-w-sm text-xs">
                  Klik <strong>Simulasikan</strong> atau pilih salah satu preset
                  riset di atas untuk menelusuri tiap tahap IR secara interaktif.
                </p>
              </div>
            ) : activeStep === 1 ? (
              <div className="space-y-4 text-sm">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    Teks Mentah → Lowercase
                  </p>
                  <p className="mt-1 font-medium text-[var(--text)]">
                    {simData.preprocessing.raw}
                  </p>
                  <p className="mt-1 font-mono text-xs text-[var(--primary)]">
                    {simData.preprocessing.lowercased}
                  </p>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                    Token Awal ({simData.preprocessing.tokens_all.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {simData.preprocessing.tokens_all.map((t, i) => (
                      <Badge key={`${t}-${i}`} variant="slate">
                        {t}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                    Stopwords Dibuang ({simData.preprocessing.stopwords_removed.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {simData.preprocessing.stopwords_removed.length === 0 ? (
                      <span className="text-xs text-[var(--text-muted)]">-</span>
                    ) : (
                      simData.preprocessing.stopwords_removed.map((t, i) => (
                        <Badge key={`${t}-${i}`} variant="amber">
                          {t}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                    Token Bersih Masuk Embedding ({simData.preprocessing.filtered_tokens.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {simData.preprocessing.filtered_tokens.map((t) => (
                      <Badge
                        key={t}
                        variant={
                          simData.oov_tokens.includes(t) ? "red" : "emerald"
                        }
                      >
                        {t}
                        {simData.oov_tokens.includes(t) ? " (OOV)" : ""}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            ) : activeStep === 2 ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    Geser bobot token lalu tekan Terapkan untuk melihat perubahan
                    vektor kueri:
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => runSimulation()}
                  >
                    Terapkan Bobot
                  </Button>
                </div>

                <div className="space-y-3">
                  {simData.preprocessing.filtered_tokens.map((tok) => {
                    const w = tokenWeights[tok] ?? 1.0;
                    const isOov = simData.oov_tokens.includes(tok);
                    return (
                      <div
                        key={tok}
                        className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3"
                      >
                        <button
                          type="button"
                          onClick={() => inspectNeighbors(tok)}
                          className="min-w-[110px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-left text-xs font-semibold text-[var(--primary)] hover:border-[var(--primary)] cursor-pointer"
                          title="Klik untuk melihat 10 kata terdekat"
                        >
                          {tok} {isOov ? "(OOV)" : "→ tetangga"}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.1}
                          value={w}
                          onChange={(e) =>
                            setTokenWeights((prev) => ({
                              ...prev,
                              [tok]: Number(e.target.value),
                            }))
                          }
                          className="h-2 flex-1 cursor-pointer accent-emerald-600"
                        />
                        <span className="w-10 text-right font-mono text-xs font-semibold">
                          {w.toFixed(1)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Query Vector Preview */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--text)]">
                      Vektor Kueri Gabungan ({simData.query_vector.dimensions}d ·
                      L2 {simData.query_vector.magnitude.toFixed(4)})
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setVectorModal({
                          title: `Vektor Kueri: "${simData.query}"`,
                          vector: simData.query_vector,
                        })
                      }
                    >
                      <Expand className="h-3.5 w-3.5" />
                      Lihat {simData.query_vector.dimensions}D
                    </Button>
                  </div>
                  <p className="mt-2 break-all rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-400">
                    [ {simData.query_vector.values_preview.map((v) => v.toFixed(4)).join(", ")}, ... ]
                  </p>
                </div>

                {/* Nearest Neighbors */}
                {(neighborsLoading || neighbors) && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="mb-2 text-xs font-semibold text-[var(--text)]">
                      {neighborsLoading
                        ? "Mencari kata terdekat..."
                        : `10 Kata Terdekat untuk "${neighbors?.word}" (${neighbors?.model})`}
                    </p>
                    {!neighborsLoading && neighbors && (
                      <div className="flex flex-wrap gap-1.5">
                        {neighbors.neighbors.length === 0 ? (
                          <span className="text-xs text-[var(--text-muted)]">
                            Tidak ditemukan tetangga kata.
                          </span>
                        ) : (
                          neighbors.neighbors.map((n) => (
                            <Badge key={n.word} variant="teal">
                              {n.word} ({(n.similarity * 100).toFixed(0)}%)
                            </Badge>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : activeStep === 3 ? (
              <div className="space-y-3">
                <p className="text-xs text-[var(--text-muted)]">
                  Proyeksi 2 dimensi (Truncated SVD) dari vektor kueri dan 12
                  ayat teratas di ruang embedding{" "}
                  <strong>{simData.model}</strong>. Semakin dekat titik ke
                  belah ketupat hijau, semakin tinggi kesamaan maknanya.
                </p>
                <ScatterPlot2D
                  points={simData.pca_points}
                  onSelectVerse={(surah, verse) =>
                    setDrawerTarget({ surah, verse })
                  }
                />
              </div>
            ) : activeStep === 4 ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs text-[var(--text)]">
                  {simData.model === "multiview" ? (
                    <>
                      <p className="font-semibold text-[var(--primary)]">
                        Strategi: {simData.aggregation_method}
                      </p>
                      <p className="mt-1 text-[var(--text-muted)]">
                        {simData.aggregation_method === "score_fusion" &&
                          "Score = (Σ w_m · sim_m) / (Σ w_m) + voting_bonus (jika ≥2 model ≥0.25)"}
                        {simData.aggregation_method === "rank_fusion" &&
                          "Score = Σ w_m · (max_rank − rank_m) / (max_rank · Σ w_m)"}
                        {simData.aggregation_method === "concatenation" &&
                          "Score = (w1·s1 + w2·s2 + w3·s3) / (||w|| · √3)"}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-[var(--primary)]">
                        Cosine Similarity (vektor L2-normalized)
                      </p>
                      <p className="mt-1 text-[var(--text-muted)]">
                        sim(q, v) = Σ q_i · v_i (dot product langsung pada{" "}
                        {simData.query_vector.dimensions} dimensi)
                      </p>
                    </>
                  )}
                </div>

                {simData.sub_vectors && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {Object.entries(simData.sub_vectors).map(([mid, vec]) => (
                      <div
                        key={mid}
                        className="rounded-xl border border-[var(--border)] p-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold capitalize text-[var(--text)]">
                            {mid}
                          </span>
                          {vec && (
                            <button
                              type="button"
                              onClick={() =>
                                setVectorModal({
                                  title: `Sub-Vektor ${mid}`,
                                  vector: vec,
                                })
                              }
                              className="text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                            >
                              {vec.dimensions}D
                            </button>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {vec
                            ? `mag: ${vec.magnitude.toFixed(4)} · ${vec.dimensions}d`
                            : "OOV di model ini"}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Ayat</th>
                        <th className="px-3 py-2 text-right">Skor</th>
                        {simData.model === "multiview" && (
                          <>
                            <th className="px-3 py-2 text-right">W2V</th>
                            <th className="px-3 py-2 text-right">FT</th>
                            <th className="px-3 py-2 text-right">GloVe</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {simData.results.slice(0, 10).map((r, i) => (
                        <tr key={r.id}>
                          <td className="px-3 py-2 text-[var(--text-muted)]">
                            {i + 1}
                          </td>
                          <td className="px-3 py-2 font-medium text-[var(--text)]">
                            QS. {r.surah_name_latin} ({r.ref})
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-[var(--primary)]">
                            {r.similarity.toFixed(4)}
                          </td>
                          {simData.model === "multiview" && (
                            <>
                              <td className="px-3 py-2 text-right">
                                {r.individual_scores?.word2vec?.toFixed(3) ?? "-"}
                              </td>
                              <td className="px-3 py-2 text-right">
                                {r.individual_scores?.fasttext?.toFixed(3) ?? "-"}
                              </td>
                              <td className="px-3 py-2 text-right">
                                {r.individual_scores?.glove?.toFixed(3) ?? "-"}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeStep === 5 ? (
              <div className="space-y-3">
                <p className="text-xs text-[var(--text-muted)]">
                  Menampilkan <strong>{evalMetrics.passed.length}</strong> dari{" "}
                  {simData.results.length} kandidat yang lolos threshold{" "}
                  <strong>{threshold.toFixed(2)}</strong>.
                </p>
                <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                  {evalMetrics.passed.map((r, idx) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text)]">
                          #{idx + 1} · QS. {r.surah_name_latin} ({r.ref})
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge variant="emerald">
                            {(r.similarity * 100).toFixed(1)}%
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setDrawerTarget({
                                surah: r.surah_number,
                                verse: r.verse_number,
                              })
                            }
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            Tafsir
                          </Button>
                        </div>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs text-[var(--text-muted)]">
                        {r.translation_id}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center dark:border-emerald-800/60 dark:bg-emerald-950/40">
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      Precision
                    </p>
                    <p className="mt-1 text-2xl font-bold text-emerald-800 dark:text-emerald-200">
                      {(evalMetrics.precision * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-center dark:border-teal-800/60 dark:bg-teal-950/40">
                    <p className="text-xs font-medium text-teal-700 dark:text-teal-300">
                      Recall
                    </p>
                    <p className="mt-1 text-2xl font-bold text-teal-800 dark:text-teal-200">
                      {(evalMetrics.recall * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-center dark:border-amber-800/60 dark:bg-amber-950/40">
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      F1-Score
                    </p>
                    <p className="mt-1 text-2xl font-bold text-amber-800 dark:text-amber-200">
                      {(evalMetrics.f1 * 100).toFixed(1)}%
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-xl border border-[var(--border)] p-3">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                      True Positive ({evalMetrics.tp})
                    </p>
                    <p className="mt-1 text-[var(--text-muted)]">
                      {evalMetrics.tpList.join(", ") || "-"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] p-3">
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      False Positive ({evalMetrics.fp})
                    </p>
                    <p className="mt-1 line-clamp-3 text-[var(--text-muted)]">
                      {evalMetrics.fpList.join(", ") || "-"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] p-3">
                    <p className="font-semibold text-red-600 dark:text-red-400">
                      False Negative ({evalMetrics.fn})
                    </p>
                    <p className="mt-1 text-[var(--text-muted)]">
                      {evalMetrics.fnList.join(", ") || "-"}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Flowchart Sidebar (4 cols) */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Alur Eksekusi IR
            </h2>
          </CardHeader>
          <CardContent>
            <PipelineFlowchartSvg
              activeStep={activeStep}
              hasData={Boolean(simData)}
              onSelectStep={setActiveStep}
            />
          </CardContent>
        </Card>
      </div>

      {/* Live Threshold & Ground Truth Sandbox */}
      <Card className="border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/20">
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-12 md:items-center">
            <div className="md:col-span-7">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
                <SlidersHorizontal className="h-4 w-4" />
                Dynamic Threshold &amp; Ground Truth Sandbox
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Geser threshold atau ubah referensi ayat relevan untuk langsung
                memperbarui hasil dan metrik P/R/F1 secara real-time.
              </p>
            </div>
            <div className="md:col-span-5">
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium text-[var(--text)]">
                  Similarity Threshold
                </span>
                <span className="font-mono font-bold text-[var(--primary)]">
                  {threshold.toFixed(2)} ({evalMetrics.passed.length} lolos)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-emerald-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="pg-gt"
              className="mb-1 block text-xs font-medium text-[var(--text)]"
            >
              Ayat Relevan / Ground Truth (format <code>surah:ayat</code>,
              pisahkan koma)
            </label>
            <Input
              id="pg-gt"
              value={groundTruthText}
              onChange={(e) => setGroundTruthText(e.target.value)}
              placeholder="Contoh: 2:153, 2:155, 3:200, 94:5"
            />
          </div>
        </CardContent>
      </Card>

      <VectorGridModal
        open={Boolean(vectorModal)}
        onClose={() => setVectorModal(null)}
        title={vectorModal?.title || "Vektor"}
        vector={vectorModal?.vector || null}
        filename={`playground_vector_${activeModelId}.json`}
      />

      <VerseDetailDrawer
        target={drawerTarget}
        onClose={() => setDrawerTarget(null)}
        onNavigate={(surah, verse) => setDrawerTarget({ surah, verse })}
      />
    </div>
  );
}

