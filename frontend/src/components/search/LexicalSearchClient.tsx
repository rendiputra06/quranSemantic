"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Brain,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { VerseDetailDrawer } from "@/components/search/VerseDetailDrawer";
import {
  VerseResultCard,
  type ArabicSize,
} from "@/components/search/VerseResultCard";
import { apiFetch, ApiError } from "@/lib/api";
import type {
  LexicalSearchResponse,
  PublicSearchDefaults,
  SearchMode,
  SurahSummary,
} from "@/lib/types/api";
import { cn, formatNumber } from "@/lib/utils";

const SEARCH_MODES: Array<{
  id: SearchMode;
  label: string;
  hint: string;
}> = [
  {
    id: "all_words",
    label: "Semua Kata (AND)",
    hint: "Menemukan ayat yang mengandung seluruh kata kunci.",
  },
  {
    id: "any_word",
    label: "Salah Satu (OR)",
    hint: "Menemukan ayat yang mengandung salah satu kata kunci.",
  },
  {
    id: "exact_phrase",
    label: "Frasa Persis",
    hint: "Mencocokkan urutan frasa secara persis di terjemahan.",
  },
  {
    id: "regex",
    label: "Regex Aman",
    hint: "Pencarian ekspresi reguler (maks. 80 karakter, anti-ReDoS).",
  },
];

const EXAMPLE_QUERIES = [
  "sabar",
  "orang tua",
  "anak yatim",
  "ilmu",
  "rahmat",
];

