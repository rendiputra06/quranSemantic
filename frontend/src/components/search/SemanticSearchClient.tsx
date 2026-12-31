"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  Search,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { SemanticVerseCard } from "@/components/search/SemanticVerseCard";
import type { ArabicSize } from "@/components/search/SemanticVerseCard";
import { VerseDetailDrawer } from "@/components/search/VerseDetailDrawer";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  PublicSearchDefaults,
  SemanticModelInfo,
  SemanticModelType,
  SemanticSearchResponse,
  SurahSummary,
} from "@/lib/types/api";
import { cn, formatNumber } from "@/lib/utils";

const CONCEPT_EXAMPLES = [
  "kesabaran menghadapi cobaan",
  "berbuat baik kepada orang tua",
  "menyayangi anak yatim",
  "ilmu pengetahuan",
  "keadilan dan kejujuran",
];

const MODEL_FALLBACKS: Array<{ id: SemanticModelType; label: string }> = [
  { id: "word2vec", label: "Word2Vec" },
  { id: "fasttext", label: "FastText" },
  { id: "glove", label: "GloVe" },
  { id: "multiview", label: "Multi-View (3 Model)" },
];

export function SemanticSearchClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [models, setModels] = useState<SemanticModelInfo[]>([]);
  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [defaults, setDefaults] = useState<PublicSearchDefaults | null>(null);
  const [thresholdTouched, setThresholdTouched] = useState(false);

  const [query, setQuery] = useState("");
  const [model, setModel] = useState<SemanticModelType>("word2vec");
  const [threshold, setThreshold] = useState(0.35);
  const [useAdaptive, setUseAdaptive] = useState(false);
  const [surahFilter, setSurahFilter] = useState("");
  const [pageSize, setPageSize] = useState(20);
  const [maxPageSize, setMaxPageSize] = useState(50);
  const [arabicSize, setArabicSize] = useState<ArabicSize>("md");
  const [showDetails, setShowDetails] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SemanticSearchResponse | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<{
    surah: number;
    verse: number;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<SemanticModelInfo[]>("/search/models").catch(() => null),
      apiFetch<SurahSummary[]>("/quran/surahs").catch(() => null),
      apiFetch<PublicSearchDefaults>("/search/defaults").catch(() => null),
    ]).then(([mRes, sRes, dRes]) => {
      if (mRes) setModels(mRes.data);
      if (sRes) setSurahs(sRes.data);
      if (dRes) {
        const d = dRes.data;
        setDefaults(d);
        setMaxPageSize(d.max_page_size);
        setPageSize(Math.min(d.default_page_size, d.max_page_size));
        setUseAdaptive(d.use_adaptive_threshold);
        const urlModel = searchParams.get("model") as SemanticModelType | null;
        const chosenModel: SemanticModelType =
          urlModel &&
          ["word2vec", "fasttext", "glove", "multiview"].includes(urlModel)
            ? urlModel
            : d.default_semantic_model;
        if (!urlModel) setModel(chosenModel);
        const thresMap: Record<SemanticModelType, number> = {
          word2vec: d.threshold_word2vec,
          fasttext: d.threshold_fasttext,
          glove: d.threshold_glove,
          multiview: d.threshold_multiview,
        };
        setThreshold(thresMap[chosenModel]);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSearch = useCallback(
    async (opts: {
      q: string;
      modelType: SemanticModelType;
      thres: number | null;
      surah: string;
      size: number;
      page: number;
      syncUrl?: boolean;
    }) => {
      const cleaned = opts.q.trim();
      if (!cleaned) {
        setError("Masukkan kata kunci atau konsep terlebih dahulu.");
        return;
      }

      setLoading(true);
      setError(null);

      if (opts.syncUrl) {
        const params = new URLSearchParams();
        params.set("q", cleaned);
        params.set("model", opts.modelType);
        if (opts.surah) params.set("surah", opts.surah);
        router.replace(`/search/semantic?${params.toString()}`, {
          scroll: false,
        });
      }

      try {
        const res = await apiFetch<SemanticSearchResponse>("/search/semantic", {
          method: "POST",
          body: JSON.stringify({
            query: cleaned,
            model: opts.modelType,
            threshold: opts.thres,
            surah_number: opts.surah ? Number(opts.surah) : null,
            page: opts.page,
            page_size: opts.size,
          }),
        });
        setResult(res.data);
      } catch (err) {
        setResult(null);
        setError(
          err instanceof ApiError
            ? err.message
            : "Gagal menjalankan pencarian semantik."
        );
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const initialQ = searchParams.get("q");
    const initialModel = searchParams.get("model") as SemanticModelType | null;
    const initialSurah = searchParams.get("surah") || "";
    if (!initialQ) return;

    const validModel: SemanticModelType =
      initialModel &&
      ["word2vec", "fasttext", "glove", "multiview"].includes(initialModel)
        ? initialModel
        : "word2vec";

    setQuery(initialQ);
    setModel(validModel);
    setSurahFilter(initialSurah);
    runSearch({
      q: initialQ,
      modelType: validModel,
      thres: 0.35,
      surah: initialSurah,
      size: 20,
      page: 1,
      syncUrl: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch({
      q: query,
      modelType: model,
      thres: useAdaptive ? null : threshold,
      surah: surahFilter,
      size: pageSize,
      page: 1,
      syncUrl: true,
    });
  }

  function handleExportCsv() {
    if (!result) return;
    exportResultsAsCsv(
      `semantik_${result.model}_${result.query}.csv`,
      [
        "Peringkat",
        "Referensi",
        "Surah",
        "Ayat",
        "Cosine",
        "Word2Vec",
        "FastText",
        "GloVe",
        "Teks Arab",
        "Terjemahan",
      ],
      result.items.map((item, idx) => [
        (result.page - 1) * result.page_size + idx + 1,
        `QS. ${item.surah_number}:${item.verse_number}`,
        item.surah_name_latin,
        item.verse_number,
        item.similarity.toFixed(4),
        item.individual_scores?.word2vec ?? "",
        item.individual_scores?.fasttext ?? "",
        item.individual_scores?.glove ?? "",
        item.arabic_text,
        item.translation_id,
      ])
    );
  }

  function handleExportJson() {
    if (!result) return;
    exportResultsAsJson(`semantik_${result.model}_${result.query}.json`, result);
  }

  const activeModelMeta = models.find((m) => m.id === model);
  const resultModelLabel =
    models.find((m) => m.id === result?.model)?.name ||
    MODEL_FALLBACKS.find((m) => m.id === result?.model)?.label ||
    result?.model ||
    "";

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Pencarian Semantik
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Cari ayat berdasarkan kemiripan makna pada 6.236 terjemahan Al-Quran.
          </p>
        </div>
        {activeModelMeta && (
          <p className="inline-flex items-center gap-2 font-mono text-xs text-[var(--text-muted)]">
            <span
              className={
                activeModelMeta.ready
                  ? "h-2 w-2 rounded-full bg-emerald-500"
                  : "h-2 w-2 rounded-full bg-red-500"
              }
            />
            {activeModelMeta.ready
              ? `${activeModelMeta.dimension}D · ${formatNumber(activeModelMeta.verse_count)} ayat`
              : "Model belum siap"}
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Contoh: kesabaran menghadapi cobaan"
              className="h-11 pl-10 pr-9 text-sm sm:text-base"
              aria-label="Konsep pencarian semantik"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setResult(null);
                  setError(null);
                  router.replace("/search/semantic", { scroll: false });
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
                aria-label="Hapus kueri"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button type="submit" size="lg" disabled={loading} className="sm:px-7">
            {loading ? "Mencari..." : "Cari"}
          </Button>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {(models.length > 0
              ? models.map((m) => ({ id: m.id, label: m.name, ready: m.ready }))
              : MODEL_FALLBACKS.map((m) => ({ ...m, ready: true }))
            ).map((item) => {
              const active = model === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setModel(item.id);
                    if (defaults && !thresholdTouched) {
                      const thresMap: Record<SemanticModelType, number> = {
                        word2vec: defaults.threshold_word2vec,
                        fasttext: defaults.threshold_fasttext,
                        glove: defaults.threshold_glove,
                        multiview: defaults.threshold_multiview,
                      };
                      setThreshold(thresMap[item.id]);
                    }
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                      : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--primary)]/60 hover:text-[var(--text)]"
                  )}
                >
                  <span>{item.label}</span>
                  {!item.ready && (
                    <span className="text-[10px] opacity-80">(offline)</span>
                  )}
                </button>
              );
            })}
          </div>
          {activeModelMeta && (
            <p className="text-xs text-[var(--text-muted)]">
              {activeModelMeta.description}
            </p>
          )}
        </div>

        <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label
                htmlFor="semantic-threshold"
                className="font-medium text-[var(--text-muted)]"
              >
                Threshold skor
              </label>
              <span className="font-mono font-semibold text-[var(--text)]">
                {useAdaptive ? "Adaptif (P75)" : threshold.toFixed(2)}
              </span>
            </div>
            <input
              id="semantic-threshold"
              type="range"
              min={0.1}
              max={0.85}
              step={0.05}
              disabled={useAdaptive}
              value={threshold}
              onChange={(e) => {
                setThresholdTouched(true);
                setThreshold(Number(e.target.value));
              }}
              className="h-2 w-full cursor-pointer accent-emerald-600 disabled:opacity-40"
            />
            <label className="mt-1.5 flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={useAdaptive}
                onChange={(e) => setUseAdaptive(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              Mode adaptif
            </label>
          </div>

          <div>
            <label
              htmlFor="semantic-surah"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Filter surah
            </label>
            <Select
              id="semantic-surah"
              value={surahFilter}
              onChange={(e) => setSurahFilter(e.target.value)}
            >
              <option value="">Semua surah (114)</option>
              {surahs.map((s) => (
                <option key={s.surah_number} value={String(s.surah_number)}>
                  {s.surah_number}. {s.name_latin}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label
              htmlFor="semantic-pagesize"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Hasil per halaman
            </label>
            <Select
              id="semantic-pagesize"
              value={String(pageSize)}
              onChange={(e) => setPageSize(Number(e.target.value))}
            >
              {[10, 20, 50]
                .filter((n) => n <= maxPageSize)
                .map((n) => (
                  <option key={n} value={String(n)}>
                    {n} ayat
                  </option>
                ))}
            </Select>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Ukuran teks Arab
            </span>
            <div className="grid h-10 grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1">
              {(
                [
                  { id: "sm", label: "Kecil" },
                  { id: "md", label: "Normal" },
                  { id: "lg", label: "Besar" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setArabicSize(opt.id)}
                  className={cn(
                    "rounded-lg text-xs font-medium transition-colors cursor-pointer",
                    arabicSize === opt.id
                      ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[var(--text-muted)]">Contoh:</span>
            {CONCEPT_EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuery(example);
                  runSearch({
                    q: example,
                    modelType: model,
                    thres: useAdaptive ? null : threshold,
                    surah: surahFilter,
                    size: pageSize,
                    page: 1,
                    syncUrl: true,
                  });
                }}
                className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
              >
                {example}
              </button>
            ))}
          </div>

          {model === "multiview" && (
            <label className="flex items-center gap-2 text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={showDetails}
                onChange={(e) => setShowDetails(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              Rincian skor per view
            </label>
          )}
        </div>
      </form>

      {error && (
        <Alert variant="error" title="Pencarian semantik gagal">
          {error}
        </Alert>
      )}

      {loading && (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      )}

      {!loading && result && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border)] py-3 text-xs">
            <div className="space-y-1">
              <p className="text-sm text-[var(--text)]">
                {formatNumber(result.total)} ayat · {resultModelLabel} ·
                threshold {result.effective_threshold.toFixed(2)}
                {result.adaptive_threshold ? " (adaptif)" : ""} ·{" "}
                <span className="font-mono text-xs text-[var(--text-muted)]">
                  {result.duration_ms.toFixed(1)} ms
                </span>
              </p>
              <p className="text-[var(--text-muted)]">
                Token: {result.tokens.join(", ") || "-"}
                {result.oov_tokens.length > 0 && (
                  <span className="ml-3 text-amber-700 dark:text-amber-400">
                    OOV: {result.oov_tokens.join(", ")}
                  </span>
                )}
              </p>
            </div>

            {result.items.length > 0 && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportCsv}
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportJson}
                >
                  <FileJson className="h-3.5 w-3.5" />
                  JSON
                </Button>
              </div>
            )}
          </div>

          {result.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center">
              <p className="text-sm font-medium text-[var(--text)]">
                Belum ada ayat di atas threshold {result.effective_threshold.toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Turunkan threshold, aktifkan mode adaptif, atau coba model
                FastText untuk variasi imbuhan.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {result.items.map((hit) => (
                <SemanticVerseCard
                  key={hit.id}
                  hit={hit}
                  arabicSize={arabicSize}
                  showDetails={result.model === "multiview" && showDetails}
                  onOpenDetail={(surah, verse) =>
                    setDrawerTarget({ surah, verse })
                  }
                />
              ))}
            </div>
          )}

          {result.total_pages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={result.page <= 1 || loading}
                onClick={() =>
                  runSearch({
                    q: result.query,
                    modelType: result.model,
                    thres: result.adaptive_threshold
                      ? null
                      : result.effective_threshold,
                    surah: result.surah_filter
                      ? String(result.surah_filter)
                      : "",
                    size: result.page_size,
                    page: result.page - 1,
                    syncUrl: false,
                  })
                }
              >
                <ChevronLeft className="h-4 w-4" />
                Sebelumnya
              </Button>
              <span className="px-3 font-mono text-xs text-[var(--text-muted)]">
                {result.page} / {result.total_pages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={result.page >= result.total_pages || loading}
                onClick={() =>
                  runSearch({
                    q: result.query,
                    modelType: result.model,
                    thres: result.adaptive_threshold
                      ? null
                      : result.effective_threshold,
                    surah: result.surah_filter
                      ? String(result.surah_filter)
                      : "",
                    size: result.page_size,
                    page: result.page + 1,
                    syncUrl: false,
                  })
                }
              >
                Berikutnya
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </section>
      )}

      <VerseDetailDrawer
        target={drawerTarget}
        onClose={() => setDrawerTarget(null)}
        onNavigate={(surah, verse) => setDrawerTarget({ surah, verse })}
      />
    </div>
  );
}
