"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Expand,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { VectorGridModal } from "@/components/playground/VectorGridModal";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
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
import { formatNumber } from "@/lib/utils";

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

  // Debounce search filter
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
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[var(--primary)]" />
                <h1 className="text-base font-bold text-[var(--text)]">
                  Vector Explorer
                </h1>
              </div>
              {data && <Badge variant="emerald">{data.dimension}d</Badge>}
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label
                  htmlFor="ve-model"
                  className="mb-1 block text-xs font-medium text-[var(--text)]"
                >
                  Model Embedding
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
                  <option value="fasttext">FastText (Subword)</option>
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
                  className="block text-xs font-medium text-[var(--text)]"
                >
                  Cocokkan Kata (Urutkan 6.236 Ayat)
                </label>
                <div className="flex gap-2">
                  <Input
                    id="ve-word"
                    value={matchInput}
                    onChange={(e) => setMatchInput(e.target.value)}
                    placeholder="mis. sabar, shalat, rahmat..."
                  />
                  <Button type="submit" size="md">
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
                    Bersihkan Pencocokan
                  </Button>
                )}
              </form>
            </CardContent>
          </Card>

          {data?.word_vector && (
            <Card>
              <CardHeader>
                <h2 className="text-xs font-semibold text-[var(--text)]">
                  Vektor Kata: &ldquo;{data.match_word}&rdquo;
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setWordModalVector({
                      title: `Vektor Kata "${data.match_word}" (${data.model})`,
                      vector: data.word_vector!,
                    })
                  }
                >
                  <Expand className="h-3 w-3" />
                  {data.word_vector.dimensions}D
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-center text-xs">
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
                    <p className="text-[10px] text-[var(--text-muted)]">Dimensi</p>
                    <p className="font-bold text-[var(--text)]">
                      {data.word_vector.dimensions}d
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
                    <p className="text-[10px] text-[var(--text-muted)]">Magnitude</p>
                    <p className="font-bold text-[var(--primary)]">
                      {data.word_vector.magnitude.toFixed(4)}
                    </p>
                  </div>
                </div>
                <p className="break-all rounded-lg bg-slate-950 p-2.5 font-mono text-[10px] text-amber-300">
                  [ {data.word_vector.values_preview.map((v) => v.toFixed(4)).join(", ")}, ... ]
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Table */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Database Vektor Ayat
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {data
                  ? `${formatNumber(data.total_verses)} ayat · Model ${data.model.toUpperCase()}`
                  : "Memuat..."}
              </p>
            </div>
            <div className="w-full sm:w-60">
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Saring surah / teks / 2:255..."
                aria-label="Saring ayat"
              />
            </div>
          </CardHeader>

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
          ) : data && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Ayat</th>
                      <th className="px-4 py-3 font-medium">Terjemahan</th>
                      {matchWord && (
                        <th className="px-4 py-3 font-medium">Skor</th>
                      )}
                      <th className="px-4 py-3 font-medium">Preview Vektor (10d)</th>
                      <th className="px-4 py-3 text-right font-medium">Aksi</th>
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
                        <tr key={row.id} className="hover:bg-[var(--surface-muted)]/30">
                          <td className="whitespace-nowrap px-4 py-3">
                            <p className="font-semibold text-[var(--primary)]">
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
                                  <span className="font-semibold text-[var(--text)]">
                                    {(row.similarity * 100).toFixed(1)}%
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
                            [{row.vector_preview.slice(0, 4).map((v) => v.toFixed(3)).join(", ")}, ...]
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openDetail(row)}
                            >
                              <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" />
                              Inspeksi
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-3 text-xs text-[var(--text-muted)]">
                <span>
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
          )}
        </Card>
      </div>

      {/* Dot-Product Inspection Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          detail
            ? `Inspeksi Vektor & Dot Product — QS. ${detail.surah_name_latin} (${detail.ref})`
            : "Memuat detail vektor..."
        }
        description={
          detail
            ? `Model ${detail.model.toUpperCase()} · ${detail.verse_vector.dimensions} dimensi`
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
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <p className="font-arabic text-right text-xl leading-[2.3] text-[var(--text)]">
                {detail.arabic_text}
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                {detail.translation_id}
              </p>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-[var(--text)]">
                Token Ayat (Valid vs OOV)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {detail.token_details.map((td, idx) => (
                  <Badge
                    key={`${td.token}-${idx}`}
                    variant={td.is_oov ? "red" : "emerald"}
                  >
                    {td.token}
                    {td.is_oov ? " (OOV)" : ""}
                  </Badge>
                ))}
              </div>
            </div>

            {detail.cosine_similarity !== null && detail.word_vector && (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--primary)]">
                      Cosine Similarity (&ldquo;{detail.match_word}&rdquo; × {detail.ref})
                    </p>
                    <p className="font-mono text-2xl font-bold text-[var(--text)]">
                      {detail.cosine_similarity.toFixed(6)}{" "}
                      <span className="text-sm font-medium text-[var(--primary)]">
                        ({(detail.cosine_similarity * 100).toFixed(2)}%)
                      </span>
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
                    Top-8 Dimensi Penyumbang Skor Tertinggi (qᵢ × vᵢ)
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-1.5">Dim</th>
                          <th className="px-3 py-1.5 text-right">Kata (qᵢ)</th>
                          <th className="px-3 py-1.5 text-right">Ayat (vᵢ)</th>
                          <th className="px-3 py-1.5 text-right">Produk (qᵢ·vᵢ)</th>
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
                    title: `Vektor Ayat ${detail.ref} (${detail.model})`,
                    vector: detail.verse_vector,
                  })
                }
              >
                <Expand className="h-3.5 w-3.5" />
                Lihat Vektor Ayat {detail.verse_vector.dimensions}D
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

