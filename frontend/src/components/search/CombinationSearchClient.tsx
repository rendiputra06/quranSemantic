"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileJson,
  Layers,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { SemanticVerseCard } from "@/components/search/SemanticVerseCard";
import { VerseDetailDrawer } from "@/components/search/VerseDetailDrawer";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  ComboType,
  CombinationSearchResponse,
  PublicSearchDefaults,
  SurahSummary,
} from "@/lib/types/api";
import { cn, formatNumber } from "@/lib/utils";

const COMBO_OPTIONS: Array<{
  id: ComboType;
  label: string;
  modelA: string;
  modelB: string;
}> = [
  {
    id: "w2v_ft",
    label: "Word2Vec + FastText",
    modelA: "Word2Vec",
    modelB: "FastText",
  },
  {
    id: "w2v_glove",
    label: "Word2Vec + GloVe",
    modelA: "Word2Vec",
    modelB: "GloVe",
  },
  {
    id: "ft_glove",
    label: "FastText + GloVe",
    modelA: "FastText",
    modelB: "GloVe",
  },
  {
    id: "multiview3",
    label: "Multi-View (3 Model)",
    modelA: "Word2Vec",
    modelB: "FastText",
  },
];

const QUICK_QUERIES = [
  "ibadah",
  "shalat",
  "puasa",
  "zakat",
  "haji",
  "kesabaran",
];

function parseRef(ref: string): { surah: number; verse: number } | null {
  const match = ref.match(/(\d+):(\d+)/);
  if (!match) return null;
  return { surah: Number(match[1]), verse: Number(match[2]) };
}

