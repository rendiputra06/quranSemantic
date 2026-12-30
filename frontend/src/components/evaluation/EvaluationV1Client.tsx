"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Download,
  Edit2,
  Eye,
  FileJson,
  FileSpreadsheet,
  History,
  Info,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Trophy,
} from "lucide-react";
import { EvaluationLogsModal } from "@/components/evaluation/EvaluationLogsModal";
import { FoundVersesModal } from "@/components/evaluation/FoundVersesModal";
import { ImportVersesModal } from "@/components/evaluation/ImportVersesModal";
import { RelevantVersesModal } from "@/components/evaluation/RelevantVersesModal";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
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

const METHOD_GROUPS: Array<{
  id: string;
  title: string;
  items: Array<{ id: EvalMethodType; label: string }>;
}> = [
  {
    id: "lexical",
    title: "Leksikal",
    items: [{ id: "lexical", label: "Leksikal (FTS5)" }],
  },
  {
    id: "semantic",
    title: "Semantik",
    items: [
      { id: "word2vec", label: "Word2Vec" },
      { id: "fasttext", label: "FastText" },
      { id: "glove", label: "GloVe" },
      { id: "ensemble", label: "Ensemble (3 Model)" },
    ],
  },
  {
    id: "ontology",
    title: "Semantik + Ontologi",
    items: [
      { id: "ontology_word2vec", label: "Ontologi + Word2Vec" },
      { id: "ontology_fasttext", label: "Ontologi + FastText" },
      { id: "ontology_glove", label: "Ontologi + GloVe" },
      { id: "ontology_ensemble", label: "Ontologi + Ensemble" },
    ],
  },
];

const ALL_METHOD_IDS: EvalMethodType[] = METHOD_GROUPS.flatMap((g) =>
  g.items.map((i) => i.id)
);

const CORE_METHOD_IDS: EvalMethodType[] = [
  "lexical",
  "word2vec",
  "fasttext",
  "glove",
  "ensemble",
];

const DEFAULT_THRESHOLDS = {
  word2vec: 0.35,
  fasttext: 0.35,
  glove: 0.55,
  ensemble: 0.4,
};

