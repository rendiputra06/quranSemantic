"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BookOpen,
  Download,
  Expand,
  Info,
  Scale,
  Search,
} from "lucide-react";
import { VectorGridModal } from "@/components/playground/VectorGridModal";
import { VectorHeatmapSvg } from "@/components/playground/VectorHeatmapSvg";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  ModelInspectResponse,
  ModelInspectSide,
  SemanticModelInfo,
  SemanticModelType,
  VectorSummary,
} from "@/lib/types/api";
import { cn, formatNumber } from "@/lib/utils";

const PRESET_WORDS = [
  "ilmu",
  "sabar",
  "shalat",
  "rahmat",
  "surga",
  "zakat",
  "taqwa",
  "adil",
];

const FALLBACK_MODELS: Array<{ id: SemanticModelType; name: string }> = [
  { id: "word2vec", name: "Word2Vec" },
  { id: "fasttext", name: "FastText" },
  { id: "glove", name: "GloVe" },
  { id: "multiview", name: "Multi-View (3 Model)" },
];

const MODEL_SHORT_CODES: Record<string, string> = {
  word2vec: "W2V",
  fasttext: "FT",
  glove: "GV",
  multiview: "MV",
};

const MATCH_BADGE: Record<
  ModelInspectSide["match_type"],
  { label: string; variant: "emerald" | "teal" | "amber" | "slate" }
> = {
  exact: { label: "Exact", variant: "emerald" },
  subword: { label: "Subword", variant: "teal" },
  phrase: { label: "Frasa", variant: "teal" },
  multiview: { label: "Multi-View", variant: "emerald" },
  oov: { label: "OOV", variant: "amber" },
};

const SOURCE_LABEL: Record<string, string> = {
  pretrained: "Pretrained",
  corpus_svd: "Corpus SVD",
  multiview: "Multi-View",
  unknown: "Belum Siap",
};

