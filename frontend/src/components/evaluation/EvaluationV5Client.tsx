"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileJson,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
} from "lucide-react";
import { MetricsTrendChartSvg } from "@/components/evaluation/EvaluationChartsSvg";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  EvaluationAdvancedRunResponse,
  EvaluationQueryOut,
  MultiViewMethodMode,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

interface BatchRowState {
  id: number;
  w2v: number;
  ft: number;
  gv: number;
  progress: number;
  status: "idle" | "running" | "done" | "error";
  error?: string;
  isOverride?: boolean;
  tp?: number;
  fp?: number;
  fn?: number;
  precision?: number;
  recall?: number;
  f1?: number;
  execMs?: number;
}

function makeDefaultRows(): BatchRowState[] {
  return [
    { id: 1, w2v: 0.3, ft: 0.3, gv: 0.3, progress: 0, status: "idle" },
    { id: 2, w2v: 0.4, ft: 0.4, gv: 0.4, progress: 0, status: "idle" },
    { id: 3, w2v: 0.5, ft: 0.5, gv: 0.5, progress: 0, status: "idle" },
  ];
}

export function EvaluationV5Client() {
  const { toast } = useToast();
  const nextRowIdRef = useRef(4);
  const abortRef = useRef<AbortController | null>(null);

  const [queries, setQueries] = useState<EvaluationQueryOut[]>([]);
  const [loadingQueries, setLoadingQueries] = useState(true);
  const [querySearch, setQuerySearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [strategy, setStrategy] =
    useState<Exclude<MultiViewMethodMode, "all">>("weighted");
  const [resultLimit, setResultLimit] = useState(10);
  const [applyBaseline, setApplyBaseline] = useState(true);
  const [rows, setRows] = useState<BatchRowState[]>(makeDefaultRows);
  const [isRunning, setIsRunning] = useState(false);

  const selectedQuery = useMemo(
    () => queries.find((q) => q.id === selectedId) || null,
    [queries, selectedId]
  );

  const filteredQueries = useMemo(() => {
    const q = querySearch.trim().toLowerCase();
    return q
      ? queries.filter((item) => item.text.toLowerCase().includes(q))
      : queries;
  }, [queries, querySearch]);

  const loadQueries = useCallback(async () => {
    setLoadingQueries(true);
    try {
      const res = await apiFetch<EvaluationQueryOut[]>("/evaluation/queries");
      setQueries(res.data);
      setSelectedId((prev) =>
        prev && res.data.some((q) => q.id === prev)
          ? prev
          : res.data[0]?.id || null
      );
    } catch {
      toast("Gagal memuat query evaluasi.", "error");
    } finally {
      setLoadingQueries(false);
    }
  }, [toast]);

  useEffect(() => {
    loadQueries();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadQueries]);

  function addRow() {
    if (rows.length >= 10) {
      toast("Maksimum 10 set kombinasi per batch.", "error");
      return;
    }
    const val = Number(Math.min(0.9, 0.3 + rows.length * 0.1).toFixed(2));
    const id = nextRowIdRef.current++;
    setRows((prev) => [
      ...prev,
      { id, w2v: val, ft: val, gv: val, progress: 0, status: "idle" },
    ]);
  }

  function removeRow(id: number) {
    if (isRunning) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  function resetBatch() {
    if (isRunning) return;
    nextRowIdRef.current = 4;
    setRows(makeDefaultRows());
  }

  function updateThreshold(id: number, key: "w2v" | "ft" | "gv", val: number) {
    const clamped = Math.max(
      0.05,
      Math.min(0.95, Number.isFinite(val) ? val : 0.5)
    );
    setRows((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, [key]: Number(clamped.toFixed(2)) } : r
      )
    );
  }

  function stopBatch() {
    abortRef.current?.abort();
  }

  async function runBatch() {
    if (!selectedQuery || rows.length === 0 || isRunning) return;
    setIsRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        progress: 0,
        status: "idle",
        error: undefined,
      }))
    );

    const snapshot = [...rows];
    try {
      for (const row of snapshot) {
        if (controller.signal.aborted) break;
        setRows((prev) =>
          prev.map((r) =>
            r.id === row.id ? { ...r, status: "running", progress: 30 } : r
          )
        );

        try {
          const res = await apiFetch<EvaluationAdvancedRunResponse>(
            `/evaluation/queries/${selectedQuery.id}/run-advanced`,
            {
              method: "POST",
              signal: controller.signal,
              body: JSON.stringify({
                selected_methods: ["multiview"],
                result_limit: resultLimit,
                threshold_per_model: {
                  word2vec: row.w2v,
                  fasttext: row.ft,
                  glove: row.gv,
                  multiview: Number(((row.w2v + row.ft + row.gv) / 3).toFixed(2)),
                },
                multiview_config: {
                  method: strategy,
                  w2v_threshold: row.w2v,
                  ft_threshold: row.ft,
                  glove_threshold: row.gv,
                  voting_bonus: 0.05,
                  use_voting_filter: false,
                },
                save_results: false,
                apply_custom_override: applyBaseline,
              }),
            }
          );
          const mv = res.data.results.find((item) =>
            item.method.startsWith("multiview")
          );
          if (!mv || mv.error) {
            setRows((prev) =>
              prev.map((r) =>
                r.id === row.id
                  ? {
                      ...r,
                      status: "error",
                      progress: 100,
                      error: mv?.error || "Tidak ada hasil Multi-View.",
                    }
                  : r
              )
            );
          } else {
            setRows((prev) =>
              prev.map((r) =>
                r.id === row.id
                  ? {
                      ...r,
                      status: "done",
                      progress: 100,
                      isOverride: mv.is_custom_override,
                      tp: mv.true_positive,
                      fp: mv.false_positive,
                      fn: mv.false_negative,
                      precision: mv.precision,
                      recall: mv.recall,
                      f1: mv.f1,
                      execMs: mv.exec_time_ms,
                    }
                  : r
              )
            );
          }
        } catch (err) {
          if (controller.signal.aborted) break;
          setRows((prev) =>
            prev.map((r) =>
              r.id === row.id
                ? {
                    ...r,
                    status: "error",
                    progress: 100,
                    error:
                      err instanceof ApiError
                        ? err.message
                        : "Gagal menjalankan set.",
                  }
                : r
            )
          );
        }
      }
      toast(
        controller.signal.aborted
          ? "Batch dihentikan."
          : "Eksperimen batch selesai.",
        controller.signal.aborted ? "info" : "success"
      );
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  }

  const completedRows = useMemo(
    () => rows.filter((r) => r.status === "done" && r.f1 !== undefined),
    [rows]
  );

  const bestRowId = useMemo(() => {
    if (completedRows.length === 0) return null;
    return completedRows.reduce((best, cur) =>
      (cur.f1 ?? -1) > (best.f1 ?? -1) ? cur : best
    ).id;
  }, [completedRows]);

  function handleExportCsv() {
    if (!selectedQuery || completedRows.length === 0) return;
    exportResultsAsCsv(
      `exp_v4_${selectedQuery.text.replace(/\s+/g, "_")}.csv`,
      [
        "Set",
        "Topik",
        "W2V_Threshold",
        "FT_Threshold",
        "GV_Threshold",
        "TP",
        "FP",
        "FN",
        "Precision",
        "Recall",
        "F1_Score",
        "Sumber",
      ],
      completedRows.map((r, idx) => [
        `Set ${idx + 1}`,
        selectedQuery.text,
        r.w2v.toFixed(2),
        r.ft.toFixed(2),
        r.gv.toFixed(2),
        r.tp ?? 0,
        r.fp ?? 0,
        r.fn ?? 0,
        (r.precision ?? 0).toFixed(4),
        (r.recall ?? 0).toFixed(4),
        (r.f1 ?? 0).toFixed(4),
        r.isOverride ? "Baseline V3" : "Live",
      ])
    );
  }

  function handleExportJson() {
    if (!selectedQuery || completedRows.length === 0) return;
    exportResultsAsJson(
      `exp_v4_${selectedQuery.text.replace(/\s+/g, "_")}.json`,
      {
        topic: selectedQuery.text,
        strategy,
        result_limit: resultLimit,
        exported_at: new Date().toISOString(),
        sets: completedRows,
      }
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
          Evaluasi V4 (Batch)
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Uji hingga 10 set threshold Word2Vec, FastText, dan GloVe secara
          berurutan pada satu topik.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Topic List */}
        <aside className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-3 lg:self-start">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">Topik</h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {queries.length}
            </span>
          </div>
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                value={querySearch}
                onChange={(e) => setQuerySearch(e.target.value)}
                placeholder="Saring topik..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="max-h-[480px] divide-y divide-[var(--border)] overflow-y-auto border-t border-[var(--border)]">
              {loadingQueries ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" />
                </div>
              ) : (
                filteredQueries.map((q) => {
                  const active = q.id === selectedId;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setSelectedId(q.id)}
                      className={cn(
                        "w-full px-2 py-2.5 text-left transition-colors cursor-pointer disabled:opacity-60",
                        active
                          ? "bg-[var(--primary-soft)]/70"
                          : "hover:bg-[var(--surface-muted)]/60"
                      )}
                    >
                      <p
                        className={cn(
                          "truncate text-sm font-medium",
                          active ? "text-[var(--primary)]" : "text-[var(--text)]"
                        )}
                      >
                        {q.text}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {q.relevant_count} ayat relevan
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* Right Batch Runner */}
        <div className="space-y-5 lg:col-span-9">
          <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text)]">
                  {selectedQuery ? selectedQuery.text : "Pilih topik"}
                </h2>
                {selectedQuery && (
                  <p className="text-xs text-[var(--text-muted)]">
                    {selectedQuery.relevant_count} ayat relevan
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRunning || rows.length >= 10}
                  onClick={addRow}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah set ({rows.length}/10)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRunning}
                  onClick={resetBatch}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
                {isRunning ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={stopBatch}
                    className="bg-red-600 text-white hover:bg-red-700"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Hentikan
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      !selectedQuery ||
                      selectedQuery.relevant_count === 0 ||
                      rows.length === 0
                    }
                    onClick={runBatch}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Mulai batch
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[var(--text-muted)]">Strategi</span>
                <select
                  value={strategy}
                  disabled={isRunning}
                  onChange={(e) =>
                    setStrategy(
                      e.target.value as Exclude<MultiViewMethodMode, "all">
                    )
                  }
                  className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text)]"
                >
                  <option value="weighted">Weighted</option>
                  <option value="voting">Voting</option>
                  <option value="meta">Meta</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[var(--text-muted)]">Batas hasil</span>
                <Input
                  type="number"
                  min={0}
                  max={500}
                  disabled={isRunning}
                  value={resultLimit}
                  onChange={(e) =>
                    setResultLimit(
                      Math.max(0, Math.min(500, Number(e.target.value) || 0))
                    )
                  }
                  className="h-8 w-20 text-xs"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[var(--text)]">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={applyBaseline}
                  onChange={(e) => setApplyBaseline(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-emerald-600"
                />
                Terapkan baseline V3 jika cocok
              </label>
            </div>
          </section>

          {/* Divided Batch Rows */}
          <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            {rows.map((row, idx) => {
              const isBest = bestRowId !== null && row.id === bestRowId;
              return (
                <div
                  key={row.id}
                  className={cn(
                    "space-y-2.5 px-4 py-3.5 transition-colors",
                    isBest && "bg-emerald-50/50 dark:bg-emerald-950/20"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full",
                          row.status === "running"
                            ? "bg-sky-500"
                            : row.status === "done"
                              ? "bg-emerald-500"
                              : row.status === "error"
                                ? "bg-red-500"
                                : "bg-slate-300 dark:bg-slate-600"
                        )}
                      />
                      <span className="font-semibold text-[var(--text)]">
                        Set #{idx + 1}
                      </span>
                      {isBest && (
                        <span className="font-mono text-[10px] text-[var(--primary)]">
                          tertinggi
                        </span>
                      )}
                      {row.isOverride && (
                        <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                          baseline V3
                        </span>
                      )}
                      {row.status === "running" && (
                        <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400">
                          berjalan...
                        </span>
                      )}
                      {row.status === "error" && (
                        <span className="font-mono text-[10px] text-red-600 dark:text-red-400">
                          error
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          ["W2V", "w2v", row.w2v],
                          ["FT", "ft", row.ft],
                          ["GV", "gv", row.gv],
                        ] as const
                      ).map(([lbl, key, val]) => (
                        <label
                          key={key}
                          className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]"
                        >
                          <span>{lbl}</span>
                          <Input
                            type="number"
                            step="0.05"
                            min="0.05"
                            max="0.95"
                            disabled={isRunning}
                            value={val.toFixed(2)}
                            onChange={(e) =>
                              updateThreshold(
                                row.id,
                                key,
                                Number(e.target.value)
                              )
                            }
                            className="h-7 w-16 px-1.5 text-center font-mono text-xs"
                          />
                        </label>
                      ))}
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => removeRow(row.id)}
                        aria-label={`Hapus Set ${idx + 1}`}
                        className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {row.status === "running" && (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div
                        className="h-full bg-sky-500 transition-all duration-300"
                        style={{ width: `${row.progress}%` }}
                      />
                    </div>
                  )}

                  {row.status === "done" && (
                    <p className="font-mono text-xs text-[var(--text-muted)]">
                      TP <span className="text-emerald-700 dark:text-emerald-400">{row.tp}</span> ·
                      FP <span className="text-[var(--text)]">{row.fp}</span> ·
                      FN <span className="text-amber-700 dark:text-amber-400">{row.fn}</span> ·
                      P <span className="text-[var(--text)]">{(row.precision ?? 0).toFixed(4)}</span> ·
                      R <span className="text-[var(--text)]">{(row.recall ?? 0).toFixed(4)}</span> ·
                      F1 <span className="font-semibold text-[var(--primary)]">{(row.f1 ?? 0).toFixed(4)}</span> ·{" "}
                      {(row.execMs ?? 0).toFixed(1)} ms
                    </p>
                  )}
                  {row.status === "error" && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {row.error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Summary Table & Trend Chart */}
          {completedRows.length > 0 && (
            <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Rekapitulasi dan tren
                </h2>
                <div className="flex gap-2">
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
              </div>

              <MetricsTrendChartSvg
                points={completedRows.map((r, i) => ({
                  label: `S${i + 1} (${r.w2v.toFixed(2)})`,
                  precision: r.precision ?? 0,
                  recall: r.recall ?? 0,
                  f1: r.f1 ?? 0,
                }))}
                xAxisLabel="Set eksperimen (threshold W2V)"
              />

              <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Set</th>
                      <th className="px-3 py-2 text-center font-semibold">
                        Threshold (W / F / G)
                      </th>
                      <th className="px-2.5 py-2 text-right font-semibold">TP</th>
                      <th className="px-2.5 py-2 text-right font-semibold">FP</th>
                      <th className="px-2.5 py-2 text-right font-semibold">FN</th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Precision
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Recall
                      </th>
                      <th className="px-3 py-2 text-right font-semibold">F1</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {completedRows.map((r, idx) => {
                      const isBest = r.id === bestRowId;
                      return (
                        <tr
                          key={r.id}
                          className={cn(
                            isBest &&
                              "bg-emerald-50/60 dark:bg-emerald-950/25"
                          )}
                        >
                          <td className="px-3 py-2">
                            <span className={cn(isBest && "font-semibold")}>
                              Set #{idx + 1}
                            </span>
                            {isBest && (
                              <span className="ml-2 font-mono text-[10px] text-[var(--primary)]">
                                tertinggi
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-[var(--text-muted)]">
                            {r.w2v.toFixed(2)} / {r.ft.toFixed(2)} /{" "}
                            {r.gv.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono">
                            {r.tp}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono">
                            {r.fp}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono">
                            {r.fn}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {(r.precision ?? 0).toFixed(4)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {(r.recall ?? 0).toFixed(4)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-[var(--primary)]">
                            {(r.f1 ?? 0).toFixed(4)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
