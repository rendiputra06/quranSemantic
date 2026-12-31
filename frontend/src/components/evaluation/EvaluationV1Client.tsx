"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  Download,
  Edit2,
  FileJson,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { EvaluationLogsModal } from "@/components/evaluation/EvaluationLogsModal";
import { FoundVersesModal } from "@/components/evaluation/FoundVersesModal";
import { ImportVersesModal } from "@/components/evaluation/ImportVersesModal";
import { RelevantVersesModal } from "@/components/evaluation/RelevantVersesModal";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  EvalMethodType,
  EvaluationMethodResult,
  EvaluationQueryOut,
  EvaluationRunResponse,
  PublicSearchDefaults,
  RelevantVersesPageOut,
  SavedEvaluationResultOut,
  UserPublic,
} from "@/lib/types/api";
import { cn, formatDateTime } from "@/lib/utils";

const METHOD_ITEMS: Array<{ id: EvalMethodType; label: string }> = [
  { id: "word2vec", label: "Word2Vec" },
  { id: "fasttext", label: "FastText" },
  { id: "glove", label: "GloVe" },
  { id: "multiview", label: "Multi-View (3 Model)" },
];

const ALL_METHOD_IDS: EvalMethodType[] = METHOD_ITEMS.map((m) => m.id);

const DEFAULT_THRESHOLDS = {
  word2vec: 0.35,
  fasttext: 0.35,
  glove: 0.55,
  multiview: 0.4,
};