export function LexicalSearchClient({
  basePath = "/",
  compactHero = false,
}: {
  basePath?: string;
  compactHero?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<SearchMode>("all_words");
  const [surahFilter, setSurahFilter] = useState<string>("");
  const [pageSize, setPageSize] = useState<number>(20);
  const [maxPageSize, setMaxPageSize] = useState<number>(50);
  const [arabicSize, setArabicSize] = useState<ArabicSize>("md");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LexicalSearchResponse | null>(null);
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
        setMaxPageSize(dRes.data.max_page_size);
        setPageSize(Math.min(dRes.data.default_page_size, dRes.data.max_page_size));
      }
    });
  }, []);

  const runSearch = useCallback(
    async (opts: {
      q: string;
      searchMode: SearchMode;
      surah: string;
      size: number;
      page: number;
      syncUrl?: boolean;
    }) => {
      const cleaned = opts.q.trim();
      if (!cleaned) {
        setError("Masukkan kata kunci atau frasa terlebih dahulu.");
        return;
      }

      setLoading(true);
      setError(null);

      if (opts.syncUrl) {
        const params = new URLSearchParams();
        params.set("q", cleaned);
        if (opts.searchMode !== "all_words") params.set("mode", opts.searchMode);
        if (opts.surah) params.set("surah", opts.surah);
        router.replace(`${basePath}?${params.toString()}`, { scroll: false });
      }

      try {
        const res = await apiFetch<LexicalSearchResponse>("/search/lexical", {
          method: "POST",
          body: JSON.stringify({
            query: cleaned,
            mode: opts.searchMode,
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
            : "Terjadi kesalahan saat melakukan pencarian."
        );
      } finally {
        setLoading(false);
      }
    },
    [basePath, router]
  );

  // Safely trigger initial search when `?q=` query param is present
  useEffect(() => {
    const initialQ = searchParams.get("q");
    const initialMode = searchParams.get("mode") as SearchMode | null;
    const initialSurah = searchParams.get("surah") || "";
    if (!initialQ) return;

    const validMode: SearchMode =
      initialMode &&
      ["all_words", "any_word", "exact_phrase", "regex"].includes(initialMode)
        ? initialMode
        : "all_words";

    setQuery(initialQ);
    setMode(validMode);
    setSurahFilter(initialSurah);
    runSearch({
      q: initialQ,
      searchMode: validMode,
      surah: initialSurah,
      size: 20,
      page: 1,
      syncUrl: false,
    });
    // Only run on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch({
      q: query,
      searchMode: mode,
      surah: surahFilter,
      size: pageSize,
      page: 1,
      syncUrl: true,
    });
  }

  function handleReset() {
    setQuery("");
    setMode("all_words");
    setSurahFilter("");
    setResult(null);
    setError(null);
    router.replace(basePath, { scroll: false });
  }

  const activeModeHint =
    SEARCH_MODES.find((m) => m.id === mode)?.hint || "";

  return (
    <div className={compactHero ? "space-y-6" : "mx-auto max-w-6xl px-4 pb-8 sm:px-6"}>
      {/* Hero Section */}
      <section
        className={cn(
          "relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm",
          compactHero ? "p-5 sm:p-6" : "geometric-pattern mt-6 px-6 py-10 sm:px-10 sm:py-12"
        )}
      >
        {compactHero ? (
          <div className="mb-5">
            <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-[var(--text)]">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                <Search className="h-5 w-5" />
              </span>
              Pencarian Leksikal
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Cari ayat berdasarkan kata kunci, frasa persis, atau regex aman dengan indeks SQLite FTS5.
            </p>
          </div>
        ) : (
          <div className="mx-auto mb-8 max-w-3xl text-center">
            <Badge variant="emerald" className="mb-4 px-3 py-1">
              <Sparkles className="h-3.5 w-3.5" />
              Versi 2 · SQLite FTS5, Semantik `.npz` &amp; Tafsir Kemenag
            </Badge>
            <h1 className="text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl lg:text-[2.6rem] lg:leading-[1.15]">
              Pencarian Al-Quran yang{" "}
              <span className="text-[var(--primary)]">Cepat &amp; Aman</span>
            </h1>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
              Telusuri 114 surah dan 6.236 ayat dengan mode leksikal, semantik
              multi-model, atau kombinasi model — lengkap dengan sorotan kata
              dan Tafsir Kemenag RI.
            </p>
          </div>
        )}
        <form
          onSubmit={handleSubmit}
          className={cn(
            "rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 p-4 backdrop-blur-sm sm:p-5",
            !compactHero && "mx-auto max-w-4xl shadow-sm"
          )}
        >
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  mode === "regex"
                    ? "Contoh: sabar\\s+dan\\s+salat"
                    : "Cari kata atau frasa... (mis. sabar, anak yatim)"
                }
                className="h-12 pl-11 pr-10 text-base"
                aria-label="Kata kunci pencarian ayat Al-Quran"
              />
              {query && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)] cursor-pointer"
                  aria-label="Hapus kata kunci"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button type="submit" size="lg" disabled={loading} className="sm:px-8">
              <Search className="h-4 w-4" />
              {loading ? "Mencari..." : "Cari Ayat"}
            </Button>
          </div>

          {/* Search Mode Pills */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {SEARCH_MODES.map((item) => {
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer",
                    active
                      ? "border-[var(--primary)] bg-[var(--primary)] text-white shadow-xs"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-emerald-300 hover:text-[var(--text)]"
                  )}
                >
                  {item.label}
                </button>
              );
            })}
            <span className="ml-auto hidden text-xs text-[var(--text-muted)] lg:inline">
              {activeModeHint}
            </span>
          </div>
          <p className="mt-2 text-xs text-[var(--text-muted)] lg:hidden">
            {activeModeHint}
          </p>

          {/* Filters Row */}
          <div className="mt-4 grid gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="surah-filter"
                className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
              >
                Filter Surah
              </label>
              <Select
                id="surah-filter"
                value={surahFilter}
                onChange={(e) => setSurahFilter(e.target.value)}
              >
                <option value="">Semua Surah (114)</option>
                {surahs.map((s) => (
                  <option key={s.surah_number} value={String(s.surah_number)}>
                    {s.surah_number}. {s.name_latin} ({s.total_ayah} ayat)
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label
                htmlFor="page-size"
                className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
              >
                Hasil per Halaman
              </label>
              <Select
                id="page-size"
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
                Ukuran Huruf Arab
              </span>
              <div className="grid h-10 grid-cols-3 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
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
                        ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Example Chips */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Contoh cepat:</span>
            {EXAMPLE_QUERIES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuery(example);
                  setMode("all_words");
                  runSearch({
                    q: example,
                    searchMode: "all_words",
                    surah: surahFilter,
                    size: pageSize,
                    page: 1,
                    syncUrl: true,
                  });
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
              >
                {example}
              </button>
            ))}
          </div>
        </form>
      </section>

      {/* Error State */}
      {error && (
        <div className="mt-6">
          <Alert variant="error" title="Pencarian tidak dapat dijalankan">
            {error}
          </Alert>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="mt-8 space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      )}

      {/* Search Results */}
      {!loading && result && (
        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 text-sm">
            <p className="text-[var(--text)]">
              Ditemukan{" "}
              <strong className="font-semibold text-[var(--primary)]">
                {formatNumber(result.total)}
              </strong>{" "}
              ayat untuk{" "}
              <strong className="font-semibold">&ldquo;{result.query}&rdquo;</strong>
              {result.surah_filter && (
                <span className="text-[var(--text-muted)]">
                  {" "}
                  (Surah {result.surah_filter})
                </span>
              )}
            </p>
            <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {result.duration_ms.toFixed(2)} ms
              </span>
              <span>
                Halaman {result.page} / {result.total_pages}
              </span>
            </div>
          </div>

          {result.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
              <Search className="mx-auto h-10 w-10 text-[var(--text-muted)] opacity-50" />
              <h2 className="mt-4 text-base font-semibold text-[var(--text)]">
                Tidak ada ayat yang cocok
              </h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Coba ganti mode pencarian ke &ldquo;Salah Satu (OR)&rdquo; atau
                gunakan kata kunci yang lebih umum.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {result.items.map((hit) => (
                <VerseResultCard
                  key={hit.id}
                  hit={hit}
                  matchedTerms={result.matched_terms}
                  regexPattern={result.regex_pattern}
                  arabicSize={arabicSize}
                  onOpenDetail={(surah, verse) =>
                    setDrawerTarget({ surah, verse })
                  }
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {result.total_pages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={result.page <= 1 || loading}
                onClick={() =>
                  runSearch({
                    q: result.query,
                    searchMode: result.mode,
                    surah: result.surah_filter ? String(result.surah_filter) : "",
                    size: result.page_size,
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
                    searchMode: result.mode,
                    surah: result.surah_filter ? String(result.surah_filter) : "",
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

      {/* Compact Roadmap Section (only on main landing page) */}
      {!compactHero && (
      <section className="mt-12">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Menu Pencarian Al-Quran
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Link
            href="/search/lexical"
            className="group rounded-2xl border border-emerald-200 bg-[var(--surface)] p-5 transition-all hover:border-[var(--primary)] hover:shadow-md dark:border-emerald-800/60"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <Badge variant="emerald">Aktif</Badge>
            </div>
            <h3 className="mt-4 flex items-center gap-1.5 font-semibold text-[var(--text)] group-hover:text-[var(--primary)]">
              Pencarian Leksikal
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
              Mode AND, OR, Frasa Persis, Regex aman anti-ReDoS, sorotan kata
              murni React, dan Tafsir Kemenag.
            </p>
          </Link>

          <Link
            href="/search/semantic"
            className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-all hover:border-[var(--primary)] hover:shadow-md"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300">
                <Brain className="h-5 w-5" />
              </span>
              <Badge variant="emerald">Aktif</Badge>
            </div>
            <h3 className="mt-4 flex items-center gap-1.5 font-semibold text-[var(--text)] group-hover:text-[var(--primary)]">
              Pencarian Semantik
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
              Word2Vec, FastText (sub-kata OOV), GloVe, dan Ensemble berbasis
              vektor `.npz` aman tanpa pickle.
            </p>
          </Link>

          <Link
            href="/search/combination"
            className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-all hover:border-[var(--primary)] hover:shadow-md"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
                <Layers className="h-5 w-5" />
              </span>
              <Badge variant="emerald">Aktif</Badge>
            </div>
            <h3 className="mt-4 flex items-center gap-1.5 font-semibold text-[var(--text)] group-hover:text-[var(--primary)]">
              Kombinasi Model
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
              Gabungkan 2 atau 3 model dengan bobot kustom, voting bonus,
              ringkasan per model, dan ekspor aman.
            </p>
          </Link>
        </div>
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