export function EvaluationV1Client({
  variant = "v1",
}: {
  variant?: "v1" | "v2";
}) {
  const isV2 = variant === "v2";
  const visibleGroups = useMemo(
    () =>
      isV2
        ? METHOD_GROUPS.filter((g) => g.id !== "ontology")
        : METHOD_GROUPS,
    [isV2]
  );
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

  // Selected query data
  const [relevantRefs, setRelevantRefs] = useState<string[]>([]);
  const [relevantTotal, setRelevantTotal] = useState(0);
  const [loadingRelevant, setLoadingRelevant] = useState(false);

  const [savedResults, setSavedResults] = useState<SavedEvaluationResultOut[]>([]);
  const [runResult, setRunResult] = useState<EvaluationRunResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  // Config state
  const [selectedMethods, setSelectedMethods] = useState<EvalMethodType[]>(
    isV2 ? CORE_METHOD_IDS : ALL_METHOD_IDS
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);
  const [resultLimit, setResultLimit] = useState(0);

  // Modals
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
          ensemble: d.threshold_ensemble,
        });
      })
      .catch(() => {
        // Use built-in defaults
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
      toast("Query berhasil diperbarui.", "success");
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

  function toggleGroup(groupItems: Array<{ id: EvalMethodType }>) {
    const ids = groupItems.map((i) => i.id);
    const allSelected = ids.every((id) => selectedMethods.includes(id));
    setSelectedMethods((prev) =>
      allSelected
        ? prev.filter((id) => !ids.includes(id))
        : Array.from(new Set([...prev, ...ids]))
    );
  }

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
        toast("Evaluasi selesai & disimpan ke database.", "success");
        await loadSelectedDetails(selectedQuery.id);
        await loadQueries();
      } else {
        toast("Evaluasi selesai (mode simulasi publik).", "success");
      }
    } catch (err) {
      setRunError(
        err instanceof ApiError ? err.message : "Gagal menjalankan evaluasi."
      );
    } finally {
      setRunning(false);
    }
  }

  // Unified display table rows (prefer latest live runResult, fallback to savedResults)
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
      const latestTs = savedResults.reduce((max, r) =>
        r.evaluated_at > max ? r.evaluated_at : max
      , savedResults[0].evaluated_at);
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
          expanded_queries: null as string[] | null,
          liveRef: null as EvaluationMethodResult | null,
        })),
      };
    }
    return null;
  }, [runResult, savedResults]);

  function handleExportCsv() {
    if (!displayRows || !selectedQuery) return;
    const headers = [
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
    ];
    const rows = displayRows.items.map((r) => [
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
    ]);
    const savedPrefix = isV2 ? "evaluasi_v2" : "evaluasi_v1";
    exportResultsAsCsv(
      `${savedPrefix}_${selectedQuery.text.replace(/\s+/g, "_")}.csv`,
      headers,
      rows
    );
  }

  function handleExportJson() {
    if (!displayRows || !selectedQuery) return;
    const savedPrefix = isV2 ? "evaluasi_v2" : "evaluasi_v1";
    exportResultsAsJson(
      `${savedPrefix}_${selectedQuery.text.replace(/\s+/g, "_")}.json`,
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
          expanded_queries: item.expanded_queries,
        })),
      }
    );
  }

  return (
    <div className="space-y-6">
      {/* Intro Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            {isV2
              ? "Evaluasi Pencarian — Versi 2 (Tanpa Ontologi)"
              : "Evaluasi Pencarian — Versi 1 (Lengkap)"}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {isV2
              ? "Evaluasi terfokus 5 metode inti (Leksikal FTS5, Word2Vec, FastText, GloVe, dan Ensemble) tanpa ekspansi ontologi."
              : "Bandingkan performa Leksikal (FTS5), Semantik (Word2Vec, FastText, GloVe, Ensemble), dan Semantik + Ontologi dengan metrik Precision, Recall, dan F1-Score."}
          </p>
        </div>
        {!isAdmin && (
          <Link
            href="/login?next=/evaluation"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
          >
            <Info className="h-3.5 w-3.5 text-[var(--primary)]" />
            Mode Publik · Login Admin untuk Simpan &amp; Kelola Dataset
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Query List */}
        <div className="lg:col-span-4">
          <Card className="h-full">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  <ClipboardList className="h-4 w-4 text-[var(--primary)]" />
                  Query Evaluasi
                </h2>
                <Badge variant="emerald">{queries.length}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {isAdmin && (
                <form onSubmit={handleCreateQuery} className="flex gap-2">
                  <Input
                    value={newQueryText}
                    onChange={(e) => setNewQueryText(e.target.value)}
                    placeholder="Query baru (misal: taqwa)"
                    aria-label="Tambah query evaluasi baru"
                    className="h-9 text-sm"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={creatingQuery || !newQueryText.trim()}
                    className="h-9 shrink-0"
                  >
                    {creatingQuery ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    Tambah
                  </Button>
                </form>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <Input
                  value={querySearch}
                  onChange={(e) => setQuerySearch(e.target.value)}
                  placeholder="Filter daftar query..."
                  aria-label="Filter daftar query"
                  className="h-9 pl-8 text-xs"
                />
              </div>

              <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
                {loadingQueries ? (
                  <div className="flex items-center justify-center py-8 text-xs text-[var(--text-muted)]">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Memuat query...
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
                          "group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer",
                          active
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                            : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]"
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
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit query ${q.text}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingQuery(q);
                                setEditQueryText(q.text);
                              }}
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--primary)] cursor-pointer"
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
                              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400 cursor-pointer"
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
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Ground Truth + Run Config + Results */}
        <div className="space-y-5 lg:col-span-8">
          {/* Card 1: Ayat Relevan */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  <BookOpen className="h-4 w-4 text-[var(--primary)]" />
                  Ayat Relevan (Ground Truth)
                  {selectedQuery && (
                    <span className="font-normal text-[var(--text-muted)]">
                      — &ldquo;{selectedQuery.text}&rdquo;
                    </span>
                  )}
                </h2>
                <Badge variant="teal">{relevantTotal} ayat</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {!selectedQuery ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Pilih query evaluasi di panel kiri untuk melihat ayat relevan
                  dan menjalankan benchmark.
                </p>
              ) : loadingRelevant ? (
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Memuat ayat relevan...
                </div>
              ) : relevantRefs.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Belum ada ayat relevan untuk query ini.{" "}
                  {isAdmin
                    ? "Tambahkan melalui Detail Ayat Relevan atau Import Excel / Teks."
                    : "Login sebagai admin untuk menambahkan dataset ground truth."}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {relevantRefs.slice(0, 30).map((ref) => (
                    <button
                      key={ref}
                      type="button"
                      onClick={() => setDetailOpen(true)}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300 cursor-pointer"
                    >
                      {ref}
                    </button>
                  ))}
                  {relevantRefs.length > 30 && (
                    <button
                      type="button"
                      onClick={() => setDetailOpen(true)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                    >
                      ... dan {relevantRefs.length - 30} ayat lain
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
                    <Eye className="h-3.5 w-3.5" />
                    Detail Ayat Relevan
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setLogsOpen(true)}
                  >
                    <History className="h-3.5 w-3.5" />
                    Log Perubahan
                  </Button>
                  {isAdmin && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setImportOpen(true)}
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--primary)]" />
                        Import Excel / Teks
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={relevantTotal === 0}
                        onClick={() => setConfirmResetOpen(true)}
                        className="text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset Ayat Relevan
                      </Button>
                    </>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Card 2: Konfigurasi & Jalankan Evaluasi */}
          {selectedQuery && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                    <SlidersHorizontal className="h-4 w-4 text-[var(--primary)]" />
                    Pilih Metode &amp; Jalankan Evaluasi
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    {showAdvanced ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    Threshold &amp; Batas Hasil
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div
                  className={cn(
                    "grid gap-4",
                    isV2 ? "sm:grid-cols-2" : "sm:grid-cols-3"
                  )}
                >
                  {visibleGroups.map((group) => {
                    const allChecked = group.items.every((i) =>
                      selectedMethods.includes(i.id)
                    );
                    return (
                      <div
                        key={group.id}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text)]">
                            {group.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleGroup(group.items)}
                            className="text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                          >
                            {allChecked ? "Unselect All" : "Select All"}
                          </button>
                        </div>
                        <div className="space-y-1.5">
                          {group.items.map((item) => (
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
                              <span>{item.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {showAdvanced && (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      {(
                        [
                          ["word2vec", "Threshold Word2Vec"],
                          ["fasttext", "Threshold FastText"],
                          ["glove", "Threshold GloVe"],
                          ["ensemble", "Threshold Ensemble"],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[var(--text)]">
                              {label}
                            </span>
                            <span className="rounded bg-[var(--primary-soft)] px-1.5 py-0.5 font-mono font-semibold text-[var(--primary)]">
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
                        className="text-xs font-medium text-[var(--text)]"
                      >
                        Batas Hasil (0 = Tanpa Batas):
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

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[var(--text-muted)]">
                    {selectedMethods.length} metode dipilih
                    {isAdmin
                      ? " · hasil akan otomatis disimpan & dicatat di log."
                      : " · hasil uji tidak disimpan ke database."}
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
                    Jalankan Evaluasi
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Card 3: Hasil Evaluasi */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    Hasil Evaluasi
                  </h2>
                  {displayRows && (
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {displayRows.isLive
                        ? displayRows.savedFlag
                          ? "Hasil terbaru (tersimpan ke database)"
                          : "Hasil simulasi publik (belum disimpan)"
                        : displayRows.evaluatedAt
                        ? `Hasil tersimpan terakhir: ${formatDateTime(displayRows.evaluatedAt)}`
                        : "Hasil tersimpan"}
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
                      CSV (Excel)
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
            </CardHeader>
            <CardContent className="space-y-4">
              {!displayRows ? (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  Belum ada hasil evaluasi. Pilih query dan klik{" "}
                  <strong>Jalankan Evaluasi</strong>.
                </p>
              ) : (
                <>
                  {/* KPI Summary */}
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/30">
                      <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        <Trophy className="h-3.5 w-3.5" />
                        Metode Terbaik
                      </p>
                      <p className="mt-1 truncate text-xs font-bold text-[var(--text)]">
                        {displayRows.summary.best_label || "-"}
                      </p>
                      <p className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                        F1:{" "}
                        {displayRows.summary.best_f1 !== null
                          ? displayRows.summary.best_f1.toFixed(4)
                          : "-"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Rata-rata Precision
                      </p>
                      <p className="mt-1 font-mono text-lg font-bold text-[var(--text)]">
                        {displayRows.summary.avg_precision !== null
                          ? displayRows.summary.avg_precision.toFixed(4)
                          : "-"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Rata-rata Recall
                      </p>
                      <p className="mt-1 font-mono text-lg font-bold text-[var(--text)]">
                        {displayRows.summary.avg_recall !== null
                          ? displayRows.summary.avg_recall.toFixed(4)
                          : "-"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Rata-rata F1-Score
                      </p>
                      <p className="mt-1 font-mono text-lg font-bold text-[var(--primary)]">
                        {displayRows.summary.avg_f1 !== null
                          ? displayRows.summary.avg_f1.toFixed(4)
                          : "-"}
                      </p>
                    </div>
                  </div>

                  {/* Results Table */}
                  <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Metode</th>
                          <th className="px-3 py-2.5 text-center font-semibold">
                            Threshold
                          </th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">
                            TP
                          </th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">
                            FP
                          </th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">
                            FN
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Precision
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Recall
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            F1
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Waktu
                          </th>
                          <th className="px-3 py-2.5 text-right font-semibold">
                            Ditemukan
                          </th>
                          <th className="px-3 py-2.5 text-center font-semibold">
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
                                  ? "bg-emerald-50/70 font-semibold dark:bg-emerald-950/30"
                                  : "hover:bg-[var(--surface-muted)]/30"
                              )}
                            >
                              <td className="px-3 py-2.5 text-[var(--text)]">
                                <div className="flex items-center gap-1.5">
                                  <span>{r.label}</span>
                                  {isBest && (
                                    <Badge variant="emerald">Terbaik</Badge>
                                  )}
                                </div>
                                {r.expanded_queries &&
                                  r.expanded_queries.length > 1 && (
                                    <p className="mt-0.5 text-[10px] font-normal text-[var(--text-muted)]">
                                      Ekspansi: {r.expanded_queries.slice(1, 6).join(", ")}
                                      {r.expanded_queries.length > 6 ? "…" : ""}
                                    </p>
                                  )}
                                {r.error && (
                                  <p className="mt-0.5 text-[11px] font-normal text-red-600 dark:text-red-400">
                                    {r.error}
                                  </p>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-center font-mono text-[var(--text-muted)]">
                                {r.threshold_used !== null
                                  ? r.threshold_used.toFixed(2)
                                  : "-"}
                              </td>
                              {r.error ? (
                                <td
                                  colSpan={9}
                                  className="px-3 py-2.5 text-center text-[11px] font-normal text-[var(--text-muted)]"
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
                                  <td className="px-3 py-2.5 text-right font-mono">
                                    {r.precision.toFixed(4)}
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono">
                                    {r.recall.toFixed(4)}
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono text-[var(--primary)]">
                                    {r.f1.toFixed(4)}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[var(--text-muted)]">
                                    <span className="inline-flex items-center gap-0.5">
                                      <Clock className="h-3 w-3" />
                                      {r.exec_time_ms.toFixed(1)} ms
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono">
                                    {r.total_found}
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    {r.liveRef ? (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                          setFoundModalResult(r.liveRef)
                                        }
                                        className="h-7 px-2.5 text-[11px]"
                                      >
                                        Lihat
                                      </Button>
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
            </CardContent>
          </Card>

          {/* Card 4: Teori Evaluasi */}
          <Card className="border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <CardContent className="space-y-2 text-xs text-[var(--text-muted)]">
              <p className="font-semibold text-[var(--primary)]">
                Teori Evaluasi Pencarian (Information Retrieval)
              </p>
              <ul className="list-disc space-y-1 pl-4">
                <li>
                  <strong className="text-[var(--text)]">Precision</strong> = TP
                  / (TP + FP) — proporsi ayat yang ditemukan benar dari seluruh
                  hasil yang dikembalikan.
                </li>
                <li>
                  <strong className="text-[var(--text)]">Recall</strong> = TP /
                  (TP + FN) — proporsi ayat relevan yang berhasil ditemukan dari
                  seluruh ground truth.
                </li>
                <li>
                  <strong className="text-[var(--text)]">F1-Score</strong> = 2 ×
                  (Precision × Recall) / (Precision + Recall) — rata-rata
                  harmonis Precision dan Recall.
                </li>
              </ul>
              <p className="pt-1">
                <strong>TP</strong>: True Positive (relevan &amp; ditemukan) ·{" "}
                <strong>FP</strong>: False Positive (tidak relevan namun
                ditemukan) · <strong>FN</strong>: False Negative (relevan namun
                tidak ditemukan).
              </p>
            </CardContent>
          </Card>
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
        title="Ubah Query Evaluasi"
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
            <Button type="submit" disabled={savingEdit || !editQueryText.trim()}>
              {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!deletingQuery}
        onClose={() => setDeletingQuery(null)}
        title="Hapus Query Evaluasi?"
        description={`Query "${deletingQuery?.text}" beserta seluruh ayat relevan, riwayat hasil, dan log akan dihapus permanen.`}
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
            Hapus Permanen
          </Button>
        </div>
      </Modal>

      <Modal
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Reset Ayat Relevan?"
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
            Reset Semua
          </Button>
        </div>
      </Modal>
    </div>
  );
}