export function ModelInspectorClient() {
  const [models, setModels] =
    useState<Array<{ id: SemanticModelType; name: string }>>(FALLBACK_MODELS);
  const [modelLeft, setModelLeft] = useState<SemanticModelType>("word2vec");
  const [modelRight, setModelRight] = useState<SemanticModelType>("fasttext");
  const [word, setWord] = useState("ilmu");
  const [topK, setTopK] = useState(10);

  const [result, setResult] = useState<ModelInspectResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [gridModal, setGridModal] = useState<{
    title: string;
    subtitle: string;
    vector: VectorSummary;
    filename: string;
  } | null>(null);

  const autoRanRef = useRef(false);

  useEffect(() => {
    let active = true;
    apiFetch<SemanticModelInfo[]>("/search/models")
      .then((res) => {
        if (!active || !res.data || res.data.length === 0) return;
        const mapped = res.data.map((m) => ({
          id: m.id as SemanticModelType,
          name: m.name,
        }));
        setModels(mapped);
      })
      .catch(() => {
        // Keep fallback options silently
      });
    return () => {
      active = false;
    };
  }, []);

  const runInspect = useCallback(
    async (
      targetWord: string,
      leftId: SemanticModelType,
      rightId: SemanticModelType,
      k: number
    ) => {
      const cleaned = targetWord.trim();
      if (!cleaned) {
        setError("Masukkan kata yang ingin dibandingkan.");
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<ModelInspectResponse>("/playground/inspect", {
          method: "POST",
          body: JSON.stringify({
            word: cleaned,
            model_left: leftId,
            model_right: rightId,
            top_k: k,
            top_verses: 5,
          }),
        });
        setResult(res.data);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : "Gagal menjalankan inspeksi perbandingan model."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Auto-run initial comparison once for immediate visual clarity
  useEffect(() => {
    if (autoRanRef.current) return;
    autoRanRef.current = true;
    runInspect("ilmu", "word2vec", "fasttext", 10);
  }, [runInspect]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runInspect(word, modelLeft, modelRight, topK);
  }

  function handleSwapModels() {
    const nextLeft = modelRight;
    const nextRight = modelLeft;
    setModelLeft(nextLeft);
    setModelRight(nextRight);
    if (word.trim()) {
      runInspect(word, nextLeft, nextRight, topK);
    }
  }

  function handleInspectWord(nextWord: string) {
    setWord(nextWord);
    runInspect(nextWord, modelLeft, modelRight, topK);
  }

  function handleExportJson() {
    if (!result) return;
    exportResultsAsJson(
      `model-inspector_${result.word}_${result.left.model_id}_vs_${result.right.model_id}.json`,
      result
    );
  }

  function handleExportCsv() {
    if (!result) return;
    const headers = [
      "Sisi",
      "Model",
      "Kata Kueri",
      "Peringkat",
      "Kata Serupa",
      "Skor Cosine",
      "Sumber View",
      "Irisan Model Lawan",
    ];
    const sharedSet = new Set(
      result.comparison.shared_similar_words.map((s) => s.word)
    );
    const rows: Array<Array<unknown>> = [];
    for (const [sideLabel, side] of [
      ["Kiri", result.left],
      ["Kanan", result.right],
    ] as const) {
      side.similar_words.forEach((item, idx) => {
        rows.push([
          sideLabel,
          side.model_name,
          result.word,
          idx + 1,
          item.word,
          item.similarity.toFixed(4),
          item.source_models.join("+"),
          sharedSet.has(item.word) ? "Ya" : "Tidak",
        ]);
      });
    }
    exportResultsAsCsv(
      `model-inspector_${result.word}_${result.left.model_id}_vs_${result.right.model_id}.csv`,
      headers,
      rows
    );
  }

  const sharedWordRankLeft = useMemo(() => {
    const map = new Map<string, number>();
    result?.comparison.shared_similar_words.forEach((item) => {
      map.set(item.word, item.rank_left);
    });
    return map;
  }, [result]);

  const sharedWordRankRight = useMemo(() => {
    const map = new Map<string, number>();
    result?.comparison.shared_similar_words.forEach((item) => {
      map.set(item.word, item.rank_right);
    });
    return map;
  }, [result]);

  const sharedVerseRefSet = useMemo(
    () => new Set(result?.comparison.shared_verse_refs || []),
    [result]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
            <Scale className="h-3.5 w-3.5" />
            Perbandingan Representasi Vektor
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Model Inspector
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Bandingkan vektor kata, statistik distribusi dimensi, tetangga semantik,
            dan heatmap antara dua model embedding secara berdampingan.
          </p>
        </div>

        {result && (
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportJson}
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor JSON
            </Button>
          </div>
        )}
      </div>

      {/* Control Form */}
      <Card>
        <CardContent className="pt-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-12 md:items-end">
              <div className="md:col-span-3">
                <label
                  htmlFor="inspector-model-left"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text)]"
                >
                  Model Kiri
                </label>
                <Select
                  id="inspector-model-left"
                  value={modelLeft}
                  onChange={(e) =>
                    setModelLeft(e.target.value as SemanticModelType)
                  }
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex justify-center md:col-span-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSwapModels}
                  title="Tukar Model Kiri dan Kanan"
                  aria-label="Tukar Model Kiri dan Kanan"
                  className="h-10 w-10 p-0"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="inspector-model-right"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text)]"
                >
                  Model Kanan
                </label>
                <Select
                  id="inspector-model-right"
                  value={modelRight}
                  onChange={(e) =>
                    setModelRight(e.target.value as SemanticModelType)
                  }
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="inspector-word"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text)]"
                >
                  Kata / Frasa
                </label>
                <Input
                  id="inspector-word"
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  placeholder="Contoh: ilmu"
                  maxLength={60}
                  required
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="inspector-topk"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text)]"
                >
                  Top-K Kata Serupa
                </label>
                <Select
                  id="inspector-topk"
                  value={String(topK)}
                  onChange={(e) => setTopK(Number(e.target.value))}
                >
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                  <option value="15">Top 15</option>
                  <option value="20">Top 20</option>
                </Select>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 border-t border-[var(--border)] pt-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  Preset cepat:
                </span>
                {PRESET_WORDS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleInspectWord(preset)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors cursor-pointer",
                      word.trim().toLowerCase() === preset
                        ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <Button type="submit" disabled={loading} className="shrink-0">
                <Search className="h-4 w-4" />
                {loading ? "Membandingkan..." : "Bandingkan"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {error && <Alert variant="error">{error}</Alert>}

      {loading && !result && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Skeleton className="h-96 w-full rounded-2xl" />
            <Skeleton className="h-96 w-full rounded-2xl" />
          </div>
        </div>
      )}

      {result && (
        <div className={cn("space-y-6", loading && "opacity-60 transition-opacity")}>
          {/* Comparison Summary KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Jaccard Kata Serupa
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-[var(--primary)]">
                  {result.comparison.neighbor_jaccard.toFixed(4)}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {result.comparison.neighbor_overlap_count} /{" "}
                  {result.comparison.neighbor_union_count} kata irisan
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Jaccard Ayat Terdekat
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-teal-600 dark:text-teal-400">
                  {result.comparison.verse_jaccard.toFixed(4)}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {result.comparison.shared_verse_refs.length} ayat irisan (Top 5)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Dimensi Vektor
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
                  {result.comparison.dimension_left}D{" "}
                  <span className="text-sm font-normal text-[var(--text-muted)]">
                    vs
                  </span>{" "}
                  {result.comparison.dimension_right}D
                </p>
                <div className="mt-1">
                  <Badge
                    variant={
                      result.comparison.same_dimension ? "emerald" : "slate"
                    }
                  >
                    {result.comparison.same_dimension
                      ? "Dimensi Sama"
                      : "Dimensi Berbeda"}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Waktu Inspeksi
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
                  {result.duration_ms.toFixed(1)}{" "}
                  <span className="text-sm font-normal text-[var(--text-muted)]">
                    ms
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Token:{" "}
                  <span className="font-mono text-[var(--text)]">
                    {result.normalized_tokens.join(", ")}
                  </span>
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Research Callout */}
          <div className="flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-xs leading-relaxed text-[var(--text-muted)]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
            <p>
              <strong className="text-[var(--text)]">Catatan Metodologi:</strong>{" "}
              Karena setiap model embedding dilatih secara independen (ruang vektor
              tidak saling ter-align), perbandingan lintas model diukur melalui{" "}
              <strong className="text-[var(--text)]">
                Representational Neighborhood Overlap
              </strong>{" "}
              (indeks Jaccard Top-K dan keselarasan peringkat kata/ayat), bukan dot
              product mentah antar ruang vektor yang berbeda.
            </p>
          </div>

          {/* Shared Neighbors Table */}
          {result.comparison.shared_similar_words.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[var(--text)]">
                    Irisan Kata Serupa ({result.comparison.shared_similar_words.length})
                  </h2>
                  <span className="text-xs text-[var(--text-muted)]">
                    Klik kata untuk langsung menginspeksi representasinya
                  </span>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th className="py-2 pr-3 font-semibold">Kata</th>
                        <th className="px-3 py-2 font-semibold">
                          Peringkat &amp; Skor ({result.left.model_name})
                        </th>
                        <th className="px-3 py-2 font-semibold">
                          Peringkat &amp; Skor ({result.right.model_name})
                        </th>
                        <th className="py-2 pl-3 text-right font-semibold">
                          Selisih Skor (Δ)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {result.comparison.shared_similar_words.map((item) => (
                        <tr
                          key={item.word}
                          className="hover:bg-[var(--surface-muted)]/60"
                        >
                          <td className="py-2 pr-3">
                            <button
                              type="button"
                              onClick={() => handleInspectWord(item.word)}
                              className="font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                            >
                              {item.word}
                            </button>
                          </td>
                          <td className="px-3 py-2 font-mono text-[var(--text)]">
                            <span className="mr-2 rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                              #{item.rank_left}
                            </span>
                            {item.similarity_left.toFixed(4)}
                          </td>
                          <td className="px-3 py-2 font-mono text-[var(--text)]">
                            <span className="mr-2 rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                              #{item.rank_right}
                            </span>
                            {item.similarity_right.toFixed(4)}
                          </td>
                          <td className="py-2 pl-3 text-right font-mono text-[var(--text-muted)]">
                            {item.score_diff.toFixed(4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Side-by-Side Model Cards */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <InspectorSideCard
              sideLabel="Kiri"
              queryWord={result.word}
              side={result.left}
              oppositeRankMap={sharedWordRankRight}
              sharedVerseRefs={sharedVerseRefSet}
              onInspectWord={handleInspectWord}
              onOpenGrid={() => {
                if (!result.left.vector) return;
                setGridModal({
                  title: `Vektor "${result.word}" — ${result.left.model_name}`,
                  subtitle: `${result.left.vector.dimensions} dimensi · L2 norm ${result.left.vector.magnitude.toFixed(4)}`,
                  vector: result.left.vector,
                  filename: `vector_${result.word}_${result.left.model_id}.json`,
                });
              }}
            />
            <InspectorSideCard
              sideLabel="Kanan"
              queryWord={result.word}
              side={result.right}
              oppositeRankMap={sharedWordRankLeft}
              sharedVerseRefs={sharedVerseRefSet}
              onInspectWord={handleInspectWord}
              onOpenGrid={() => {
                if (!result.right.vector) return;
                setGridModal({
                  title: `Vektor "${result.word}" — ${result.right.model_name}`,
                  subtitle: `${result.right.vector.dimensions} dimensi · L2 norm ${result.right.vector.magnitude.toFixed(4)}`,
                  vector: result.right.vector,
                  filename: `vector_${result.word}_${result.right.model_id}.json`,
                });
              }}
            />
          </div>
        </div>
      )}

      <VectorGridModal
        open={gridModal !== null}
        onClose={() => setGridModal(null)}
        title={gridModal?.title || ""}
        subtitle={gridModal?.subtitle}
        vector={gridModal?.vector || null}
        filename={gridModal?.filename}
      />
    </div>
  );
}

interface InspectorSideCardProps {
  sideLabel: "Kiri" | "Kanan";
  queryWord: string;
  side: ModelInspectSide;
  oppositeRankMap: Map<string, number>;
  sharedVerseRefs: Set<string>;
  onInspectWord: (word: string) => void;
  onOpenGrid: () => void;
}

function InspectorSideCard({
  sideLabel,
  queryWord,
  side,
  oppositeRankMap,
  sharedVerseRefs,
  onInspectWord,
  onOpenGrid,
}: InspectorSideCardProps) {
  const matchBadge = MATCH_BADGE[side.match_type];

  return (
    <Card className="flex flex-col">
      <CardHeader className="space-y-2 border-b border-[var(--border)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="slate">{sideLabel}</Badge>
            <h2 className="text-base font-bold text-[var(--text)]">
              {side.model_name}
            </h2>
          </div>
          <Badge variant={matchBadge.variant}>{matchBadge.label}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <Badge variant="slate">
            {SOURCE_LABEL[side.source] || side.source}
          </Badge>
          <span>Kosakata: {formatNumber(side.vocab_size)}</span>
          {side.stats && (
            <span className="font-mono">· {side.stats.dimension}D</span>
          )}
        </div>
      </CardHeader>

      <CardContent className="flex-1 space-y-5 pt-5">
        {!side.found ? (
          <Alert
            variant="info"
            title="Kata tidak ditemukan pada model ini"
            className="border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <p className="text-xs">
              {side.oov_reason ||
                `Kata "${queryWord}" berada di luar kosakata ${side.model_name}.`}
            </p>
          </Alert>
        ) : (
          <>
            {/* Vector Stats Grid */}
            {side.stats && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Informasi &amp; Statistik Vektor
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <StatBox label="Dimensi" value={`${side.stats.dimension}`} />
                  <StatBox
                    label="L2 Norm"
                    value={side.stats.l2_norm.toFixed(4)}
                  />
                  <StatBox
                    label="Min / Max"
                    value={`${side.stats.min_val.toFixed(3)} / ${side.stats.max_val.toFixed(3)}`}
                  />
                  <StatBox
                    label="Mean"
                    value={side.stats.mean_val.toFixed(5)}
                  />
                  <StatBox
                    label="Std Dev"
                    value={side.stats.std_val.toFixed(4)}
                  />
                  <StatBox
                    label="Pos / Neg / ~0"
                    value={`${side.stats.positive_count} / ${side.stats.negative_count} / ${side.stats.near_zero_count}`}
                  />
                </div>

                {side.view_segments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {side.view_segments.map((seg) => (
                      <Badge
                        key={seg.model_id}
                        variant={seg.found ? "emerald" : "amber"}
                      >
                        {seg.label} {seg.dimension}D
                        {seg.found ? "" : " (OOV)"}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Vector Heatmap */}
            {side.vector && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Visualisasi Vektor (Heatmap)
                  </h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onOpenGrid}
                    className="h-7 px-2.5 text-[11px]"
                  >
                    <Expand className="h-3 w-3" />
                    Inspeksi Penuh (Grid)
                  </Button>
                </div>
                <VectorHeatmapSvg
                  values={side.vector.values_full}
                  viewSegments={side.view_segments}
                  title={`Heatmap ${side.model_name}`}
                />
              </div>
            )}

            {/* Similar Words */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Kata-kata Serupa (Top {side.similar_words.length})
              </h3>
              {side.similar_words.length === 0 ? (
                <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
                  Tidak ada kata serupa ditemukan.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th className="w-8 py-2 pl-3 font-semibold">#</th>
                        <th className="px-2 py-2 font-semibold">Kata</th>
                        <th className="w-32 px-2 py-2 font-semibold">
                          Visual Skor
                        </th>
                        <th className="py-2 pr-3 text-right font-semibold">
                          Cosine
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {side.similar_words.map((item, idx) => {
                        const oppRank = oppositeRankMap.get(item.word);
                        const barPct = Math.max(
                          2,
                          Math.min(100, Math.round(item.similarity * 100))
                        );
                        return (
                          <tr
                            key={`${item.word}-${idx}`}
                            className="hover:bg-[var(--surface-muted)]/60"
                          >
                            <td className="py-2 pl-3 font-mono text-[11px] text-[var(--text-muted)]">
                              {idx + 1}
                            </td>
                            <td className="px-2 py-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onInspectWord(item.word)}
                                  className="font-semibold text-[var(--text)] hover:text-[var(--primary)] hover:underline cursor-pointer"
                                >
                                  {item.word}
                                </button>
                                {oppRank !== undefined && (
                                  <span className="rounded bg-[var(--primary-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--primary)]">
                                    Irisan (#{oppRank})
                                  </span>
                                )}
                                {side.model_id === "multiview" &&
                                  item.source_models.map((src) => (
                                    <span
                                      key={src}
                                      className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1 py-0.2 text-[9px] font-semibold text-[var(--text-muted)]"
                                    >
                                      {MODEL_SHORT_CODES[src] || src}
                                    </span>
                                  ))}
                              </div>
                            </td>
                            <td className="px-2 py-2">
                              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                                <div
                                  className="h-full rounded-full bg-[var(--primary)]"
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-2 pr-3 text-right font-mono font-medium text-[var(--text)]">
                              {item.similarity.toFixed(4)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Top Verses */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Ayat Terdekat (Top {side.top_verses.length})
                </h3>
              </div>
              {side.top_verses.length === 0 ? (
                <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
                  Tidak ada ayat terdekat ditemukan.
                </p>
              ) : (
                <div className="space-y-2">
                  {side.top_verses.map((v) => {
                    const isShared = sharedVerseRefs.has(v.ref);
                    return (
                      <div
                        key={v.ref}
                        className={cn(
                          "rounded-xl border p-3 text-xs transition-colors",
                          isShared
                            ? "border-[var(--primary)]/50 bg-[var(--primary-soft)]/35"
                            : "border-[var(--border)] bg-[var(--surface-muted)]/40"
                        )}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[var(--text)]">
                              QS. {v.surah_name_latin} ({v.ref})
                            </span>
                            {isShared && (
                              <Badge variant="emerald">Irisan</Badge>
                            )}
                          </div>
                          <span className="shrink-0 font-mono font-semibold text-[var(--primary)]">
                            {v.similarity.toFixed(4)}
                          </span>
                        </div>
                        <p className="line-clamp-2 leading-relaxed text-[var(--text-muted)]">
                          {v.translation_id}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-2">
      <p className="text-[10px] font-medium text-[var(--text-muted)]">{label}</p>
      <p className="mt-0.5 truncate font-mono text-xs font-semibold text-[var(--text)]">
        {value}
      </p>
    </div>
  );
}
