"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Loader2, Play, Plus, RotateCcw, Search, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsJson, exportTextFile } from "@/lib/export";
import type { StopwordsConfigOut, TokenizePreviewResponse } from "@/lib/types/api";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";

const VALID_WORD_RE = /^[a-z]{2,40}$/;

const SAMPLE_TEXTS = [
  "Wahai orang-orang yang beriman! Mohonlah pertolongan kepada Allah dengan sabar dan salat.",
  "Sesungguhnya Allah beserta orang-orang yang sabar dan bertakwa.",
  "Dan dirikanlah shalat, tunaikanlah zakat, dan rukulah beserta orang yang ruku.",
];

export default function AdminStopwordsPage() {
  const { toast } = useToast();

  const [saved, setSaved] = useState<StopwordsConfigOut | null>(null);
  const [draftWords, setDraftWords] = useState<string[]>([]);
  const [draftKeepOrang, setDraftKeepOrang] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addInput, setAddInput] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState("");

  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [previewText, setPreviewText] = useState(SAMPLE_TEXTS[0]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<TokenizePreviewResponse | null>(
    null
  );

  const runPreview = useCallback(
    async (text: string, customWords: string[], keepOrang: boolean) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setPreviewLoading(true);
      try {
        const res = await apiFetch<TokenizePreviewResponse>(
          "/admin/stopwords/preview",
          {
            method: "POST",
            body: JSON.stringify({
              text: cleaned,
              use_custom_words: customWords,
              keep_orang: keepOrang,
            }),
          }
        );
        setPreviewData(res.data);
      } catch (err) {
        toast(
          err instanceof ApiError
            ? err.message
            : "Gagal menjalankan pratinjau tokenisasi.",
          "error"
        );
      } finally {
        setPreviewLoading(false);
      }
    },
    [toast]
  );

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StopwordsConfigOut>("/admin/stopwords");
      setSaved(res.data);
      setDraftWords(res.data.words);
      setDraftKeepOrang(res.data.keep_orang);
      await runPreview(SAMPLE_TEXTS[0], res.data.words, res.data.keep_orang);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat konfigurasi stopwords."
      );
    } finally {
      setLoading(false);
    }
  }, [runPreview]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const savedSet = useMemo(() => new Set(saved?.words || []), [saved]);
  const draftSet = useMemo(() => new Set(draftWords), [draftWords]);

  const defaultWordSet = useMemo(() => {
    const base = new Set(saved?.words || []);
    for (const w of saved?.added_from_default || []) base.delete(w);
    for (const w of saved?.removed_from_default || []) base.add(w);
    return base;
  }, [saved]);

  const draftAddedFromDefault = useMemo(
    () => draftWords.filter((w) => !defaultWordSet.has(w)).sort(),
    [draftWords, defaultWordSet]
  );

  const draftRemovedFromDefault = useMemo(
    () =>
      Array.from(defaultWordSet)
        .filter((w) => !draftSet.has(w))
        .sort(),
    [defaultWordSet, draftSet]
  );

  const isDirty = useMemo(() => {
    if (!saved) return false;
    if (draftKeepOrang !== saved.keep_orang) return true;
    if (draftWords.length !== savedSet.size) return true;
    return draftWords.some((w) => !savedSet.has(w));
  }, [saved, savedSet, draftWords, draftKeepOrang]);

  const visibleWords = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return draftWords;
    return draftWords.filter((w) => w.includes(q));
  }, [draftWords, filterText]);

  function handleAddWords(e: React.FormEvent) {
    e.preventDefault();
    setAddError(null);
    const parts = addInput
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;

    const invalid = parts.filter((p) => !VALID_WORD_RE.test(p));
    if (invalid.length > 0) {
      setAddError(
        `Kata tidak valid: ${invalid.slice(0, 5).join(", ")}. Gunakan huruf a-z (2-40 karakter).`
      );
      return;
    }

    const merged = Array.from(new Set([...draftWords, ...parts])).sort();
    setDraftWords(merged);
    setAddInput("");
  }

  function handleRemoveWord(word: string) {
    setDraftWords((prev) => prev.filter((w) => w !== word));
  }

  function handleRestoreWord(word: string) {
    setDraftWords((prev) => Array.from(new Set([...prev, word])).sort());
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await apiFetch<StopwordsConfigOut>("/admin/stopwords", {
        method: "PUT",
        body: JSON.stringify({
          words: draftWords,
          keep_orang: draftKeepOrang,
        }),
      });
      setSaved(res.data);
      setDraftWords(res.data.words);
      setDraftKeepOrang(res.data.keep_orang);
      toast("Daftar stopword disimpan dan langsung aktif.", "success");
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menyimpan stopwords.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    if (!saved) return;
    setDraftWords(saved.words);
    setDraftKeepOrang(saved.keep_orang);
    setAddError(null);
  }

  async function handleResetDefault() {
    setResetting(true);
    try {
      const res = await apiFetch<StopwordsConfigOut>("/admin/stopwords/reset", {
        method: "POST",
      });
      setSaved(res.data);
      setDraftWords(res.data.words);
      setDraftKeepOrang(res.data.keep_orang);
      setResetOpen(false);
      toast("Daftar stopword dikembalikan ke default.", "success");
      await runPreview(previewText, res.data.words, res.data.keep_orang);
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal mereset stopwords.",
        "error"
      );
    } finally {
      setResetting(false);
    }
  }

  function handleExportTxt() {
    exportTextFile(
      "stopwords-id.txt",
      draftWords.join("\n") + "\n",
      "text/plain;charset=utf-8"
    );
  }

  function handleExportJson() {
    exportResultsAsJson("stopwords-config.json", {
      total_count: draftWords.length,
      keep_orang: draftKeepOrang,
      words: draftWords,
      added_from_default: draftAddedFromDefault,
      removed_from_default: draftRemovedFromDefault,
    });
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-96 rounded-xl lg:col-span-7" />
          <Skeleton className="h-96 rounded-xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error || !saved) {
    return (
      <Alert variant="error" title="Gagal memuat stopwords">
        {error || "Data tidak tersedia."}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Divided KPI strip */}
      <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Total stopword</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(draftWords.length)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Default bawaan</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(saved.default_count)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Ditambahkan (+)</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatNumber(draftAddedFromDefault.length)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">
            Dihapus dari default (-)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 dark:text-amber-400">
            {formatNumber(draftRemovedFromDefault.length)}
          </p>
        </div>
      </div>

      <Alert variant="info" title="Efek langsung vs vektor ayat (.npz)">
        Perubahan stopword langsung berlaku untuk tokenisasi kueri pencarian dan
        analitik OOV. Agar representasi vektor ayat ikut mengikuti daftar terbaru,
        jalankan rebuild di{" "}
        <Link
          href="/admin/models"
          className="font-semibold underline hover:text-[var(--primary)]"
        >
          Manajemen Model
        </Link>
        .
      </Alert>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Stopword Editor */}
        <section className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Daftar stopword aktif
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Terakhir disimpan: {formatDateTime(saved.updated_at)}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportTxt}
              >
                <Download className="h-3.5 w-3.5" />
                TXT
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportJson}
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </Button>
            </div>
          </div>

          <div className="flex-1 space-y-4 p-5">
            <form onSubmit={handleAddWords} className="space-y-1.5">
              <div className="flex gap-2">
                <Input
                  value={addInput}
                  onChange={(e) => setAddInput(e.target.value)}
                  placeholder="Tambah kata (pisahkan koma/spasi)..."
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="h-9 shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </Button>
              </div>
              {addError && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  {addError}
                </p>
              )}
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <Input
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter daftar..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={draftKeepOrang}
                  onChange={(e) => setDraftKeepOrang(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)]"
                />
                Pertahankan kata <span className="font-mono">&quot;orang&quot;</span>
              </label>
            </div>

            {/* Active word chips */}
            <div className="max-h-72 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg)]/50 p-3">
              {visibleWords.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  Tidak ada stopword yang cocok dengan filter.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {visibleWords.map((word) => {
                    const isCustomAdded = !defaultWordSet.has(word);
                    return (
                      <span
                        key={word}
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px]",
                          isCustomAdded
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        )}
                      >
                        {word}
                        <button
                          type="button"
                          onClick={() => handleRemoveWord(word)}
                          aria-label={`Hapus stopword ${word}`}
                          className="rounded p-0.5 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Removed from default */}
            {draftRemovedFromDefault.length > 0 && (
              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Dihapus dari default (klik untuk mengembalikan)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {draftRemovedFromDefault.map((word) => (
                    <button
                      key={word}
                      type="button"
                      onClick={() => handleRestoreWord(word)}
                      className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-800 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      {word}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)]/40 px-5 py-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setResetOpen(true)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset default
            </Button>

            <div className="flex items-center gap-2">
              {isDirty && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDiscard}
                >
                  Batalkan
                </Button>
              )}
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!isDirty || saving}
                onClick={handleSave}
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan perubahan
              </Button>
            </div>
          </div>
        </section>

        {/* Right: Live Tokenization Preview */}
        <section className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:col-span-5">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Pratinjau tokenisasi &amp; cakupan model
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Uji dampak daftar draf Anda sebelum disimpan.
            </p>
          </div>

          <div className="flex-1 space-y-4 p-5">
            <div className="space-y-2">
              <textarea
                rows={3}
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                placeholder="Masukkan kalimat atau ayat untuk diuji..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {SAMPLE_TEXTS.map((sample, idx) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setPreviewText(sample);
                        runPreview(sample, draftWords, draftKeepOrang);
                      }}
                      className="rounded border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
                    >
                      Contoh {idx + 1}
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={previewLoading || !previewText.trim()}
                  onClick={() =>
                    runPreview(previewText, draftWords, draftKeepOrang)
                  }
                >
                  {previewLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Uji tokenisasi
                </Button>
              </div>
            </div>

            {previewData && (
              <div className="space-y-4 border-t border-[var(--border)] pt-4">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Token mentah ({previewData.raw_tokens.length})
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {previewData.raw_tokens.map((tok, i) => (
                      <span
                        key={`${tok}-${i}`}
                        className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text)]"
                      >
                        {tok}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Dibuang sebagai stopword (
                    {previewData.removed_stopwords.length})
                  </p>
                  {previewData.removed_stopwords.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Tidak ada token yang dibuang.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {previewData.removed_stopwords.map((tok, i) => (
                        <span
                          key={`${tok}-${i}`}
                          className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] line-through"
                        >
                          {tok}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-[var(--text)]">
                    Token final &amp; cakupan kosakata (
                    {previewData.token_coverage.length} unik)
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Token</th>
                          <th className="px-2 py-2 text-center font-semibold">
                            W2V
                          </th>
                          <th className="px-2 py-2 text-center font-semibold">
                            FT
                          </th>
                          <th className="px-2 py-2 text-center font-semibold">
                            GV
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {previewData.token_coverage.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              Tidak ada token final tersisa.
                            </td>
                          </tr>
                        ) : (
                          previewData.token_coverage.map((row) => (
                            <tr key={row.token}>
                              <td className="px-3 py-1.5 font-mono font-medium text-[var(--text)]">
                                {row.token}
                              </td>
                              {(["word2vec", "fasttext", "glove"] as const).map(
                                (mid) => (
                                  <td
                                    key={mid}
                                    className="px-2 py-1.5 text-center font-mono text-[10px]"
                                  >
                                    {row[mid] ? (
                                      <span className="text-emerald-700 dark:text-emerald-400">
                                        ada
                                      </span>
                                    ) : (
                                      <span className="text-amber-700 dark:text-amber-400">
                                        OOV
                                      </span>
                                    )}
                                  </td>
                                )
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Reset Confirm Modal */}
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset stopwords ke default"
        description="Semua penambahan dan penghapusan kustom akan dikembalikan ke daftar bawaan."
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--text)]">
            Kembalikan daftar ke{" "}
            <span className="font-mono font-semibold">
              {saved.default_count}
            </span>{" "}
            stopword bawaan dengan opsi pertahankan kata{" "}
            <span className="font-mono">&quot;orang&quot;</span> aktif?
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setResetOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={resetting}
              onClick={handleResetDefault}
            >
              {resetting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Reset sekarang
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