export function EvaluationV1Client() {
  const { toast } = useToast();

  const [user, setUser] = useState<UserPublic | null>(null);
  const isAdmin = user?.role === "admin";

  const [queries, setQueries] = useState<EvaluationQueryOut[]>([]);
  const [loadingQueries, setLoadingQueries] = useState(true);
  const [querySearch, setQuerySearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [newQueryText, setNewQueryText] = useState("");
  const [creatingQuery, setCreatingQuery] = useState(false);

  const [editingQuery, setEditingQuery] = useState<EvaluationQueryOut | null>(null);
  const [editQueryText, setEditQueryText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingQuery, setDeletingQuery] = useState<EvaluationQueryOut | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const [relevantRefs, setRelevantRefs] = useState<string[]>([]);
  const [relevantTotal, setRelevantTotal] = useState(0);
  const [loadingRelevant, setLoadingRelevant] = useState(false);

  const [savedResults, setSavedResults] = useState<SavedEvaluationResultOut[]>([]);
  const [runResult, setRunResult] = useState<EvaluationRunResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const [selectedMethods, setSelectedMethods] =
    useState<EvalMethodType[]>(ALL_METHOD_IDS);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);
  const [resultLimit, setResultLimit] = useState(0);

  const [detailOpen, setDetailOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [foundModalResult, setFoundModalResult] =
    useState<EvaluationMethodResult | null>(null);

  const selectedQuery = useMemo(
    () => queries.find((q) => q.id === selectedId) || null,
    [queries, selectedId]
  );

  const filteredQueries = useMemo(() => {
    const q = querySearch.trim().toLowerCase();
    if (!q) return queries;
    return queries.filter((item) => item.text.toLowerCase().includes(q));
  }, [queries, querySearch]);

  const loadQueries = useCallback(async () => {
    setLoadingQueries(true);
    try {
      const res = await apiFetch<EvaluationQueryOut[]>("/evaluation/queries");
      setQueries(res.data);
      setSelectedId((prev) => {
        if (prev && res.data.some((q) => q.id === prev)) return prev;
        return res.data.length > 0 ? res.data[0].id : null;
      });
    } catch (err) {
      toast(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat daftar query evaluasi.",
        "error"
      );
    } finally {
      setLoadingQueries(false);
    }
  }, [toast]);

  const loadSelectedDetails = useCallback(async (queryId: number) => {
    setLoadingRelevant(true);
    setRunError(null);
    try {
      const [relRes, savedRes] = await Promise.all([
        apiFetch<RelevantVersesPageOut>(
          `/evaluation/queries/${queryId}/relevant-verses?offset=0&limit=1`
        ),
        apiFetch<SavedEvaluationResultOut[]>(
          `/evaluation/queries/${queryId}/results`
        ),
      ]);
      setRelevantRefs(relRes.data.refs);
      setRelevantTotal(relRes.data.total);
      setSavedResults(savedRes.data);
    } catch {
      setRelevantRefs([]);
      setRelevantTotal(0);
      setSavedResults([]);
    } finally {
      setLoadingRelevant(false);
    }
  }, []);

  useEffect(() => {
    apiFetch<UserPublic>("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => setUser(null));

    apiFetch<PublicSearchDefaults>("/search/defaults")
      .then((res) => {
        const d = res.data;
        setThresholds({
          word2vec: d.threshold_word2vec,
          fasttext: d.threshold_fasttext,
          glove: d.threshold_glove,
          multiview: d.threshold_multiview,
        });
      })
      .catch(() => {
        // Gunakan nilai default
      });

    loadQueries();
  }, [loadQueries]);

  useEffect(() => {
    setRunResult(null);
    if (selectedId) {
      loadSelectedDetails(selectedId);
    } else {
      setRelevantRefs([]);
      setRelevantTotal(0);
      setSavedResults([]);
    }
  }, [selectedId, loadSelectedDetails]);

  async function handleCreateQuery(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newQueryText.trim();
    if (!cleaned) return;
    setCreatingQuery(true);
    try {
      const res = await apiFetch<EvaluationQueryOut>("/evaluation/queries", {
        method: "POST",
        body: JSON.stringify({ text: cleaned }),
      });
      setNewQueryText("");
      toast(`Query "${res.data.text}" ditambahkan.`, "success");
      await loadQueries();
      setSelectedId(res.data.id);
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menambahkan query.",
        "error"
      );
    } finally {
      setCreatingQuery(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingQuery || !editQueryText.trim()) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/evaluation/queries/${editingQuery.id}`, {
        method: "PATCH",
        body: JSON.stringify({ text: editQueryText.trim() }),
      });
      toast("Query diperbarui.", "success");
      setEditingQuery(null);
      await loadQueries();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal memperbarui query.",
        "error"
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteQuery() {
    if (!deletingQuery) return;
    setDeletingBusy(true);
    try {
      await apiFetch(`/evaluation/queries/${deletingQuery.id}`, {
        method: "DELETE",
      });
      toast(`Query "${deletingQuery.text}" dihapus.`, "success");
      const wasSelected = selectedId === deletingQuery.id;
      setDeletingQuery(null);
      if (wasSelected) setSelectedId(null);
      await loadQueries();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menghapus query.",
        "error"
      );
    } finally {
      setDeletingBusy(false);
    }
  }

  async function handleResetVerses() {
    if (!selectedId) return;
    setResetBusy(true);
    try {
      const res = await apiFetch<{ deleted_count: number; message: string }>(
        `/evaluation/queries/${selectedId}/relevant-verses/reset`,
        { method: "POST" }
      );
      toast(res.data.message, "success");
      setConfirmResetOpen(false);
      await loadSelectedDetails(selectedId);
      await loadQueries();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal mereset ayat relevan.",
        "error"
      );
    } finally {
      setResetBusy(false);
    }
  }

  function toggleMethod(id: EvalMethodType) {
    setSelectedMethods((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  }

  const allMethodsSelected = ALL_METHOD_IDS.every((id) =>
    selectedMethods.includes(id)
  );

  async function handleRunEvaluation() {
    if (!selectedQuery) return;
    if (selectedMethods.length === 0) {
      setRunError("Pilih minimal satu metode evaluasi.");
      return;
    }
    setRunning(true);
    setRunError(null);
    try {
      const res = await apiFetch<EvaluationRunResponse>(
        `/evaluation/queries/${selectedQuery.id}/run`,
        {
          method: "POST",
          body: JSON.stringify({
            selected_methods: selectedMethods,
            result_limit: resultLimit,
            threshold_per_model: thresholds,
            save_results: isAdmin,
          }),
        }
      );
      setRunResult(res.data);
      if (res.data.saved) {
        toast("Evaluasi selesai dan disimpan.", "success");
        await loadSelectedDetails(selectedQuery.id);
        await loadQueries();
      } else {
        toast("Evaluasi selesai (simulasi publik).", "success");
      }
    } catch (err) {
      setRunError(
        err instanceof ApiError ? err.message : "Gagal menjalankan evaluasi."
      );
    } finally {
      setRunning(false);
    }
  }

  const displayRows = useMemo(() => {
    if (runResult) {
      return {
        isLive: true,
        evaluatedAt: null as string | null,
        savedFlag: runResult.saved,
        summary: runResult.summary,
        items: runResult.results.map((r) => ({
          ...r,
          liveRef: r as EvaluationMethodResult | null,
        })),
      };
    }
    if (savedResults.length > 0) {
      const best = savedResults.reduce((acc, cur) =>
        cur.f1 > acc.f1 ? cur : acc
      );
      const avgP =
        savedResults.reduce((s, r) => s + r.precision, 0) / savedResults.length;
      const avgR =
        savedResults.reduce((s, r) => s + r.recall, 0) / savedResults.length;
      const avgF1 =
        savedResults.reduce((s, r) => s + r.f1, 0) / savedResults.length;
      const latestTs = savedResults.reduce(
        (max, r) => (r.evaluated_at > max ? r.evaluated_at : max),
        savedResults[0].evaluated_at
      );
      return {
        isLive: false,
        evaluatedAt: latestTs,
        savedFlag: true,
        summary: {
          best_method: best.method,
          best_label: best.label,
          best_f1: best.f1,
          avg_precision: avgP,
          avg_recall: avgR,
          avg_f1: avgF1,
          methods_succeeded: savedResults.length,
          methods_failed: 0,
        },
        items: savedResults.map((r) => ({
          method: r.method,
          label: r.label,
          error: null as string | null,
          threshold_used: r.threshold_used,
          result_limit: r.result_limit,
          true_positive: r.true_positive,
          false_positive: r.false_positive,
          false_negative: r.false_negative,
          precision: r.precision,
          recall: r.recall,
          f1: r.f1,
          exec_time_ms: r.exec_time_ms,
          total_relevant: r.total_relevant,
          total_found: r.total_found,
          tp_verses: [] as string[],
          fp_verses: [] as string[],
          fn_verses: [] as string[],
          found_verses: [] as string[],
          liveRef: null as EvaluationMethodResult | null,
        })),
      };
    }
    return null;
  }, [runResult, savedResults]);

  function handleExportCsv() {
    if (!displayRows || !selectedQuery) return;
    exportResultsAsCsv(
      `evaluasi_v1_${selectedQuery.text.replace(/\s+/g, "_")}.csv`,
      [
        "Metode",
        "Threshold",
        "TP",
        "FP",
        "FN",
        "Precision",
        "Recall",
        "F1",
        "Waktu (ms)",
        "Total Ditemukan",
        "Total Relevan",
        "Status/Error",
      ],
      displayRows.items.map((r) => [
        r.label,
        r.threshold_used !== null ? r.threshold_used.toFixed(2) : "-",
        r.error ? "-" : r.true_positive,
        r.error ? "-" : r.false_positive,
        r.error ? "-" : r.false_negative,
        r.error ? "-" : r.precision.toFixed(4),
        r.error ? "-" : r.recall.toFixed(4),
        r.error ? "-" : r.f1.toFixed(4),
        r.error ? "-" : r.exec_time_ms.toFixed(2),
        r.error ? "-" : r.total_found,
        r.total_relevant,
        r.error || "OK",
      ])
    );
  }

  function handleExportJson() {
    if (!displayRows || !selectedQuery) return;
    exportResultsAsJson(
      `evaluasi_v1_${selectedQuery.text.replace(/\s+/g, "_")}.json`,
      {
        query: selectedQuery.text,
        total_relevant: relevantTotal,
        exported_at: new Date().toISOString(),
        summary: displayRows.summary,
        results: displayRows.items.map((item) => ({
          method: item.method,
          label: item.label,
          error: item.error,
          threshold_used: item.threshold_used,
          true_positive: item.true_positive,
          false_positive: item.false_positive,
          false_negative: item.false_negative,
          precision: item.precision,
          recall: item.recall,
          f1: item.f1,
          exec_time_ms: item.exec_time_ms,
          total_found: item.total_found,
          total_relevant: item.total_relevant,
        })),
      }
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Evaluasi V1 (Dasar)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Uji Precision, Recall, dan F1-Score pada Word2Vec, FastText, GloVe,
            dan Multi-View.
          </p>
        </div>
        {!isAdmin && (
          <Link
            href="/login?next=/evaluation"
            className="text-xs font-medium text-[var(--primary)] underline-offset-4 hover:underline"
          >
            Login admin untuk simpan &amp; ubah dataset
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Query List */}
        <aside className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-4 lg:self-start">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Query evaluasi
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {queries.length}
            </span>
          </div>

          <div className="space-y-2.5">
            {isAdmin && (
              <form onSubmit={handleCreateQuery} className="flex gap-2">
                <Input
                  value={newQueryText}
                  onChange={(e) => setNewQueryText(e.target.value)}
                  placeholder="Tambah query (mis. taqwa)"
                  aria-label="Tambah query evaluasi baru"
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={creatingQuery || !newQueryText.trim()}
                  className="h-9 shrink-0"
                >
                  {creatingQuery ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Tambah
                </Button>
              </form>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                value={querySearch}
                onChange={(e) => setQuerySearch(e.target.value)}
                placeholder="Saring query..."
                aria-label="Filter daftar query"
                className="h-8 pl-8 text-xs"
              />
            </div>

            <div className="max-h-[460px] divide-y divide-[var(--border)] overflow-y-auto border-t border-[var(--border)]">
              {loadingQueries ? (
                <div className="flex items-center justify-center py-8 text-xs text-[var(--text-muted)]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Memuat...
                </div>
              ) : filteredQueries.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  {queries.length === 0
                    ? "Belum ada query evaluasi."
                    : "Tidak ada query yang cocok."}
                </p>
              ) : (
                filteredQueries.map((q) => {
                  const active = q.id === selectedId;
                  return (
                    <div
                      key={q.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(q.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedId(q.id);
                        }
                      }}
                      className={cn(
                        "flex items-center justify-between gap-2 px-2 py-2.5 text-left transition-colors cursor-pointer",
                        active
                          ? "bg-[var(--primary-soft)]/70"
                          : "hover:bg-[var(--surface-muted)]/60"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate text-sm font-medium",
                            active
                              ? "text-[var(--primary)]"
                              : "text-[var(--text)]"
                          )}
                        >
                          {q.text}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {q.relevant_count} ayat relevan
                          {q.last_evaluated_at ? " · sudah diuji" : ""}
                        </p>
                      </div>

                      {isAdmin && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`Edit query ${q.text}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingQuery(q);
                              setEditQueryText(q.text);
                            }}
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--primary)] cursor-pointer"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus query ${q.text}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingQuery(q);
                            }}
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* Right Column */}
        <div className="space-y-5 lg:col-span-8">
          {/* Ground Truth Panel */}
          <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Ayat relevan
                {selectedQuery ? `: "${selectedQuery.text}"` : ""}
              </h2>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {relevantTotal} ayat
              </span>
            </div>

            {!selectedQuery ? (
              <p className="text-xs text-[var(--text-muted)]">
                Pilih query di panel kiri untuk melihat ayat relevan dan
                menjalankan evaluasi.
              </p>
            ) : loadingRelevant ? (
              <p className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Memuat ayat relevan...
              </p>
            ) : relevantRefs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Belum ada ayat relevan untuk query ini.{" "}
                {isAdmin
                  ? "Tambahkan lewat Detail ayat atau Import."
                  : "Login sebagai admin untuk menambah ground truth."}
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {relevantRefs.slice(0, 30).map((ref) => (
                  <button
                    key={ref}
                    type="button"
                    onClick={() => setDetailOpen(true)}
                    className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
                  >
                    {ref}
                  </button>
                ))}
                {relevantRefs.length > 30 && (
                  <button
                    type="button"
                    onClick={() => setDetailOpen(true)}
                    className="rounded border border-[var(--border)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    +{relevantRefs.length - 30} lainnya
                  </button>
                )}
              </div>
            )}

            {selectedQuery && (
              <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDetailOpen(true)}
                >
                  Detail ayat
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLogsOpen(true)}
                >
                  Log perubahan
                </Button>
                {isAdmin && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setImportOpen(true)}
                    >
                      Import Excel / teks
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={relevantTotal === 0}
                      onClick={() => setConfirmResetOpen(true)}
                      className="text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30"
                    >
                      Reset ayat
                    </Button>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Config Panel */}
          {selectedQuery && (
            <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Metode evaluasi
                </h2>
                <div className="flex items-center gap-4 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedMethods(allMethodsSelected ? [] : ALL_METHOD_IDS)
                    }
                    className="font-medium text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {allMethodsSelected ? "Kosongkan" : "Pilih semua"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    {showAdvanced ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    Threshold &amp; batas hasil
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {METHOD_ITEMS.map((item) => (
                  <label
                    key={item.id}
                    className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text)]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedMethods.includes(item.id)}
                      onChange={() => toggleMethod(item.id)}
                      className="h-3.5 w-3.5 rounded accent-emerald-600"
                    />
                    {item.label}
                  </label>
                ))}
              </div>

              {showAdvanced && (
                <div className="space-y-4 border-t border-[var(--border)] pt-4">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        ["word2vec", "Word2Vec"],
                        ["fasttext", "FastText"],
                        ["glove", "GloVe"],
                        ["multiview", "Multi-View"],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[var(--text-muted)]">{label}</span>
                          <span className="font-mono font-semibold text-[var(--text)]">
                            {thresholds[key].toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={0.9}
                          step={0.05}
                          value={thresholds[key]}
                          onChange={(e) =>
                            setThresholds((prev) => ({
                              ...prev,
                              [key]: Number(e.target.value),
                            }))
                          }
                          className="h-2 w-full cursor-pointer accent-emerald-600"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-3">
                    <label
                      htmlFor="eval-result-limit"
                      className="text-xs text-[var(--text-muted)]"
                    >
                      Batas hasil (0 = tanpa batas)
                    </label>
                    <Input
                      id="eval-result-limit"
                      type="number"
                      min={0}
                      max={500}
                      value={resultLimit}
                      onChange={(e) =>
                        setResultLimit(
                          Math.max(0, Math.min(500, Number(e.target.value) || 0))
                        )
                      }
                      className="h-8 w-24 text-xs"
                    />
                  </div>
                </div>
              )}

              {runError && <Alert variant="error">{runError}</Alert>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                <p className="text-xs text-[var(--text-muted)]">
                  {selectedMethods.length} metode dipilih
                  {isAdmin
                    ? " · hasil disimpan otomatis."
                    : " · simulasi publik (tidak disimpan)."}
                </p>
                <Button
                  type="button"
                  disabled={
                    running ||
                    relevantTotal === 0 ||
                    selectedMethods.length === 0
                  }
                  onClick={handleRunEvaluation}
                >
                  {running ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  Jalankan evaluasi
                </Button>
              </div>
            </section>
          )}

          {/* Results Panel */}
          <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Hasil evaluasi
                </h2>
                {displayRows && (
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {displayRows.isLive
                      ? displayRows.savedFlag
                        ? "Disimpan ke database"
                        : "Simulasi publik (belum disimpan)"
                      : displayRows.evaluatedAt
                        ? `Tersimpan: ${formatDateTime(displayRows.evaluatedAt)}`
                        : "Tersimpan"}
                  </p>
                )}
              </div>
              {displayRows && (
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

            {!displayRows ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                Belum ada hasil. Pilih query dan klik Jalankan evaluasi.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      F1 tertinggi
                    </p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[var(--primary)]">
                      {displayRows.summary.best_f1 !== null
                        ? displayRows.summary.best_f1.toFixed(4)
                        : "-"}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {displayRows.summary.best_label || "-"}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Rata-rata Precision
                    </p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                      {displayRows.summary.avg_precision !== null
                        ? displayRows.summary.avg_precision.toFixed(4)
                        : "-"}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Rata-rata Recall
                    </p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                      {displayRows.summary.avg_recall !== null
                        ? displayRows.summary.avg_recall.toFixed(4)
                        : "-"}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Rata-rata F1
                    </p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                      {displayRows.summary.avg_f1 !== null
                        ? displayRows.summary.avg_f1.toFixed(4)
                        : "-"}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Metode</th>
                        <th className="px-2.5 py-2 text-center font-semibold">
                          Threshold
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          TP
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          FP
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          FN
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          Precision
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          Recall
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          F1
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          Waktu
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          Total
                        </th>
                        <th className="px-2.5 py-2 text-center font-semibold">
                          Ayat
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {displayRows.items.map((r) => {
                        const isBest =
                          !r.error &&
                          displayRows.summary.best_method === r.method;
                        return (
                          <tr
                            key={r.method}
                            className={cn(
                              isBest
                                ? "bg-emerald-50/60 dark:bg-emerald-950/25"
                                : "hover:bg-[var(--surface-muted)]/40"
                            )}
                          >
                            <td className="px-3 py-2.5 text-[var(--text)]">
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className={cn(isBest && "font-semibold")}>
                                  {r.label}
                                </span>
                                {isBest && (
                                  <span className="font-mono text-[10px] text-[var(--primary)]">
                                    tertinggi
                                  </span>
                                )}
                              </div>
                              {r.error && (
                                <p className="mt-0.5 text-[11px] text-red-600 dark:text-red-400">
                                  {r.error}
                                </p>
                              )}
                            </td>
                            <td className="px-2.5 py-2.5 text-center font-mono text-[var(--text-muted)]">
                              {r.threshold_used !== null
                                ? r.threshold_used.toFixed(2)
                                : "-"}
                            </td>
                            {r.error ? (
                              <td
                                colSpan={9}
                                className="px-3 py-2.5 text-center text-[11px] text-[var(--text-muted)]"
                              >
                                Dilewati karena error model
                              </td>
                            ) : (
                              <>
                                <td className="px-2.5 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                                  {r.true_positive}
                                </td>
                                <td className="px-2.5 py-2.5 text-right font-mono text-[var(--text-muted)]">
                                  {r.false_positive}
                                </td>
                                <td className="px-2.5 py-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                                  {r.false_negative}
                                </td>
                                <td className="px-2.5 py-2.5 text-right font-mono">
                                  {r.precision.toFixed(4)}
                                </td>
                                <td className="px-2.5 py-2.5 text-right font-mono">
                                  {r.recall.toFixed(4)}
                                </td>
                                <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-[var(--primary)]">
                                  {r.f1.toFixed(4)}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-[var(--text-muted)]">
                                  {r.exec_time_ms.toFixed(1)} ms
                                </td>
                                <td className="px-2.5 py-2.5 text-right font-mono">
                                  {r.total_found}
                                </td>
                                <td className="px-2.5 py-2.5 text-center">
                                  {r.liveRef ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFoundModalResult(r.liveRef)
                                      }
                                      className="font-medium text-[var(--primary)] hover:underline cursor-pointer"
                                    >
                                      Lihat
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-[var(--text-muted)]">
                                      Jalankan ulang
                                    </span>
                                  )}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* Compact Metric Definitions */}
          <dl className="grid gap-x-6 gap-y-2 border-t border-[var(--border)] pt-4 text-xs text-[var(--text-muted)] sm:grid-cols-3">
            <div>
              <dt className="font-mono font-semibold text-[var(--text)]">
                Precision = TP / (TP + FP)
              </dt>
              <dd className="mt-0.5">
                Proporsi hasil yang memang relevan dari seluruh ayat yang
                dikembalikan.
              </dd>
            </div>
            <div>
              <dt className="font-mono font-semibold text-[var(--text)]">
                Recall = TP / (TP + FN)
              </dt>
              <dd className="mt-0.5">
                Proporsi ayat ground truth yang berhasil ditemukan.
              </dd>
            </div>
            <div>
              <dt className="font-mono font-semibold text-[var(--text)]">
                F1 = 2PR / (P + R)
              </dt>
              <dd className="mt-0.5">
                Rata-rata harmonis Precision dan Recall. TP relevan dan
                ditemukan, FP tidak relevan, FN terlewat.
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Modals */}
      <RelevantVersesModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        queryId={selectedQuery?.id || null}
        queryText={selectedQuery?.text || ""}
        isAdmin={isAdmin}
        onMutated={() => {
          if (selectedQuery) loadSelectedDetails(selectedQuery.id);
          loadQueries();
        }}
      />

      <ImportVersesModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        queryId={selectedQuery?.id || null}
        queryText={selectedQuery?.text || ""}
        onImported={() => {
          if (selectedQuery) loadSelectedDetails(selectedQuery.id);
          loadQueries();
        }}
      />

      <FoundVersesModal
        open={!!foundModalResult}
        onClose={() => setFoundModalResult(null)}
        result={foundModalResult}
      />

      <EvaluationLogsModal
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        queryId={selectedQuery?.id || null}
        queryText={selectedQuery?.text || ""}
      />

      <Modal
        open={!!editingQuery}
        onClose={() => setEditingQuery(null)}
        title="Ubah query evaluasi"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            value={editQueryText}
            onChange={(e) => setEditQueryText(e.target.value)}
            placeholder="Teks query evaluasi"
            required
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingQuery(null)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={savingEdit || !editQueryText.trim()}
            >
              {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!deletingQuery}
        onClose={() => setDeletingQuery(null)}
        title="Hapus query evaluasi?"
        description={`Query "${deletingQuery?.text}" beserta ayat relevan, riwayat hasil, dan log akan dihapus permanen.`}
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setDeletingQuery(null)}
          >
            Batal
          </Button>
          <Button
            type="button"
            disabled={deletingBusy}
            onClick={handleDeleteQuery}
            className="bg-red-600 text-white hover:bg-red-700"
          >
            {deletingBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            Hapus permanen
          </Button>
        </div>
      </Modal>

      <Modal
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Reset ayat relevan?"
        description={`Seluruh ${relevantTotal} ayat relevan untuk query "${selectedQuery?.text}" akan dihapus.`}
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmResetOpen(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            disabled={resetBusy}
            onClick={handleResetVerses}
            className="bg-amber-600 text-white hover:bg-amber-700"
          >
            {resetBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            Reset semua
          </Button>
        </div>
      </Modal>
    </div>
  );
}