export function CombinationSearchClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [query, setQuery] = useState("");
  const [combo, setCombo] = useState<ComboType>("w2v_ft");
  const [threshold, setThreshold] = useState(0.35);
  const [useAdaptive, setUseAdaptive] = useState(false);
  const [surahFilter, setSurahFilter] = useState("");
  const [pageSize, setPageSize] = useState(20);
  const [maxPageSize, setMaxPageSize] = useState(50);

  // Advanced settings
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [requireBoth, setRequireBoth] = useState(true);
  const [useVotingFilter, setUseVotingFilter] = useState(true);
  const [votingBonus, setVotingBonus] = useState(0.05);
  const [weightA, setWeightA] = useState(1.0);
  const [weightB, setWeightB] = useState(1.0);
  const [w2vWeight, setW2vWeight] = useState(1.0);
  const [ftWeight, setFtWeight] = useState(1.0);
  const [gloveWeight, setGloveWeight] = useState(1.0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CombinationSearchResponse | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<{
    surah: number;
    verse: number;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<SurahSummary[]>("/quran/surahs").catch(() => null),
      apiFetch<PublicSearchDefaults>("/search/defaults").catch(() => null),
    ]).then(([sRes, dRes]) => {
      if (sRes) setSurahs(sRes.data);
      if (dRes) {
        const d = dRes.data;
        setMaxPageSize(d.max_page_size);
        setPageSize(Math.min(d.default_page_size, d.max_page_size));
        setUseAdaptive(d.use_adaptive_threshold);
        setThreshold(d.threshold_multiview);
        if (!searchParams.get("combo")) setCombo(d.combo_default);
        setW2vWeight(d.combo_weight_w2v);
        setFtWeight(d.combo_weight_ft);
        setGloveWeight(d.combo_weight_glove);
        setVotingBonus(d.combo_voting_bonus);
        setRequireBoth(d.combo_require_both);
        setUseVotingFilter(d.combo_use_voting_filter);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSearch = useCallback(
    async (opts: {
      q: string;
      comboType: ComboType;
      page: number;
      syncUrl?: boolean;
    }) => {
      const cleaned = opts.q.trim();
      if (!cleaned) {
        setError("Masukkan kata kunci pencarian terlebih dahulu.");
        return;
      }

      setLoading(true);
      setError(null);

      if (opts.syncUrl) {
        const params = new URLSearchParams();
        params.set("q", cleaned);
        params.set("combo", opts.comboType);
        if (surahFilter) params.set("surah", surahFilter);
        router.replace(`/search/combination?${params.toString()}`, {
          scroll: false,
        });
      }

      try {
        const res = await apiFetch<CombinationSearchResponse>(
          "/search/combination",
          {
            method: "POST",
            body: JSON.stringify({
              query: cleaned,
              combo: opts.comboType,
              threshold: useAdaptive ? null : threshold,
              require_both: requireBoth,
              use_voting_filter: useVotingFilter,
              voting_bonus: votingBonus,
              weight_a: weightA,
              weight_b: weightB,
              w2v_weight: w2vWeight,
              ft_weight: ftWeight,
              glove_weight: gloveWeight,
              surah_number: surahFilter ? Number(surahFilter) : null,
              page: opts.page,
              page_size: pageSize,
            }),
          }
        );
        setResult(res.data);
      } catch (err) {
        setResult(null);
        setError(
          err instanceof ApiError
            ? err.message
            : "Terjadi kesalahan saat menjalankan pencarian kombinasi."
        );
      } finally {
        setLoading(false);
      }
    },
    [
      ftWeight,
      gloveWeight,
      pageSize,
      requireBoth,
      router,
      surahFilter,
      threshold,
      useAdaptive,
      useVotingFilter,
      votingBonus,
      w2vWeight,
      weightA,
      weightB,
    ]
  );

  useEffect(() => {
    const initialQ = searchParams.get("q");
    const initialCombo = searchParams.get("combo") as ComboType | null;
    if (!initialQ) return;

    const validCombo: ComboType =
      initialCombo &&
      ["w2v_ft", "w2v_glove", "ft_glove", "multiview3"].includes(initialCombo)
        ? initialCombo
        : "w2v_ft";

    setQuery(initialQ);
    setCombo(validCombo);
    runSearch({ q: initialQ, comboType: validCombo, page: 1, syncUrl: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch({ q: query, comboType: combo, page: 1, syncUrl: true });
  }

  function handleExportCsv() {
    if (!result) return;
    exportResultsAsCsv(
      `kombinasi_${result.combo}_${result.query}.csv`,
      [
        "Peringkat",
        "Referensi",
        "Surah",
        "Ayat",
        "Skor Gabungan",
        "Jumlah Model",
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
        item.model_count,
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
    exportResultsAsJson(`kombinasi_${result.combo}_${result.query}.json`, result);
  }

  const activeCombo = COMBO_OPTIONS.find((c) => c.id === combo) || COMBO_OPTIONS[0];
  const isMultiView3 = combo === "multiview3";

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div className="mb-5">
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-[var(--text)]">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
              <Layers className="h-5 w-5" />
            </span>
            Pencarian Kombinasi Model
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Bandingkan dan gabungkan skor dua atau tiga model embedding dengan
            bobot kustom, voting bonus, dan ringkasan irisan hasil per model.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Masukkan kata kunci... (mis. ibadah, shalat, puasa)"
                className="h-12 pl-11 pr-10 text-base"
                aria-label="Kata kunci kombinasi model"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setResult(null);
                    setError(null);
                    router.replace("/search/combination", { scroll: false });
                  }}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
                  aria-label="Hapus query"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button type="submit" size="lg" disabled={loading} className="sm:px-8">
              <Layers className="h-4 w-4" />
              {loading ? "Menggabungkan..." : "Cari Kombinasi"}
            </Button>
          </div>

          {/* Combination selector pills */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {COMBO_OPTIONS.map((opt) => {
              const active = combo === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCombo(opt.id)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer",
                    active
                      ? "border-[var(--primary)] bg-[var(--primary)] text-white shadow-xs"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-emerald-300 hover:text-[var(--text)]"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-muted)] cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--primary)]" />
              Pengaturan Lanjutan
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  advancedOpen && "rotate-180"
                )}
              />
            </button>
          </div>

          {/* Quick queries */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Cepat:</span>
            {QUICK_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  setQuery(q);
                  runSearch({ q, comboType: combo, page: 1, syncUrl: true });
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Collapsible Advanced Panel */}
          {advancedOpen && (
            <div className="mt-4 space-y-4 border-t border-[var(--border)] pt-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="combo-threshold"
                      className="font-medium text-[var(--text-muted)]"
                    >
                      Threshold Skor
                    </label>
                    <span className="font-semibold text-[var(--text)]">
                      {useAdaptive ? "Adaptif (P75)" : threshold.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="combo-threshold"
                    type="range"
                    min={0.1}
                    max={0.85}
                    step={0.05}
                    disabled={useAdaptive}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer accent-emerald-600 disabled:opacity-40"
                  />
                  <label className="mt-1.5 flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useAdaptive}
                      onChange={(e) => setUseAdaptive(e.target.checked)}
                      className="rounded accent-emerald-600"
                    />
                    Threshold adaptif
                  </label>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="combo-bonus"
                      className="font-medium text-[var(--text-muted)]"
                    >
                      Voting Bonus
                    </label>
                    <span className="font-semibold text-[var(--text)]">
                      +{votingBonus.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="combo-bonus"
                    type="range"
                    min={0}
                    max={0.2}
                    step={0.01}
                    value={votingBonus}
                    onChange={(e) => setVotingBonus(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer accent-emerald-600"
                  />
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Bonus jika ayat ditemukan ≥2 model.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="combo-surah"
                    className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Filter Surah
                  </label>
                  <Select
                    id="combo-surah"
                    value={surahFilter}
                    onChange={(e) => setSurahFilter(e.target.value)}
                  >
                    <option value="">Semua Surah (114)</option>
                    {surahs.map((s) => (
                      <option key={s.surah_number} value={String(s.surah_number)}>
                        {s.surah_number}. {s.name_latin}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label
                    htmlFor="combo-pagesize"
                    className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                  >
                    Hasil per Halaman
                  </label>
                  <Select
                    id="combo-pagesize"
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
              </div>

              {isMultiView3 ? (
                <div className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useVotingFilter}
                      onChange={(e) => setUseVotingFilter(e.target.checked)}
                      className="rounded accent-emerald-600"
                    />
                    Filter ayat muncul ≥2 model
                  </label>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Bobot Word2Vec</span>
                      <span className="font-semibold">{w2vWeight.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={w2vWeight}
                      onChange={(e) => setW2vWeight(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-emerald-600"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Bobot FastText</span>
                      <span className="font-semibold">{ftWeight.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={ftWeight}
                      onChange={(e) => setFtWeight(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-emerald-600"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Bobot GloVe</span>
                      <span className="font-semibold">{gloveWeight.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={gloveWeight}
                      onChange={(e) => setGloveWeight(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-emerald-600"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireBoth}
                      onChange={(e) => setRequireBoth(e.target.checked)}
                      className="rounded accent-emerald-600"
                    />
                    Hanya irisan (muncul di kedua model)
                  </label>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">
                        Bobot {activeCombo.modelA}
                      </span>
                      <span className="font-semibold">{weightA.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={weightA}
                      onChange={(e) => setWeightA(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-emerald-600"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-[var(--text-muted)]">
                        Bobot {activeCombo.modelB}
                      </span>
                      <span className="font-semibold">{weightB.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={weightB}
                      onChange={(e) => setWeightB(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-emerald-600"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      </section>

      {error && (
        <Alert variant="error" title="Gagal menggabungkan model">
          {error}
        </Alert>
      )}

      {loading && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
          <Skeleton className="h-44 w-full" />
        </div>
      )}

      {!loading && result && (
        <section className="space-y-5">
          {/* Per-Model Summaries */}
          <div
            className={cn(
              "grid gap-4",
              result.model_summaries.length === 3
                ? "md:grid-cols-3"
                : "md:grid-cols-2"
            )}
          >
            {result.model_summaries.map((summary) => (
              <div
                key={summary.model_id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--primary)]">
                      {summary.model_name}
                    </p>
                    <p className="mt-1 text-2xl font-bold text-[var(--text)]">
                      {formatNumber(summary.total_hits)}{" "}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        ayat
                      </span>
                    </p>
                  </div>
                  <Badge variant="teal">
                    Rata-rata {(summary.avg_score * 100).toFixed(1)}%
                  </Badge>
                </div>
                {summary.top_refs.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {summary.top_refs.map((ref) => {
                      const parsed = parseRef(ref);
                      return (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => parsed && setDrawerTarget(parsed)}
                          className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
                        >
                          {ref}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Combined Results Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 text-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-[var(--text)]">
                Hasil{" "}
                <strong className="font-semibold">{result.combo_label}</strong>:{" "}
                <strong className="font-semibold text-[var(--primary)]">
                  {formatNumber(result.total)}
                </strong>{" "}
                ayat
              </p>
              <Badge variant="emerald">
                Irisan ≥2 model: {formatNumber(result.overlap_count)}
              </Badge>
              <span className="text-xs text-[var(--text-muted)]">
                (threshold: {result.effective_threshold.toFixed(2)})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 pr-2 text-xs text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5" />
                {result.duration_ms.toFixed(2)} ms
              </span>
              {result.items.length > 0 && (
                <>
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
                </>
              )}
            </div>
          </div>

          {result.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center">
              <Layers className="mx-auto h-10 w-10 text-[var(--text-muted)] opacity-50" />
              <h2 className="mt-4 text-base font-semibold text-[var(--text)]">
                Tidak ada ayat yang memenuhi filter kombinasi
              </h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Buka &ldquo;Pengaturan Lanjutan&rdquo; lalu nonaktifkan filter
                irisan atau turunkan threshold skor.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {result.items.map((hit) => (
                <SemanticVerseCard
                  key={hit.id}
                  hit={hit}
                  arabicSize="md"
                  showDetails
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
                    comboType: result.combo,
                    page: result.page - 1,
                    syncUrl: false,
                  })
                }
              >
                <ChevronLeft className="h-4 w-4" />
                Sebelumnya
              </Button>
              <span className="px-3 text-xs font-medium text-[var(--text-muted)]">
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
                    comboType: result.combo,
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

