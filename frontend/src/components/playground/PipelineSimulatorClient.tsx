"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Expand, Play, RotateCcw } from "lucide-react";
import { PipelineFlowchartSvg } from "@/components/playground/PipelineFlowchartSvg";
import { ScatterPlot2D } from "@/components/playground/ScatterPlot2D";
import { VectorGridModal } from "@/components/playground/VectorGridModal";
import { VerseDetailDrawer } from "@/components/search/VerseDetailDrawer";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import type {
  BaseModelType,
  EvaluationQueryOut,
  MultiViewAggregation,
  NeighborsResponse,
  PlaygroundSimulateResponse,
  RelevantVersesPageOut,
  SemanticModelInfo,
  VectorSummary,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

const STEP_TITLES: Record<number, string> = {
  1: "Tahap 1: Input & pembersihan teks",
  2: "Tahap 2: Bobot kata & vektor makna",
  3: "Tahap 3: Peta kedekatan 2D (SVD)",
  4: "Tahap 4: Skor kemiripan & penggabungan",
  5: "Tahap 5: Peringkat ayat",
  6: "Tahap 6: Evaluasi hasil (P / R / F1)",
};

const STEP_GUIDES: Record<number, string> = {
  1: "Teks kueri diubah ke huruf kecil dan kata sambung umum (stopwords) dibuang agar sistem fokus pada kata bermakna.",
  2: "Setiap kata diubah menjadi daftar koordinat angka (vektor makna) agar komputer bisa menghitung kedekatan artinya.",
  3: "Peta 2D ini menyederhanakan koordinat makna. Makin dekat titik ayat ke titik kueri, makin mirip maknanya.",
  4: "Sistem menghitung skor kemiripan antara 0.0000 (tidak mirip) hingga 1.0000 (sangat mirip) untuk tiap ayat.",
  5: "Hanya ayat dengan skor di atas batas (threshold) yang ditampilkan berurutan dari yang paling relevan.",
  6: "Hasil pencarian dibandingkan dengan kunci jawaban (ground truth) untuk mengukur ketepatan dan kelengkapannya.",
};

const PRESETS = [
  {
    label: "Kesabaran",
    query: "kesabaran menghadapi cobaan",
    groundTruth: "2:153, 2:155, 3:200, 16:42, 94:5",
  },
  {
    label: "Ibadah & salat",
    query: "ibadah salat",
    groundTruth: "2:43, 2:110, 2:238, 20:14, 29:45",
  },
  {
    label: "Anak yatim",
    query: "menyayangi anak yatim",
    groundTruth: "2:220, 4:2, 4:10, 93:9, 107:2",
  },
  {
    label: "Orang tua",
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

function buildRunKey(params: {
  query: string;
  mode: "single" | "multiview";
  singleModel: BaseModelType;
  aggregation: MultiViewAggregation;
  limit: number;
  modelWeights: { word2vec: number; fasttext: number; glove: number };
  votingBonus: number;
}): string {
  return JSON.stringify({
    q: params.query.trim(),
    m: params.mode,
    sm: params.singleModel,
    agg: params.aggregation,
    l: params.limit,
    mw: params.mode === "multiview" ? params.modelWeights : null,
    vb: params.mode === "multiview" ? params.votingBonus : null,
  });
}

function deriveScenarioLabel(models: SemanticModelInfo[]): string | null {
  const bases = models.filter((m) => m.id !== "multiview" && m.ready);
  if (bases.length === 0) return null;
  const sources = new Set(bases.map((m) => m.source));
  if (bases.length === 3 && sources.size === 1) {
    const only = bases[0].source;
    if (only === "pretrained") return "Skenario A · Pretrained";
    if (only === "controlled") return "Skenario B · Terkontrol";
    if (only === "corpus_svd") return "Korpus SVD";
  }
  return "Campuran";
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

  const [scenarioLabel, setScenarioLabel] = useState<string | null>(null);
  const [evalQueries, setEvalQueries] = useState<EvaluationQueryOut[]>([]);
  const [selectedEvalId, setSelectedEvalId] = useState("");
  const [loadingEvalQuery, setLoadingEvalQuery] = useState(false);

  const [simData, setSimData] = useState<PlaygroundSimulateResponse | null>(null);
  const [lastRunKey, setLastRunKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoRanRef = useRef(false);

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

  // Fetch active scenario label & saved evaluation queries on mount
  useEffect(() => {
    let active = true;
    apiFetch<SemanticModelInfo[]>("/search/models")
      .then((res) => {
        if (active) setScenarioLabel(deriveScenarioLabel(res.data));
      })
      .catch(() => {
        if (active) setScenarioLabel(null);
      });
    apiFetch<EvaluationQueryOut[]>("/evaluation/queries")
      .then((res) => {
        if (active) setEvalQueries(res.data);
      })
      .catch(() => {
        if (active) setEvalQueries([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentKey = useMemo(
    () =>
      buildRunKey({
        query,
        mode,
        singleModel,
        aggregation,
        limit,
        modelWeights,
        votingBonus,
      }),
    [query, mode, singleModel, aggregation, limit, modelWeights, votingBonus]
  );

  const paramsDirty = Boolean(simData && lastRunKey && currentKey !== lastRunKey);

  const runSimulation = useCallback(
    async (overrides?: {
      q?: string;
      m?: "single" | "multiview";
      sm?: BaseModelType;
      tw?: Record<string, number>;
      mw?: { word2vec: number; fasttext: number; glove: number };
      agg?: MultiViewAggregation;
      l?: number;
      vb?: number;
      keepStep?: boolean;
    }) => {
      const q = (overrides?.q ?? query).trim();
      if (!q) {
        setError("Masukkan kueri terlebih dahulu.");
        return;
      }
      const nextMode = overrides?.m ?? mode;
      const nextSingle = overrides?.sm ?? singleModel;
      const nextAgg = overrides?.agg ?? aggregation;
      const nextMw = overrides?.mw ?? modelWeights;
      const nextLimit = overrides?.l ?? limit;
      const nextVb = overrides?.vb ?? votingBonus;
      const nextTw =
        overrides?.tw !== undefined
          ? overrides.tw
          : simData && simData.query.trim().toLowerCase() !== q.toLowerCase()
            ? {}
            : tokenWeights;

      if (overrides?.tw === undefined && nextTw !== tokenWeights) {
        setTokenWeights({});
      }

      const nextModelId = nextMode === "multiview" ? "multiview" : nextSingle;

      setLoading(true);
      setError(null);
      setNeighbors(null);
      try {
        const res = await apiFetch<PlaygroundSimulateResponse>(
          "/playground/simulate",
          {
            method: "POST",
            body: JSON.stringify({
              query: q,
              model: nextModelId,
              aggregation_method: nextAgg,
              token_weights: nextTw,
              model_weights: nextMw,
              voting_bonus: nextVb,
              limit: nextLimit,
            }),
          }
        );
        setSimData(res.data);
        setLastRunKey(
          buildRunKey({
            query: q,
            mode: nextMode,
            singleModel: nextSingle,
            aggregation: nextAgg,
            limit: nextLimit,
            modelWeights: nextMw,
            votingBonus: nextVb,
          })
        );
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
      simData,
      singleModel,
      tokenWeights,
      votingBonus,
    ]
  );

  // Auto-run default preset once on initial mount so first-time visitors see live data at Step 1
  useEffect(() => {
    if (autoRanRef.current) return;
    autoRanRef.current = true;
    runSimulation({ q: PRESETS[0].query, tw: {}, keepStep: true });
  }, [runSimulation]);

  async function handleSelectEvalQuery(idStr: string) {
    setSelectedEvalId(idStr);
    if (!idStr) return;
    const eq = evalQueries.find((item) => String(item.id) === idStr);
    if (!eq) return;

    setLoadingEvalQuery(true);
    setError(null);
    try {
      const res = await apiFetch<RelevantVersesPageOut>(
        `/evaluation/queries/${eq.id}/relevant-verses?limit=1`
      );
      const gtRefs = res.data.refs.join(", ");
      setQuery(eq.text);
      setGroundTruthText(gtRefs);
      setTokenWeights({});
      await runSimulation({ q: eq.text, tw: {} });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat query dari dataset evaluasi."
      );
    } finally {
      setLoadingEvalQuery(false);
    }
  }

  async function inspectNeighbors(word: string) {
    const targetModel = simData?.model ?? activeModelId;
    setNeighborsLoading(true);
    try {
      const res = await apiFetch<NeighborsResponse>(
        `/playground/neighbors?word=${encodeURIComponent(word)}&model=${targetModel}`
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
    setSelectedEvalId("");
    setTokenWeights({});
    setSimData(null);
    setLastRunKey(null);
    setNeighbors(null);
    setError(null);
    setActiveStep(1);
    setThreshold(0.35);
    setGroundTruthText("");
  }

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
    const f1 =
      precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : 0;

    return {
      passed,
      tp,
      fp,
      fn,
      tpList,
      fpList,
      fnList,
      precision,
      recall,
      f1,
      gtCount: gt.size,
    };
  }, [groundTruthText, simData, threshold]);

  const activeSubCount = useMemo(() => {
    if (!simData?.sub_vectors) return 0;
    return Object.values(simData.sub_vectors).filter(Boolean).length;
  }, [simData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
              Pipeline Simulator
            </h1>
            {scenarioLabel && (
              <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--primary)]">
                {scenarioLabel}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Telusuri preprocessing, bobot token, proyeksi 2D, fusi Multi-View,
            dan metrik P/R/F1 dalam satu alur.
          </p>
        </div>

        <div className="inline-flex shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={cn(
              "rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer",
              mode === "single"
                ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            Single model
          </button>
          <button
            type="button"
            onClick={() => setMode("multiview")}
            className={cn(
              "rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer",
              mode === "multiview"
                ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            Multi-View
          </button>
        </div>
      </div>

      <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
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
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Kueri simulasi
            </label>
            <Input
              id="pg-query"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedEvalId("");
              }}
              placeholder="Ketik kueri atau pilih preset"
            />
          </div>

          {mode === "single" ? (
            <div className="md:col-span-3">
              <label
                htmlFor="pg-model"
                className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
              >
                Model embedding
              </label>
              <Select
                id="pg-model"
                value={singleModel}
                onChange={(e) =>
                  setSingleModel(e.target.value as BaseModelType)
                }
              >
                <option value="word2vec">Word2Vec</option>
                <option value="fasttext">FastText (sub-kata)</option>
                <option value="glove">GloVe</option>
              </Select>
            </div>
          ) : (
            <div className="md:col-span-3">
              <label
                htmlFor="pg-agg"
                className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
              >
                Strategi fusi
              </label>
              <Select
                id="pg-agg"
                value={aggregation}
                onChange={(e) =>
                  setAggregation(e.target.value as MultiViewAggregation)
                }
              >
                <option value="score_fusion">Score fusion (+ voting)</option>
                <option value="rank_fusion">Rank fusion</option>
                <option value="concatenation">Vector concatenation</option>
              </Select>
            </div>
          )}

          <div className="md:col-span-1">
            <label
              htmlFor="pg-limit"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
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
              <option value="100">100</option>
              <option value="200">200</option>
            </Select>
          </div>

          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={loading || loadingEvalQuery} className="flex-1">
              <Play className="h-4 w-4" />
              {loading ? "Memproses..." : "Simulasikan"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              title="Reset"
              aria-label="Reset simulasi"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          </div>
        </form>

        {mode === "multiview" && (
          <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-4">
            {(["word2vec", "fasttext", "glove"] as const).map((mid) => (
              <div key={mid}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="capitalize text-[var(--text-muted)]">
                    Bobot {mid}
                  </span>
                  <span className="font-mono font-semibold text-[var(--text)]">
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
                <span className="text-[var(--text-muted)]">Bonus voting</span>
                <span className="font-mono font-semibold text-[var(--text)]">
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[var(--text-muted)]">Preset:</span>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setSelectedEvalId("");
                  setQuery(p.query);
                  setGroundTruthText(p.groundTruth);
                  setTokenWeights({});
                  runSimulation({ q: p.query, tw: {} });
                }}
                className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          {evalQueries.length > 0 && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="pg-eval-load"
                className="shrink-0 text-[var(--text-muted)]"
              >
                Dataset evaluasi:
              </label>
              <Select
                id="pg-eval-load"
                value={selectedEvalId}
                disabled={loadingEvalQuery || loading}
                onChange={(e) => handleSelectEvalQuery(e.target.value)}
                className="h-8 w-auto min-w-[170px] py-0.5 text-xs"
              >
                <option value="">Pilih query tersimpan...</option>
                {evalQueries.map((eq) => (
                  <option key={eq.id} value={String(eq.id)}>
                    {eq.text} ({eq.relevant_count} ayat)
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      </section>

      {paramsDirty && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <span>
            Parameter berubah. Klik Simulasikan untuk memperbarui hasil.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => runSimulation()}
            className="h-8 border-amber-600/40 bg-[var(--surface)] text-amber-900 hover:bg-amber-500/10 dark:text-amber-200"
          >
            Perbarui
          </Button>
        </div>
      )}

      {error && <Alert variant="error">{error}</Alert>}

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="flex flex-col justify-between space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                {STEP_TITLES[activeStep] || `Tahap ${activeStep}`}
              </h2>
              {simData && (
                <p className="font-mono text-xs text-[var(--text-muted)]">
                  {simData.model} · {simData.duration_ms.toFixed(1)} ms ·{" "}
                  {simData.query_vector.dimensions}D
                </p>
              )}
            </div>

            {simData && STEP_GUIDES[activeStep] && (
              <p className="rounded-lg border-l-2 border-l-[var(--primary)] bg-[var(--primary-soft)]/40 px-3 py-2 text-xs leading-relaxed text-[var(--text)]">
                {STEP_GUIDES[activeStep]}
              </p>
            )}

            <div className="min-h-[340px]">
              {loading ? (
                <div className="space-y-4">
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-44 w-full rounded-xl" />
                </div>
              ) : !simData ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-[var(--text-muted)]">
                  <p className="text-sm font-medium text-[var(--text)]">
                    Belum ada data simulasi
                  </p>
                  <p className="mt-1 max-w-sm">
                    Tekan Simulasikan, pilih preset, atau muat query dari
                    dataset evaluasi untuk menelusuri keenam tahap pencarian.
                  </p>
                </div>
              ) : activeStep === 1 ? (
                <div className="space-y-4 text-sm">
                  <div className="space-y-1 border-b border-[var(--border)] pb-3">
                    <p className="text-xs text-[var(--text-muted)]">
                      Teks mentah ke lowercase
                    </p>
                    <p className="font-medium text-[var(--text)]">
                      {simData.preprocessing.raw}
                    </p>
                    <p className="font-mono text-xs text-[var(--primary)]">
                      {simData.preprocessing.lowercased}
                    </p>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs text-[var(--text-muted)]">
                      Token awal ({simData.preprocessing.tokens_all.length})
                    </p>
                    <p className="font-mono text-xs text-[var(--text)]">
                      {simData.preprocessing.tokens_all.join(", ")}
                    </p>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs text-[var(--text-muted)]">
                      Kata umum dibuang / stopwords (
                      {simData.preprocessing.stopwords_removed.length})
                    </p>
                    <p className="font-mono text-xs text-amber-700 dark:text-amber-400">
                      {simData.preprocessing.stopwords_removed.join(", ") || "-"}
                    </p>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs text-[var(--text-muted)]">
                      Kata bermakna yang diproses (
                      {simData.preprocessing.filtered_tokens.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {simData.preprocessing.filtered_tokens.map((t) => {
                        const isOov = simData.oov_tokens.includes(t);
                        return (
                          <span
                            key={t}
                            className={cn(
                              "rounded border px-2 py-0.5 font-mono text-xs",
                              isOov
                                ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300"
                                : "border-[var(--border)] bg-[var(--primary-soft)]/50 text-[var(--primary)]"
                            )}
                          >
                            {t}
                            {isOov ? " (tidak dikenal model / OOV)" : ""}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : activeStep === 2 ? (
                <div className="space-y-5">
                  {simData.preprocessing.filtered_tokens.length <= 1 ? (
                    <div className="space-y-3">
                      <p className="text-xs text-[var(--text-muted)]">
                        Pembobotan kata berlaku untuk kueri minimal 2 kata. Pada
                        kueri 1 kata, arah vektor tidak berubah setelah
                        normalisasi. Klik kata di bawah untuk melihat 10 kata
                        paling mirip.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {simData.preprocessing.filtered_tokens.map((tok) => {
                          const isOov = simData.oov_tokens.includes(tok);
                          return (
                            <button
                              key={tok}
                              type="button"
                              onClick={() => inspectNeighbors(tok)}
                              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs hover:border-[var(--primary)] cursor-pointer"
                            >
                              <span className="font-mono font-semibold text-[var(--primary)]">
                                {tok}{" "}
                                {isOov ? "(tidak dikenal model / OOV)" : ""}
                              </span>
                              <span className="text-[11px] text-[var(--text-muted)]">
                                Lihat kata mirip
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[var(--text-muted)]">
                          Geser slider untuk menekankan kata yang lebih penting,
                          lalu tekan Terapkan bobot. Klik kata untuk melihat 10
                          kata mirip pada model{" "}
                          <span className="font-mono font-semibold text-[var(--text)]">
                            {simData.model}
                          </span>
                          .
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => runSimulation()}
                        >
                          Terapkan bobot
                        </Button>
                      </div>

                      <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                        {simData.preprocessing.filtered_tokens.map((tok) => {
                          const w = tokenWeights[tok] ?? 1.0;
                          const isOov = simData.oov_tokens.includes(tok);
                          return (
                            <div
                              key={tok}
                              className="flex flex-wrap items-center gap-3 px-3 py-2.5"
                            >
                              <button
                                type="button"
                                onClick={() => inspectNeighbors(tok)}
                                className="min-w-[140px] text-left cursor-pointer group"
                              >
                                <span className="block font-mono text-xs font-semibold text-[var(--primary)] group-hover:underline">
                                  {tok} {isOov ? "(OOV)" : ""}
                                </span>
                                <span className="block text-[10px] text-[var(--text-muted)]">
                                  Lihat kata mirip
                                </span>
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
                    </>
                  )}

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[var(--text)]">
                        Koordinat makna kueri ({simData.query_vector.dimensions}{" "}
                        angka · panjang L2{" "}
                        {simData.query_vector.magnitude.toFixed(4)})
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setVectorModal({
                            title: `Vektor kueri: "${simData.query}"`,
                            vector: simData.query_vector,
                          })
                        }
                      >
                        <Expand className="h-3.5 w-3.5" />
                        Lihat {simData.query_vector.dimensions}D
                      </Button>
                    </div>
                    <p className="break-all rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-400">
                      [{" "}
                      {simData.query_vector.values_preview
                        .map((v) => v.toFixed(4))
                        .join(", ")}
                      , ... ]
                    </p>
                  </div>

                  {(neighborsLoading || neighbors) && (
                    <div className="space-y-2 border-t border-[var(--border)] pt-3">
                      <p className="text-xs font-medium text-[var(--text)]">
                        {neighborsLoading
                          ? "Mencari tetangga kata..."
                          : `10 kata terdekat untuk "${neighbors?.word}" (${neighbors?.model})`}
                      </p>
                      {!neighborsLoading && neighbors && (
                        <div className="flex flex-wrap gap-1.5">
                          {neighbors.neighbors.length === 0 ? (
                            <span className="text-xs text-[var(--text-muted)]">
                              Tidak ada tetangga kata.
                            </span>
                          ) : (
                            neighbors.neighbors.map((n) => (
                              <span
                                key={n.word}
                                className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]"
                              >
                                {n.word} ({n.similarity.toFixed(4)})
                              </span>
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
                    Proyeksi 2D (Truncated SVD) pada ruang{" "}
                    <span className="font-mono font-semibold text-[var(--text)]">
                      {simData.query_vector.dimensions}D
                    </span>{" "}
                    ({simData.model === "multiview"
                      ? `konkatenasi ${activeSubCount} model aktif`
                      : simData.model}
                    ) terhadap 12 ayat teratas.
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
                  <div className="rounded-xl border border-[var(--border)] border-l-2 border-l-[var(--primary)] bg-[var(--surface)] px-4 py-3 font-mono text-xs text-[var(--text)]">
                    {simData.model === "multiview" ? (
                      <>
                        <p className="font-semibold text-[var(--primary)]">
                          {simData.aggregation_method} ({activeSubCount} model aktif)
                        </p>
                        <p className="mt-1 text-[var(--text-muted)]">
                          {simData.aggregation_method === "score_fusion" &&
                            "Score = (Σ w_m · sim_m) / (Σ w_m) + voting_bonus (jika ≥ 2 model ≥ 0.25)"}
                          {simData.aggregation_method === "rank_fusion" &&
                            "Score = Σ w_m · (max_rank - rank_m) / (max_rank · Σ w_m)"}
                          {simData.aggregation_method === "concatenation" &&
                            `Score = (Σ w_m · s_m) / (||w_aktif|| · √${Math.max(1, activeSubCount)}) (hanya model non-OOV)`}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-[var(--primary)]">
                          Cosine similarity (vektor L2-normalized)
                        </p>
                        <p className="mt-1 text-[var(--text-muted)]">
                          sim(q, v) = Σ q_i · v_i pada{" "}
                          {simData.query_vector.dimensions} dimensi
                        </p>
                      </>
                    )}
                  </div>

                  {simData.sub_vectors && (
                    <div className="grid divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      {Object.entries(simData.sub_vectors).map(([mid, vec]) => (
                        <div key={mid} className="p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold capitalize text-[var(--text)]">
                              {mid}
                            </span>
                            {vec && (
                              <button
                                type="button"
                                onClick={() =>
                                  setVectorModal({
                                    title: `Sub-vektor ${mid}`,
                                    vector: vec,
                                  })
                                }
                                className="font-mono text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                              >
                                {vec.dimensions}D
                              </button>
                            )}
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                            {vec
                              ? `mag ${vec.magnitude.toFixed(4)} · ${vec.dimensions}D`
                              : "OOV di model ini"}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Ayat</th>
                          <th className="px-3 py-2 text-right">Cosine</th>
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
                            <td className="px-3 py-2 font-mono text-[var(--text-muted)]">
                              {i + 1}
                            </td>
                            <td className="px-3 py-2 font-medium text-[var(--text)]">
                              QS. {r.surah_name_latin} ({r.ref})
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold text-[var(--primary)]">
                              {r.similarity.toFixed(4)}
                            </td>
                            {simData.model === "multiview" && (
                              <>
                                <td className="px-3 py-2 text-right font-mono">
                                  {r.individual_scores?.word2vec?.toFixed(4) ??
                                    "-"}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {r.individual_scores?.fasttext?.toFixed(4) ??
                                    "-"}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {r.individual_scores?.glove?.toFixed(4) ?? "-"}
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
                    {evalMetrics.passed.length} dari {simData.results.length}{" "}
                    kandidat lolos threshold {threshold.toFixed(2)}.
                  </p>
                  {evalMetrics.passed.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-xs text-[var(--text-muted)]">
                      Tidak ada ayat yang lolos threshold {threshold.toFixed(2)}.
                      Turunkan slider threshold di bawah untuk melihat kandidat.
                    </div>
                  ) : (
                    <div className="max-h-[420px] divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)]">
                      {evalMetrics.passed.map((r, idx) => (
                        <div key={r.id} className="p-3.5 text-xs">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-semibold text-[var(--text)]">
                              <span className="mr-2 font-mono font-normal text-[var(--text-muted)]">
                                #{idx + 1}
                              </span>
                              QS. {r.surah_name_latin} ({r.ref})
                            </span>
                            <div className="flex items-baseline gap-3">
                              <span className="font-mono font-semibold text-[var(--primary)]">
                                skor kemiripan {r.similarity.toFixed(4)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDrawerTarget({
                                    surah: r.surah_number,
                                    verse: r.verse_number,
                                  })
                                }
                                className="font-medium text-[var(--text-muted)] hover:text-[var(--primary)] hover:underline cursor-pointer"
                              >
                                Tafsir
                              </button>
                            </div>
                          </div>
                          <p className="mt-1.5 line-clamp-2 leading-relaxed text-[var(--text-muted)]">
                            {r.translation_id}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-[var(--text-muted)]">
                    Dihitung dari Top-{simData.results.length} kandidat simulasi
                    (threshold {threshold.toFixed(2)}, ground truth{" "}
                    {evalMetrics.gtCount} ayat). Untuk evaluasi penuh 6.236 ayat,
                    gunakan halaman{" "}
                    <Link
                      href="/evaluation"
                      className="font-medium text-[var(--primary)] underline"
                    >
                      Evaluasi
                    </Link>
                    .
                  </p>

                  <div className="grid grid-cols-3 divide-x divide-[var(--border)] rounded-xl border border-[var(--border)]">
                    <div className="p-4 text-center">
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">
                        Precision
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-[var(--text)]">
                        {evalMetrics.precision.toFixed(4)}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                        Ketepatan hasil
                      </p>
                    </div>
                    <div className="p-4 text-center">
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">
                        Recall
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-[var(--text)]">
                        {evalMetrics.recall.toFixed(4)}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                        Kelengkapan temuan
                      </p>
                    </div>
                    <div className="p-4 text-center">
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">
                        F1-Score
                      </p>
                      <p className="mt-1 font-mono text-xl font-bold text-[var(--primary)]">
                        {evalMetrics.f1.toFixed(4)}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                        Keseimbangan P &amp; R
                      </p>
                    </div>
                  </div>

                  <div className="grid divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    <div className="p-3">
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Benar ditemukan / TP ({evalMetrics.tp})
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {evalMetrics.tpList.join(", ") || "-"}
                      </p>
                    </div>
                    <div className="p-3">
                      <p className="font-semibold text-amber-700 dark:text-amber-400">
                        Salah masuk / FP ({evalMetrics.fp})
                      </p>
                      <p className="mt-1 line-clamp-3 font-mono text-[11px] text-[var(--text-muted)]">
                        {evalMetrics.fpList.join(", ") || "-"}
                      </p>
                    </div>
                    <div className="p-3">
                      <p className="font-semibold text-red-600 dark:text-red-400">
                        Terlewat / FN ({evalMetrics.fn})
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {evalMetrics.fnList.join(", ") || "-"}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Step Prev/Next Footer */}
          <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeStep <= 1}
              onClick={() => setActiveStep((prev) => Math.max(1, prev - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Sebelumnya
            </Button>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {activeStep} / 6
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeStep >= 6}
              onClick={() => setActiveStep((prev) => Math.min(6, prev + 1))}
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </section>

        <aside className="space-y-3 lg:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Alur eksekusi IR
          </h2>
          <PipelineFlowchartSvg
            activeStep={activeStep}
            hasData={Boolean(simData)}
            onSelectStep={setActiveStep}
          />
        </aside>
      </div>

      {/* Flat Left-Accent Threshold & Ground Truth Panel */}
      <section className="space-y-4 rounded-xl border border-[var(--border)] border-l-2 border-l-[var(--primary)] bg-[var(--surface)] p-5">
        <div className="grid gap-4 md:grid-cols-12 md:items-center">
          <div className="md:col-span-7">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Batas skor (Threshold) &amp; Kunci jawaban (Ground Truth)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Digunakan untuk menyaring hasil di Tahap 5 dan menghitung skor
              evaluasi di Tahap 6 (Top-{simData?.results.length ?? limit}{" "}
              kandidat).
            </p>
          </div>
          <div className="md:col-span-5">
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-[var(--text-muted)]">Threshold skor</span>
              <span className="font-mono font-semibold text-[var(--primary)]">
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
            className="mb-1 block text-xs text-[var(--text-muted)]"
          >
            Referensi ayat relevan (format surah:ayat, pisahkan dengan koma)
          </label>
          <Input
            id="pg-gt"
            value={groundTruthText}
            onChange={(e) => setGroundTruthText(e.target.value)}
            placeholder="Contoh: 2:153, 2:155, 3:200, 94:5"
          />
        </div>
      </section>

      <VectorGridModal
        open={Boolean(vectorModal)}
        onClose={() => setVectorModal(null)}
        title={vectorModal?.title || "Vektor"}
        vector={vectorModal?.vector || null}
        filename={`playground_vector_${simData?.model ?? activeModelId}.json`}
      />

      <VerseDetailDrawer
        target={drawerTarget}
        onClose={() => setDrawerTarget(null)}
        onNavigate={(surah, verse) => setDrawerTarget({ surah, verse })}
      />
    </div>
  );
}
