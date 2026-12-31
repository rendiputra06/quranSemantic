"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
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
            : "Gagal menjalankan pencarian kombinasi."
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

  const activeCombo =
    COMBO_OPTIONS.find((c) => c.id === combo) || COMBO_OPTIONS[0];
  const isMultiView3 = combo === "multiview3";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
          Kombinasi Model
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Gabungkan skor dua atau tiga model dengan bobot dan filter irisan yang
          bisa diatur.
        </p>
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
              placeholder="Contoh: ibadah, shalat, puasa"
              className="h-11 pl-10 pr-9 text-sm sm:text-base"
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
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
                aria-label="Hapus kueri"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button type="submit" size="lg" disabled={loading} className="sm:px-7">
            {loading ? "Menggabungkan..." : "Cari"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {COMBO_OPTIONS.map((opt) => {
            const active = combo === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCombo(opt.id)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                    : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--primary)]/60 hover:text-[var(--text)]"
                )}
              >
                {opt.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setAdvancedOpen((prev) => !prev)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-muted)] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--primary)]" />
            Pengaturan lanjutan
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform",
                advancedOpen && "rotate-180"
              )}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-3 text-xs">
          <span className="mr-1 text-[var(--text-muted)]">Cepat:</span>
          {QUICK_QUERIES.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                setQuery(q);
                runSearch({ q, comboType: combo, page: 1, syncUrl: true });
              }}
              className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>

        {advancedOpen && (
          <div className="space-y-4 border-t border-[var(--border)] pt-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="combo-threshold"
                    className="font-medium text-[var(--text-muted)]"
                  >
                    Threshold skor
                  </label>
                  <span className="font-mono font-semibold text-[var(--text)]">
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
                  Mode adaptif
                </label>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="combo-bonus"
                    className="font-medium text-[var(--text-muted)]"
                  >
                    Voting bonus
                  </label>
                  <span className="font-mono font-semibold text-[var(--text)]">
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
                  Ditambahkan jika ayat muncul di ≥ 2 model.
                </p>
              </div>

              <div>
                <label
                  htmlFor="combo-surah"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Filter surah
                </label>
                <Select
                  id="combo-surah"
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
                  htmlFor="combo-pagesize"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Hasil per halaman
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
              <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useVotingFilter}
                    onChange={(e) => setUseVotingFilter(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  Hanya ayat muncul ≥ 2 model
                </label>
                <WeightSlider
                  label="Bobot Word2Vec"
                  value={w2vWeight}
                  onChange={setW2vWeight}
                />
                <WeightSlider
                  label="Bobot FastText"
                  value={ftWeight}
                  onChange={setFtWeight}
                />
                <WeightSlider
                  label="Bobot GloVe"
                  value={gloveWeight}
                  onChange={setGloveWeight}
                />
              </div>
            ) : (
              <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-3">
                <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireBoth}
                    onChange={(e) => setRequireBoth(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  Hanya irisan kedua model
                </label>
                <WeightSlider
                  label={`Bobot ${activeCombo.modelA}`}
                  value={weightA}
                  onChange={setWeightA}
                />
                <WeightSlider
                  label={`Bobot ${activeCombo.modelB}`}
                  value={weightB}
                  onChange={setWeightB}
                />
              </div>
            )}
          </div>
        )}
      </form>

      {error && (
        <Alert variant="error" title="Gagal menggabungkan model">
          {error}
        </Alert>
      )}

      {loading && (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      )}

      {!loading && result && (
        <section className="space-y-5">
          {/* Flat divided per-model summary strip */}
          <div
            className={cn(
              "grid divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] md:divide-x md:divide-y-0",
              result.model_summaries.length === 3
                ? "md:grid-cols-3"
                : "md:grid-cols-2"
            )}
          >
            {result.model_summaries.map((summary) => (
              <div key={summary.model_id} className="space-y-2.5 p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text)]">
                    {summary.model_name}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)]">
                    rata-rata {summary.avg_score.toFixed(4)}
                  </p>
                </div>
                <p className="font-mono text-xl font-bold text-[var(--primary)]">
                  {formatNumber(summary.total_hits)}{" "}
                  <span className="font-sans text-xs font-normal text-[var(--text-muted)]">
                    ayat
                  </span>
                </p>
                {summary.top_refs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {summary.top_refs.map((ref) => {
                      const parsed = parseRef(ref);
                      return (
                        <button
                          key={ref}
                          type="button"
                          onClick={() => parsed && setDrawerTarget(parsed)}
                          className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border)] py-3 text-xs">
            <p className="text-sm text-[var(--text)]">
              {formatNumber(result.total)} ayat · {result.combo_label} · irisan
              ≥ 2 model: {formatNumber(result.overlap_count)} · threshold{" "}
              {result.effective_threshold.toFixed(2)} ·{" "}
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {result.duration_ms.toFixed(1)} ms
              </span>
            </p>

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
                Tidak ada ayat yang lolos filter kombinasi
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Buka pengaturan lanjutan lalu matikan filter irisan atau
                turunkan threshold {result.effective_threshold.toFixed(2)}.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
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

function WeightSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-[var(--text-muted)]">{label}</span>
        <span className="font-mono font-semibold text-[var(--text)]">
          {value.toFixed(1)}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={2}
        step={0.1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-full cursor-pointer accent-emerald-600"
      />
    </div>
  );
}
