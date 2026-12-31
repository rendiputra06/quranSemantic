"use client";

import { useCallback, useMemo, useState } from "react";
import { Expand, Play, RotateCcw } from "lucide-react";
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
    label: "Ibadah & shalat",
    query: "ibadah shalat",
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Pipeline Simulator
          </h1>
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
              onChange={(e) => setQuery(e.target.value)}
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
            </Select>
          </div>

          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={loading} className="flex-1">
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

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-3 text-xs">
          <span className="mr-1 text-[var(--text-muted)]">Preset:</span>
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
              className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="grid gap-5 lg:grid-cols-12">
        <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Tahap {activeStep}
            </h2>
            {simData && (
              <p className="font-mono text-xs text-[var(--text-muted)]">
                {simData.duration_ms.toFixed(1)} ms ·{" "}
                {simData.query_vector.dimensions}D
              </p>
            )}
          </div>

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
                  Tekan Simulasikan atau pilih salah satu preset untuk
                  menelusuri keenam tahap pencarian.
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
                    Stopwords dibuang (
                    {simData.preprocessing.stopwords_removed.length})
                  </p>
                  <p className="font-mono text-xs text-amber-700 dark:text-amber-400">
                    {simData.preprocessing.stopwords_removed.join(", ") || "-"}
                  </p>
                </div>

                <div>
                  <p className="mb-1.5 text-xs text-[var(--text-muted)]">
                    Token masuk embedding (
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
                          {isOov ? " (OOV)" : ""}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : activeStep === 2 ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[var(--text-muted)]">
                    Atur bobot token lalu tekan Terapkan bobot. Klik kata untuk
                    melihat 10 tetangga terdekat.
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
                          className="min-w-[120px] text-left font-mono text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          {tok} {isOov ? "(OOV)" : ""}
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

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-[var(--text)]">
                      Vektor kueri ({simData.query_vector.dimensions}D · L2{" "}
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
                  Proyeksi 2D (Truncated SVD) vektor kueri dan 12 ayat teratas
                  pada {simData.model}.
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
                        {simData.aggregation_method}
                      </p>
                      <p className="mt-1 text-[var(--text-muted)]">
                        {simData.aggregation_method === "score_fusion" &&
                          "Score = (Σ w_m · sim_m) / (Σ w_m) + voting_bonus (jika ≥ 2 model ≥ 0.25)"}
                        {simData.aggregation_method === "rank_fusion" &&
                          "Score = Σ w_m · (max_rank - rank_m) / (max_rank · Σ w_m)"}
                        {simData.aggregation_method === "concatenation" &&
                          "Score = (w1·s1 + w2·s2 + w3·s3) / (||w|| · √3)"}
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
                            cosine {r.similarity.toFixed(4)}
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
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 divide-x divide-[var(--border)] rounded-xl border border-[var(--border)]">
                  <div className="p-4 text-center">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Precision
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[var(--text)]">
                      {evalMetrics.precision.toFixed(4)}
                    </p>
                  </div>
                  <div className="p-4 text-center">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Recall
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[var(--text)]">
                      {evalMetrics.recall.toFixed(4)}
                    </p>
                  </div>
                  <div className="p-4 text-center">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      F1-Score
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold text-[var(--primary)]">
                      {evalMetrics.f1.toFixed(4)}
                    </p>
                  </div>
                </div>

                <div className="grid divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  <div className="p-3">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                      TP ({evalMetrics.tp})
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                      {evalMetrics.tpList.join(", ") || "-"}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="font-semibold text-amber-700 dark:text-amber-400">
                      FP ({evalMetrics.fp})
                    </p>
                    <p className="mt-1 line-clamp-3 font-mono text-[11px] text-[var(--text-muted)]">
                      {evalMetrics.fpList.join(", ") || "-"}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="font-semibold text-red-600 dark:text-red-400">
                      FN ({evalMetrics.fn})
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                      {evalMetrics.fnList.join(", ") || "-"}
                    </p>
                  </div>
                </div>
              </div>
            )}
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
              Threshold &amp; ground truth
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Ubah threshold atau daftar referensi ayat relevan untuk menghitung
              ulang P, R, dan F1 dari hasil simulasi saat ini.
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
