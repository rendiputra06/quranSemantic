"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  FileJson,
  Play,
} from "lucide-react";
import { VectorGridModal } from "@/components/playground/VectorGridModal";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  BaseModelType,
  IndexingSimulateResponse,
  IndexingVerseItem,
  SurahSummary,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

const QUICK_SURAHS = [
  { num: 1, name: "Al-Fatihah" },
  { num: 112, name: "Al-Ikhlas" },
  { num: 113, name: "Al-Falaq" },
  { num: 114, name: "An-Nas" },
];

export function IndexingLabClient() {
  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [surahNumber, setSurahNumber] = useState(1);
  const [model, setModel] = useState<BaseModelType>("word2vec");
  const [offset, setOffset] = useState(0);
  const pageSize = 15;

  const [data, setData] = useState<IndexingSimulateResponse | null>(null);
  const [selectedRef, setSelectedRef] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalItem, setModalItem] = useState<IndexingVerseItem | null>(null);

  useEffect(() => {
    apiFetch<SurahSummary[]>("/quran/surahs")
      .then((res) => setSurahs(res.data))
      .catch(() => setSurahs([]));
  }, []);

  const runSimulation = useCallback(
    async (sNum: number, m: BaseModelType, off: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<IndexingSimulateResponse>(
          "/playground/indexing/simulate",
          {
            method: "POST",
            body: JSON.stringify({
              surah_number: sNum,
              model: m,
              offset: off,
              limit: pageSize,
            }),
          }
        );
        setData(res.data);
        setSelectedRef(res.data.items[0]?.ref ?? null);
      } catch (err) {
        setData(null);
        setError(
          err instanceof ApiError
            ? err.message
            : "Gagal menjalankan simulasi pengindeksan."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    runSimulation(1, "word2vec", 0);
  }, [runSimulation]);

  const activeItem =
    data?.items.find((i) => i.ref === selectedRef) || data?.items[0] || null;

  function handleExportJson() {
    if (!data) return;
    exportResultsAsJson(
      `indexing_surah_${data.surah_number}_${data.model}.json`,
      data
    );
  }

  function handleExportCsv() {
    if (!data) return;
    const headers = [
      "Referensi",
      "Surah",
      "Ayat",
      "Model",
      "Dimensi",
      "Magnitude",
      ...Array.from({ length: data.dimension }, (_, i) => `d${i + 1}`),
    ];
    const rows = data.items.map((item) => [
      `QS. ${item.ref}`,
      data.surah_name_latin,
      item.verse_number,
      data.model,
      item.vector.dimensions,
      item.vector.magnitude.toFixed(6),
      ...item.vector.values_full.map((v) => v.toFixed(6)),
    ]);
    exportResultsAsCsv(
      `indexing_surah_${data.surah_number}_${data.model}.csv`,
      headers,
      rows
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Lab Pengindeksan
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Telusuri tahapan preprocessing hingga vektor L2 per ayat di seluruh
            114 surah.
          </p>
        </div>

        {data && data.items.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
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

      <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setOffset(0);
            runSimulation(surahNumber, model, 0);
          }}
          className="grid gap-3 md:grid-cols-12 md:items-end"
        >
          <div className="md:col-span-6">
            <label
              htmlFor="idx-surah"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Surah (1 sampai 114)
            </label>
            <Select
              id="idx-surah"
              value={String(surahNumber)}
              onChange={(e) => setSurahNumber(Number(e.target.value))}
            >
              {surahs.length > 0 ? (
                surahs.map((s) => (
                  <option key={s.surah_number} value={String(s.surah_number)}>
                    {s.surah_number}. {s.name_latin} ({s.total_ayah} ayat)
                  </option>
                ))
              ) : (
                <option value="1">1. Al-Fatihah</option>
              )}
            </Select>
          </div>
          <div className="md:col-span-4">
            <label
              htmlFor="idx-model"
              className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
            >
              Model embedding
            </label>
            <Select
              id="idx-model"
              value={model}
              onChange={(e) => setModel(e.target.value as BaseModelType)}
            >
              <option value="word2vec">Word2Vec</option>
              <option value="fasttext">FastText (sub-kata)</option>
              <option value="glove">GloVe</option>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Button type="submit" disabled={loading} className="w-full">
              <Play className="h-4 w-4" />
              Proses
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-3 text-xs">
          <span className="mr-1 text-[var(--text-muted)]">Surah pendek:</span>
          {QUICK_SURAHS.map((qs) => (
            <button
              key={qs.num}
              type="button"
              onClick={() => {
                setSurahNumber(qs.num);
                setOffset(0);
                runSimulation(qs.num, model, 0);
              }}
              className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
            >
              {qs.name}
            </button>
          ))}
        </div>
      </section>

      {error && <Alert variant="error">{error}</Alert>}

      {loading ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <Skeleton className="h-80 rounded-xl lg:col-span-4" />
          <Skeleton className="h-80 rounded-xl lg:col-span-8" />
        </div>
      ) : (
        data && (
          <div className="grid gap-5 lg:grid-cols-12">
            <aside className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:col-span-4 lg:self-start">
              <div className="flex items-baseline justify-between border-b border-[var(--border)] px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    QS. {data.surah_name_latin}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Ayat {data.offset + 1} sampai{" "}
                    {data.offset + data.items.length} dari {data.total_ayah}
                  </p>
                </div>
                <span className="font-arabic text-lg text-[var(--text-muted)]">
                  {data.surah_name_arabic}
                </span>
              </div>
              <div className="max-h-[460px] divide-y divide-[var(--border)] overflow-y-auto">
                {data.items.map((item) => {
                  const active = activeItem?.ref === item.ref;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedRef(item.ref)}
                      className={cn(
                        "w-full px-4 py-3 text-left transition-colors cursor-pointer",
                        active
                          ? "bg-[var(--primary-soft)]/70"
                          : "hover:bg-[var(--surface-muted)]/60"
                      )}
                    >
                      <div className="flex items-baseline justify-between">
                        <span
                          className={cn(
                            "text-xs font-semibold",
                            active
                              ? "text-[var(--primary)]"
                              : "text-[var(--text)]"
                          )}
                        >
                          Ayat {item.verse_number}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {item.matched_tokens.length} valid
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                        {item.translation_id}
                      </p>
                    </button>
                  );
                })}
              </div>
              {data.total_ayah > pageSize && (
                <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={offset <= 0}
                    onClick={() => {
                      const next = Math.max(0, offset - pageSize);
                      setOffset(next);
                      runSimulation(surahNumber, model, next);
                    }}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    Offset {offset}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={offset + pageSize >= data.total_ayah}
                    onClick={() => {
                      const next = offset + pageSize;
                      setOffset(next);
                      runSimulation(surahNumber, model, next);
                    }}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </aside>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-8">
              {activeItem && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3">
                    <div>
                      <h2 className="text-sm font-semibold text-[var(--text)]">
                        QS. {data.surah_name_latin} ({activeItem.ref})
                      </h2>
                      <p className="font-mono text-xs text-[var(--text-muted)]">
                        {data.model} · {activeItem.vector.dimensions}D · L2 norm{" "}
                        {activeItem.vector.magnitude.toFixed(4)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setModalItem(activeItem)}
                    >
                      <Expand className="h-3.5 w-3.5" />
                      Lihat {activeItem.vector.dimensions}D
                    </Button>
                  </div>

                  <div className="space-y-2 border-b border-[var(--border)] pb-4">
                    <p className="font-arabic text-right text-2xl leading-[2.3] text-[var(--text)]">
                      {activeItem.arabic_text}
                    </p>
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      {activeItem.translation_id}
                    </p>
                  </div>

                  <div className="space-y-4 border-l-2 border-[var(--primary)] pl-4">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text)]">
                        1. Lowercase
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {activeItem.preprocessing.lowercased}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[var(--text)]">
                        2. Stopwords dibuang (
                        {activeItem.preprocessing.stopwords_removed.length})
                      </p>
                      <p className="mt-1 font-mono text-xs text-amber-700 dark:text-amber-400">
                        {activeItem.preprocessing.stopwords_removed.join(
                          ", "
                        ) || "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[var(--text)]">
                        3. Token embedding ({activeItem.matched_tokens.length}{" "}
                        valid · {activeItem.oov_tokens.length} OOV)
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {activeItem.matched_tokens.map((t, i) => (
                          <span
                            key={`m-${t}-${i}`}
                            className="rounded border border-[var(--border)] bg-[var(--primary-soft)]/50 px-2 py-0.5 font-mono text-[11px] text-[var(--primary)]"
                          >
                            {t}
                          </span>
                        ))}
                        {activeItem.oov_tokens.map((t, i) => (
                          <span
                            key={`o-${t}-${i}`}
                            className="rounded border border-red-300 bg-red-50 px-2 py-0.5 font-mono text-[11px] text-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300"
                          >
                            {t} (OOV)
                          </span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[var(--text)]">
                        4. Preview vektor L2 (10 dimensi pertama)
                      </p>
                      <p className="mt-1 break-all rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-400">
                        [{" "}
                        {activeItem.vector.values_preview
                          .map((v) => v.toFixed(4))
                          .join(", ")}
                        , ... ]
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[var(--text)]">
                        5. Metadata berkas .npz
                      </p>
                      <pre className="mt-1 overflow-x-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-teal-300">
                        {JSON.stringify(
                          {
                            file: activeItem.artifact.artifact_file,
                            format: activeItem.artifact.storage_format,
                            source: activeItem.artifact.source,
                            dtype: activeItem.artifact.dtype,
                            bytes_per_verse: activeItem.artifact.bytes_per_verse,
                          },
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )
      )}

      <VectorGridModal
        open={Boolean(modalItem)}
        onClose={() => setModalItem(null)}
        title={
          modalItem
            ? `Vektor ayat QS. ${data?.surah_name_latin || ""} (${modalItem.ref})`
            : ""
        }
        vector={modalItem?.vector || null}
        filename={`verse_${modalItem?.ref.replace(":", "_") || "0"}_${model}.json`}
      />
    </div>
  );
}
