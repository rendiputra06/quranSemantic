"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  Search,
  X,
} from "lucide-react";
import { VectorGridModal } from "@/components/playground/VectorGridModal";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsJson } from "@/lib/export";
import type {
  SemanticModelType,
  VectorDetailResponse,
  VectorExplorerItem,
  VectorExplorerResponse,
  VectorSummary,
} from "@/lib/types/api";
import { cn, formatNumber } from "@/lib/utils";

export function VectorExplorerClient() {
  const [model, setModel] = useState<SemanticModelType>("word2vec");
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [matchInput, setMatchInput] = useState("");
  const [matchWord, setMatchWord] = useState("");

  const [data, setData] = useState<VectorExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [wordModalVector, setWordModalVector] = useState<{
    title: string;
    vector: VectorSummary;
  } | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<VectorDetailResponse | null>(null);

  const loadVectors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        model,
        page: String(page),
        page_size: "20",
      });
      if (searchQuery) params.set("search", searchQuery);
      if (matchWord) params.set("match_word", matchWord);
      const res = await apiFetch<VectorExplorerResponse>(
        `/playground/vectors?${params.toString()}`
      );
      setData(res.data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memuat data vektor ayat."
      );
    } finally {
      setLoading(false);
    }
  }, [matchWord, model, page, searchQuery]);

  useEffect(() => {
    loadVectors();
  }, [loadVectors]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  async function openDetail(item: VectorExplorerItem) {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const params = new URLSearchParams({ model });
      if (matchWord) params.set("match_word", matchWord);
      const res = await apiFetch<VectorDetailResponse>(
        `/playground/vectors/${item.surah_number}/${item.verse_number}?${params.toString()}`
      );
      setDetail(res.data);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
          Vector Explorer
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Jelajahi vektor 6.236 ayat, urutkan dengan kata kueri, dan periksa dot
          product per dimensi.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-baseline justify-between border-b border-[var(--border)] pb-2.5">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Pengaturan
              </h2>
              {data && (
                <span className="font-mono text-xs text-[var(--primary)]">
                  {data.dimension}D
                </span>
              )}
            </div>

            <div>
              <label
                htmlFor="ve-model"
                className="mb-1 block text-xs text-[var(--text-muted)]"
              >
                Model embedding
              </label>
              <Select
                id="ve-model"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value as SemanticModelType);
                  setPage(1);
                }}
              >
                <option value="word2vec">Word2Vec</option>
                <option value="fasttext">FastText (sub-kata)</option>
                <option value="glove">GloVe</option>
                <option value="multiview">Multi-View (3 Model)</option>
              </Select>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setMatchWord(matchInput.trim());
                setPage(1);
              }}
              className="space-y-2"
            >
              <label
                htmlFor="ve-word"
                className="block text-xs text-[var(--text-muted)]"
              >
                Urutkan berdasarkan kemiripan kata
              </label>
              <div className="flex gap-2">
                <Input
                  id="ve-word"
                  value={matchInput}
                  onChange={(e) => setMatchInput(e.target.value)}
                  placeholder="mis. sabar, shalat, rahmat"
                />
                <Button type="submit" size="md" aria-label="Cocokkan kata">
                  <Search className="h-4 w-4" />
                </Button>
              </div>
              {matchWord && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setMatchInput("");
                    setMatchWord("");
                    setPage(1);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Hapus pencocokan
                </Button>
              )}
            </form>
          </section>

          {data?.word_vector && (
            <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[var(--text)]">
                  Vektor kata: &ldquo;{data.match_word}&rdquo;
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setWordModalVector({
                      title: `Vektor kata "${data.match_word}" (${data.model})`,
                      vector: data.word_vector!,
                    })
                  }
                >
                  <Expand className="h-3 w-3" />
                  {data.word_vector.dimensions}D
                </Button>
              </div>
              <div className="grid grid-cols-2 divide-x divide-[var(--border)] rounded-lg border border-[var(--border)] text-center text-xs">
                <div className="p-2">
                  <p className="text-[10px] text-[var(--text-muted)]">Dimensi</p>
                  <p className="font-mono font-semibold text-[var(--text)]">
                    {data.word_vector.dimensions}D
                  </p>
                </div>
                <div className="p-2">
                  <p className="text-[10px] text-[var(--text-muted)]">
                    Magnitude
                  </p>
                  <p className="font-mono font-semibold text-[var(--primary)]">
                    {data.word_vector.magnitude.toFixed(4)}
                  </p>
                </div>
              </div>
              <p className="break-all rounded-lg bg-slate-950 p-2.5 font-mono text-[10px] text-amber-300">
                [{" "}
                {data.word_vector.values_preview
                  .map((v) => v.toFixed(4))
                  .join(", ")}
                , ... ]
              </p>
            </section>
          )}
        </div>

        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Daftar vektor ayat
              </h2>
              <p className="font-mono text-xs text-[var(--text-muted)]">
                {data
                  ? `${formatNumber(data.total_verses)} ayat · ${data.model}`
                  : "Memuat..."}
              </p>
            </div>
            <div className="w-full sm:w-60">
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Saring surah, teks, atau 2:255"
                aria-label="Saring ayat"
              />
            </div>
          </div>

          {error && (
            <div className="p-4">
              <Alert variant="error">{error}</Alert>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            data && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Ayat</th>
                        <th className="px-4 py-2.5 font-semibold">
                          Terjemahan
                        </th>
                        {matchWord && (
                          <th className="px-4 py-2.5 font-semibold">Cosine</th>
                        )}
                        <th className="px-4 py-2.5 font-semibold">
                          Preview vektor
                        </th>
                        <th className="px-4 py-2.5 text-right font-semibold">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {data.items.length === 0 ? (
                        <tr>
                          <td
                            colSpan={matchWord ? 5 : 4}
                            className="px-4 py-10 text-center text-[var(--text-muted)]"
                          >
                            Tidak ada ayat yang cocok dengan filter.
                          </td>
                        </tr>
                      ) : (
                        data.items.map((row) => (
                          <tr
                            key={row.id}
                            className="hover:bg-[var(--surface-muted)]/40"
                          >
                            <td className="whitespace-nowrap px-4 py-3">
                              <p className="font-mono font-semibold text-[var(--primary)]">
                                {row.ref}
                              </p>
                              <p className="text-[11px] text-[var(--text-muted)]">
                                {row.surah_name_latin}
                              </p>
                            </td>
                            <td className="max-w-xs px-4 py-3">
                              <p className="line-clamp-2 text-[var(--text)]">
                                {row.translation_id}
                              </p>
                            </td>
                            {matchWord && (
                              <td className="whitespace-nowrap px-4 py-3">
                                {row.similarity !== null ? (
                                  <div className="w-24 space-y-1">
                                    <span className="font-mono font-semibold text-[var(--text)]">
                                      {row.similarity.toFixed(4)}
                                    </span>
                                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                                      <div
                                        className="h-full rounded-full bg-[var(--primary)]"
                                        style={{
                                          width: `${Math.max(0, Math.min(100, row.similarity * 100))}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  "-"
                                )}
                              </td>
                            )}
                            <td className="px-4 py-3 font-mono text-[10px] text-[var(--text-muted)]">
                              [
                              {row.vector_preview
                                .slice(0, 4)
                                .map((v) => v.toFixed(3))
                                .join(", ")}
                              , ...]
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => openDetail(row)}
                                className="font-medium text-[var(--primary)] hover:underline cursor-pointer"
                              >
                                Inspeksi
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-3 text-xs text-[var(--text-muted)]">
                  <span className="font-mono">
                    Halaman {data.page} / {data.total_pages}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= data.total_pages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </>
            )
          )}
        </section>
      </div>

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          detail
            ? `Inspeksi vektor: QS. ${detail.surah_name_latin} (${detail.ref})`
            : "Memuat detail vektor..."
        }
        description={
          detail
            ? `${detail.model} · ${detail.verse_vector.dimensions} dimensi`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {detailLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        ) : !detail ? (
          <Alert variant="error">Gagal memuat detail inspeksi vektor.</Alert>
        ) : (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
            <div className="space-y-1.5 border-b border-[var(--border)] pb-4">
              <p className="font-arabic text-right text-xl leading-[2.3] text-[var(--text)]">
                {detail.arabic_text}
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                {detail.translation_id}
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-[var(--text)]">
                Token ayat (valid vs OOV)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {detail.token_details.map((td, idx) => (
                  <span
                    key={`${td.token}-${idx}`}
                    className={cn(
                      "rounded border px-2 py-0.5 font-mono text-[11px]",
                      td.is_oov
                        ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300"
                        : "border-[var(--border)] bg-[var(--primary-soft)]/50 text-[var(--primary)]"
                    )}
                  >
                    {td.token}
                    {td.is_oov ? " (OOV)" : ""}
                  </span>
                ))}
              </div>
            </div>

            {detail.cosine_similarity !== null && detail.word_vector && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] border-l-2 border-l-[var(--primary)] bg-[var(--surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-[var(--text-muted)]">
                      Cosine similarity ({detail.match_word} × {detail.ref})
                    </p>
                    <p className="font-mono text-2xl font-bold text-[var(--primary)]">
                      {detail.cosine_similarity.toFixed(6)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      exportResultsAsJson(
                        `dot_product_${detail.match_word}_${detail.ref.replace(":", "_")}.json`,
                        detail
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh JSON
                  </Button>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--text)]">
                    8 dimensi penyumbang terbesar (qᵢ × vᵢ)
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-1.5">Dim</th>
                          <th className="px-3 py-1.5 text-right">Kata (qᵢ)</th>
                          <th className="px-3 py-1.5 text-right">Ayat (vᵢ)</th>
                          <th className="px-3 py-1.5 text-right">Produk</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {detail.top_contributions.map((c) => (
                          <tr key={c.dimension}>
                            <td className="px-3 py-1.5 text-[var(--text-muted)]">
                              d{c.dimension}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              {c.query_val.toFixed(5)}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              {c.verse_val.toFixed(5)}
                            </td>
                            <td
                              className={
                                c.product >= 0
                                  ? "px-3 py-1.5 text-right font-semibold text-emerald-600 dark:text-emerald-400"
                                  : "px-3 py-1.5 text-right font-semibold text-amber-600 dark:text-amber-400"
                              }
                            >
                              {c.product >= 0 ? "+" : ""}
                              {c.product.toFixed(6)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setWordModalVector({
                    title: `Vektor ayat ${detail.ref} (${detail.model})`,
                    vector: detail.verse_vector,
                  })
                }
              >
                <Expand className="h-3.5 w-3.5" />
                Lihat vektor {detail.verse_vector.dimensions}D
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <VectorGridModal
        open={Boolean(wordModalVector)}
        onClose={() => setWordModalVector(null)}
        title={wordModalVector?.title || "Vektor"}
        vector={wordModalVector?.vector || null}
        filename={`vector_explorer_${model}.json`}
      />
    </div>
  );
}
