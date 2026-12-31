"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Loader2,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { CustomRulesModal } from "@/components/evaluation/CustomRulesModal";
import { EvaluationLogsModal } from "@/components/evaluation/EvaluationLogsModal";
import { ImportVersesModal } from "@/components/evaluation/ImportVersesModal";
import { RelevantVersesModal } from "@/components/evaluation/RelevantVersesModal";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import {
  exportResultsAsCsv,
  exportResultsAsJson,
  exportTextFile,
} from "@/lib/export";
import type {
  AdminEvalDatasetItem,
  AdminEvalDatasetOverview,
  BenchmarkReportResponse,
  EvalMethodType,
} from "@/lib/types/api";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";

const METHOD_COLUMNS: Array<{ id: EvalMethodType; short: string; label: string }> = [
  { id: "word2vec", short: "W2V", label: "Word2Vec" },
  { id: "fasttext", short: "FT", label: "FastText" },
  { id: "glove", short: "GV", label: "GloVe" },
  { id: "multiview", short: "MV", label: "Multi-View" },
];

function escapeLatex(raw: string): string {
  return raw
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([%&_#$])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function buildMarkdownReport(report: BenchmarkReportResponse): string {
  const s = report.settings_snapshot;
  const thresholdLine = `w2v=${s.threshold_word2vec.toFixed(2)}, ft=${s.threshold_fasttext.toFixed(2)}, glove=${s.threshold_glove.toFixed(2)}, multiview=${s.threshold_multiview.toFixed(2)}`;
  const modelLines = report.models_snapshot
    .map(
      (m) =>
        `- ${m.name} (${m.id}): ${m.ready ? `${m.dimension}D, ${m.vocab_size} vocab, ${m.verse_count} ayat` : "offline"}`
    )
    .join("\n");

  const macroHeader =
    "| Model | Query | Avg Precision | Avg Recall | Avg F1 | TP / FP / FN | Avg ms | Menang |\n| --- | ---: | ---: | ---: | ---: | :---: | ---: | ---: |";
  const macroRows = report.method_aggregates
    .map(
      (agg) =>
        `| ${agg.label} | ${agg.queries_evaluated} | ${agg.avg_precision.toFixed(4)} | ${agg.avg_recall.toFixed(4)} | ${agg.avg_f1.toFixed(4)} | ${agg.total_tp} / ${agg.total_fp} / ${agg.total_fn} | ${agg.avg_exec_time_ms.toFixed(2)} | ${agg.best_query_count} |`
    )
    .join("\n");

  const perQueryHeader =
    "| Query | Ground Truth | W2V F1 | FT F1 | GV F1 | MV F1 | Terbaik |\n| --- | ---: | ---: | ---: | ---: | ---: | --- |";
  const perQueryRows = report.per_query
    .map((q) => {
      const f1 = (m: EvalMethodType) =>
        q.latest_scores[m] ? q.latest_scores[m].f1.toFixed(4) : "-";
      return `| ${q.text.replace(/\|/g, "\\|")} | ${q.relevant_count} | ${f1("word2vec")} | ${f1("fasttext")} | ${f1("glove")} | ${f1("multiview")} | ${q.best_method || "-"} |`;
    })
    .join("\n");

  return [
    "# Laporan Benchmark QuranSemantic v2",
    "",
    `- Dihasilkan: ${report.generated_at}`,
    `- Total query: ${report.query_count} (${report.evaluated_query_count} dievaluasi)`,
    `- Threshold aktif: ${thresholdLine}`,
    `- Bobot Multi-View: w2v=${s.combo_weight_w2v.toFixed(2)}, ft=${s.combo_weight_ft.toFixed(2)}, glove=${s.combo_weight_glove.toFixed(2)}, bonus=${s.combo_voting_bonus.toFixed(2)}`,
    "",
    "## Snapshot Model",
    modelLines,
    "",
    "## Ringkasan Macro Average",
    macroHeader,
    macroRows,
    "",
    "## Matriks F1 per Query",
    perQueryHeader,
    perQueryRows,
    "",
  ].join("\n");
}

function buildLatexReport(report: BenchmarkReportResponse): string {
  const s = report.settings_snapshot;
  const captionThresholds = `w2v=${s.threshold_word2vec.toFixed(2)}, ft=${s.threshold_fasttext.toFixed(2)}, glove=${s.threshold_glove.toFixed(2)}, mv=${s.threshold_multiview.toFixed(2)}`;

  const macroRows = report.method_aggregates
    .map(
      (agg) =>
        `  ${escapeLatex(agg.label)} & ${agg.queries_evaluated} & ${agg.avg_precision.toFixed(4)} & ${agg.avg_recall.toFixed(4)} & ${agg.avg_f1.toFixed(4)} & ${agg.total_tp}/${agg.total_fp}/${agg.total_fn} & ${agg.avg_exec_time_ms.toFixed(1)} & ${agg.best_query_count} \\\\`
    )
    .join("\n");

  const perQueryRows = report.per_query
    .map((q) => {
      const f1 = (m: EvalMethodType) =>
        q.latest_scores[m] ? q.latest_scores[m].f1.toFixed(4) : "-";
      return `  ${escapeLatex(q.text)} & ${q.relevant_count} & ${f1("word2vec")} & ${f1("fasttext")} & ${f1("glove")} & ${f1("multiview")} \\\\`;
    })
    .join("\n");

  return [
    "\\begin{table}[htbp]",
    "\\centering",
    `\\caption{Ringkasan Macro Average Benchmark QuranSemantic v2 (${escapeLatex(captionThresholds)})}`,
    "\\label{tab:benchmark-macro}",
    "\\begin{tabular}{lrrrrrrr}",
    "\\hline",
    "Model & Query & Precision & Recall & F1 & TP/FP/FN & Latency (ms) & Menang \\\\",
    "\\hline",
    macroRows,
    "\\hline",
    "\\end{tabular}",
    "\\end{table}",
    "",
    "\\begin{table}[htbp]",
    "\\centering",
    "\\caption{Skor F1 per Query Evaluasi}",
    "\\label{tab:benchmark-per-query}",
    "\\begin{tabular}{lrrrrr}",
    "\\hline",
    "Query & GT & W2V F1 & FT F1 & GV F1 & MV F1 \\\\",
    "\\hline",
    perQueryRows,
    "\\hline",
    "\\end{tabular}",
    "\\end{table}",
    "",
  ].join("\n");
}

export default function AdminEvaluationDatasetPage() {
  const { toast } = useToast();

  const [dataset, setDataset] = useState<AdminEvalDatasetOverview | null>(null);
  const [report, setReport] = useState<BenchmarkReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchFilter, setSearchFilter] = useState("");
  const [runningAll, setRunningAll] = useState(false);
  const [copiedLatex, setCopiedLatex] = useState(false);

  // Modals state
  const [createOpen, setCreateOpen] = useState(false);
  const [newQueryText, setNewQueryText] = useState("");
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState<AdminEvalDatasetItem | null>(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminEvalDatasetItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [versesModalQuery, setVersesModalQuery] =
    useState<AdminEvalDatasetItem | null>(null);
  const [importModalQuery, setImportModalQuery] =
    useState<AdminEvalDatasetItem | null>(null);
  const [logsModalQuery, setLogsModalQuery] =
    useState<AdminEvalDatasetItem | null>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dsRes, repRes] = await Promise.all([
        apiFetch<AdminEvalDatasetOverview>("/admin/evaluation/dataset"),
        apiFetch<BenchmarkReportResponse>("/admin/evaluation/benchmark-report"),
      ]);
      setDataset(dsRes.data);
      setReport(repRes.data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat dataset evaluasi dan laporan benchmark."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredQueries = useMemo(() => {
    const items = dataset?.queries || [];
    const q = searchFilter.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.text.toLowerCase().includes(q) ||
        item.relevant_refs.some((ref) => ref.includes(q))
    );
  }, [dataset, searchFilter]);

  const bestMacro = useMemo(() => {
    const aggs = (report?.method_aggregates || []).filter(
      (a) => a.queries_evaluated > 0
    );
    if (aggs.length === 0) return null;
    return aggs.reduce((best, cur) =>
      cur.avg_f1 > best.avg_f1 ? cur : best
    );
  }, [report]);

  async function handleRunBenchmarkAll() {
    setRunningAll(true);
    try {
      const res = await apiFetch<BenchmarkReportResponse>(
        "/admin/evaluation/benchmark-run-all",
        {
          method: "POST",
          body: JSON.stringify({ save_results: true, result_limit: 0 }),
        }
      );
      setReport(res.data);
      const dsRes = await apiFetch<AdminEvalDatasetOverview>(
        "/admin/evaluation/dataset"
      );
      setDataset(dsRes.data);
      toast(
        `Benchmark selesai untuk ${res.data.evaluated_query_count} query.`,
        "success"
      );
    } catch (err) {
      toast(
        err instanceof ApiError
          ? err.message
          : "Gagal menjalankan benchmark massal.",
        "error"
      );
    } finally {
      setRunningAll(false);
    }
  }

  async function handleCreateQuery(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newQueryText.trim();
    if (!cleaned) return;
    setCreating(true);
    try {
      await apiFetch("/evaluation/queries", {
        method: "POST",
        body: JSON.stringify({ text: cleaned }),
      });
      toast(`Query "${cleaned}" ditambahkan.`, "success");
      setNewQueryText("");
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menambah query.",
        "error"
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateQuery(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const cleaned = editText.trim();
    if (!cleaned) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/evaluation/queries/${editTarget.id}`, {
        method: "PUT",
        body: JSON.stringify({ text: cleaned }),
      });
      toast("Query evaluasi diperbarui.", "success");
      setEditTarget(null);
      await loadData();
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
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/evaluation/queries/${deleteTarget.id}`, {
        method: "DELETE",
      });
      toast(`Query "${deleteTarget.text}" dihapus.`, "success");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menghapus query.",
        "error"
      );
    } finally {
      setDeleting(false);
    }
  }

  function handleExportBenchmarkCsv() {
    if (!report) return;
    const headers = [
      "query",
      "relevant_count",
      "method",
      "precision",
      "recall",
      "f1",
      "tp",
      "fp",
      "fn",
      "threshold_used",
      "exec_time_ms",
      "evaluated_at",
    ];
    const rows: Array<Array<unknown>> = [];
    for (const q of report.per_query) {
      for (const col of METHOD_COLUMNS) {
        const sc = q.latest_scores[col.id];
        if (!sc) continue;
        rows.push([
          q.text,
          q.relevant_count,
          col.id,
          sc.precision.toFixed(4),
          sc.recall.toFixed(4),
          sc.f1.toFixed(4),
          sc.true_positive,
          sc.false_positive,
          sc.false_negative,
          sc.threshold_used !== null ? sc.threshold_used.toFixed(2) : "",
          sc.exec_time_ms.toFixed(2),
          sc.evaluated_at || "",
        ]);
      }
    }
    exportResultsAsCsv("benchmark-quransemantic.csv", headers, rows);
  }

  function handleExportBenchmarkJson() {
    if (!report) return;
    exportResultsAsJson("benchmark-reproducibility-pack.json", report);
  }

  function handleExportBenchmarkMarkdown() {
    if (!report) return;
    exportTextFile(
      "benchmark-quransemantic.md",
      buildMarkdownReport(report),
      "text/markdown;charset=utf-8"
    );
  }

  function handleExportBenchmarkLatex() {
    if (!report) return;
    exportTextFile(
      "benchmark-quransemantic.tex",
      buildLatexReport(report),
      "application/x-tex;charset=utf-8"
    );
  }

  async function handleCopyLatex() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildLatexReport(report));
      setCopiedLatex(true);
      toast("Tabel LaTeX disalin ke clipboard.", "success");
      setTimeout(() => setCopiedLatex(false), 2000);
    } catch {
      toast("Gagal menyalin ke clipboard.", "error");
    }
  }

  function handleExportGroundTruthJson() {
    if (!dataset) return;
    exportResultsAsJson("ground-truth-dataset.json", {
      total_queries: dataset.total_queries,
      total_relevant_verses: dataset.total_relevant_verses,
      queries: dataset.queries.map((q) => ({
        id: q.id,
        text: q.text,
        relevant_count: q.relevant_count,
        relevant_refs: q.relevant_refs,
      })),
    });
  }

  function handleExportGroundTruthCsv() {
    if (!dataset) return;
    const rows = dataset.queries.map((q) => [
      q.id,
      q.text,
      q.relevant_count,
      q.relevant_refs.join("; "),
    ]);
    exportResultsAsCsv(
      "ground-truth-dataset.csv",
      ["id", "query", "relevant_count", "relevant_refs"],
      rows
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !dataset || !report) {
    return (
      <Alert variant="error" title="Gagal memuat halaman dataset evaluasi">
        {error || "Data tidak tersedia."}
      </Alert>
    );
  }

  const s = report.settings_snapshot;

  return (
    <div className="space-y-6">
      {/* Divided KPI strip */}
      <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Query evaluasi</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(dataset.total_queries)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {formatNumber(report.evaluated_query_count)} sudah dievaluasi
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Total ground truth</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(dataset.total_relevant_verses)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            Pasangan query-ayat
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Aturan baseline V3</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(dataset.total_custom_rules)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            Override parameter topik
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">
            Rata-rata F1 tertinggi
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--primary)]">
            {bestMacro ? bestMacro.avg_f1.toFixed(4) : "-"}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {bestMacro ? bestMacro.label : "Belum ada hasil benchmark"}
          </p>
        </div>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah query
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRulesModalOpen(true)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Aturan baseline V3
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportGroundTruthCsv}
          >
            <Download className="h-3.5 w-3.5" />
            GT CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportGroundTruthJson}
          >
            <Download className="h-3.5 w-3.5" />
            GT JSON
          </Button>
        </div>

        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={runningAll || dataset.total_queries === 0}
          onClick={handleRunBenchmarkAll}
        >
          {runningAll ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {runningAll
            ? "Menjalankan benchmark..."
            : "Jalankan benchmark semua query"}
        </Button>
      </div>

      {/* Section 1: Benchmark Summary & Reproducibility Pack */}
      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Ringkasan benchmark &amp; ekspor laporan
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Macro average lintas query dengan snapshot threshold dan metadata
              model aktif.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportBenchmarkCsv}
            >
              CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportBenchmarkJson}
            >
              JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportBenchmarkMarkdown}
            >
              Markdown
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportBenchmarkLatex}
            >
              LaTeX
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCopyLatex}
            >
              {copiedLatex ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Salin LaTeX
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Model</th>
                <th className="px-4 py-2.5 text-right font-semibold">Query</th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  Avg Precision
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  Avg Recall
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">Avg F1</th>
                <th className="px-4 py-2.5 text-center font-semibold">
                  TP / FP / FN
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  Rata-rata ms
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">Menang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {report.method_aggregates.map((agg) => {
                const isBest =
                  bestMacro !== null && agg.method === bestMacro.method;
                return (
                  <tr key={agg.method}>
                    <td className="px-4 py-2.5 font-medium text-[var(--text)]">
                      {agg.label}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                      {agg.queries_evaluated}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[var(--text)]">
                      {agg.queries_evaluated > 0
                        ? agg.avg_precision.toFixed(4)
                        : "-"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[var(--text)]">
                      {agg.queries_evaluated > 0
                        ? agg.avg_recall.toFixed(4)
                        : "-"}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-2.5 text-right font-mono",
                        isBest
                          ? "font-bold text-emerald-700 dark:text-emerald-400"
                          : "text-[var(--text)]"
                      )}
                    >
                      {agg.queries_evaluated > 0 ? agg.avg_f1.toFixed(4) : "-"}
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono text-[var(--text-muted)]">
                      {agg.total_tp} / {agg.total_fp} / {agg.total_fn}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                      {agg.queries_evaluated > 0
                        ? `${agg.avg_exec_time_ms.toFixed(1)} ms`
                        : "-"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                      {agg.best_query_count}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] bg-[var(--surface-muted)]/50 px-5 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
          <span>
            Threshold aktif: w2v {s.threshold_word2vec.toFixed(2)} · ft{" "}
            {s.threshold_fasttext.toFixed(2)} · glove{" "}
            {s.threshold_glove.toFixed(2)} · mv{" "}
            {s.threshold_multiview.toFixed(2)}
          </span>
          <span>
            Bobot MV: {s.combo_weight_w2v.toFixed(2)} /{" "}
            {s.combo_weight_ft.toFixed(2)} / {s.combo_weight_glove.toFixed(2)}
          </span>
          <span>
            Model siap:{" "}
            {report.models_snapshot
              .filter((m) => m.ready)
              .map((m) => `${m.id} (${m.dimension}D)`)
              .join(", ") || "tidak ada"}
          </span>
        </div>
      </section>

      {/* Section 2: Dataset Table */}
      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Dataset query &amp; ground truth
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Kelola daftar query, ayat relevan, impor XLSX/teks, dan riwayat
              perubahan skor F1.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Cari query atau ayat..."
              className="h-9 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Query</th>
                <th className="px-4 py-2.5 font-semibold">Ground truth</th>
                {METHOD_COLUMNS.map((col) => (
                  <th
                    key={col.id}
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    {col.short} F1
                  </th>
                ))}
                <th className="px-4 py-2.5 font-semibold">
                  Terakhir dievaluasi
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredQueries.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-[var(--text-muted)]"
                  >
                    {dataset.total_queries === 0
                      ? "Belum ada query evaluasi. Tambahkan query pertama Anda."
                      : "Tidak ada query yang cocok dengan filter pencarian."}
                  </td>
                </tr>
              ) : (
                filteredQueries.map((item) => {
                  const previewRefs = item.relevant_refs.slice(0, 3).join(", ");
                  const remaining = item.relevant_count - 3;
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium text-[var(--text)]">
                        {item.text}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-semibold text-[var(--text)]">
                          {item.relevant_count}
                        </span>
                        {previewRefs && (
                          <span className="ml-2 font-mono text-[11px] text-[var(--text-muted)]">
                            {previewRefs}
                            {remaining > 0 ? ` (+${remaining})` : ""}
                          </span>
                        )}
                      </td>
                      {METHOD_COLUMNS.map((col) => {
                        const score = item.latest_scores[col.id];
                        const isBest = item.best_method === col.id && !!score;
                        return (
                          <td
                            key={col.id}
                            className={cn(
                              "px-3 py-3 text-right font-mono",
                              isBest
                                ? "font-bold text-emerald-700 dark:text-emerald-400"
                                : "text-[var(--text-muted)]"
                            )}
                          >
                            {score ? score.f1.toFixed(4) : "-"}
                          </td>
                        );
                      })}
                      <td className="px-4 py-3 text-[11px] text-[var(--text-muted)]">
                        {item.last_evaluated_at
                          ? formatDateTime(item.last_evaluated_at)
                          : "-"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setVersesModalQuery(item)}
                          >
                            Ayat
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setImportModalQuery(item)}
                          >
                            Import
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setLogsModalQuery(item)}
                          >
                            Log
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              setEditTarget(item);
                              setEditText(item.text);
                            }}
                          >
                            Ubah
                          </Button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="rounded-md p-1.5 text-red-500 transition-colors hover:bg-red-500/10 cursor-pointer"
                            aria-label={`Hapus query ${item.text}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create Query Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tambah query evaluasi"
        description="Masukkan kata kunci atau topik baru untuk ditambahkan ke dataset ground truth."
      >
        <form onSubmit={handleCreateQuery} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="new-eval-query"
              className="text-xs font-medium text-[var(--text)]"
            >
              Teks query
            </label>
            <Input
              id="new-eval-query"
              value={newQueryText}
              onChange={(e) => setNewQueryText(e.target.value)}
              placeholder="Contoh: taubat, ikhlas, haji"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCreateOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={creating || !newQueryText.trim()}
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Rename Query Modal */}
      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="Ubah teks query"
        description="Perbarui label topik evaluasi tanpa menghapus ayat ground truth terkait."
      >
        <form onSubmit={handleUpdateQuery} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="edit-eval-query"
              className="text-xs font-medium text-[var(--text)]"
            >
              Teks query
            </label>
            <Input
              id="edit-eval-query"
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditTarget(null)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={savingEdit || !editText.trim()}
            >
              {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Hapus query evaluasi"
        description="Ayat ground truth dan riwayat hasil evaluasi untuk query ini ikut terhapus."
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--text)]">
            Hapus query{" "}
            <span className="font-semibold">&quot;{deleteTarget?.text}&quot;</span>{" "}
            beserta {deleteTarget?.relevant_count ?? 0} ayat relevan?
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={deleting}
              onClick={handleDeleteQuery}
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Hapus permanen
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reuse Evaluation Modals */}
      <RelevantVersesModal
        open={versesModalQuery !== null}
        onClose={() => setVersesModalQuery(null)}
        queryId={versesModalQuery?.id ?? null}
        queryText={versesModalQuery?.text ?? ""}
        isAdmin={true}
        onMutated={loadData}
      />
      <ImportVersesModal
        open={importModalQuery !== null}
        onClose={() => setImportModalQuery(null)}
        queryId={importModalQuery?.id ?? null}
        queryText={importModalQuery?.text ?? ""}
        onImported={loadData}
      />
      <EvaluationLogsModal
        open={logsModalQuery !== null}
        onClose={() => setLogsModalQuery(null)}
        queryId={logsModalQuery?.id ?? null}
        queryText={logsModalQuery?.text ?? ""}
      />
      <CustomRulesModal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        isAdmin={true}
        onChanged={loadData}
      />
    </div>
  );
}

