"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  BookOpen,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  GitCompareArrows,
  History,
  Info,
  Loader2,
  Play,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Trophy,
  Zap,
} from "lucide-react";
import { CustomRulesModal } from "@/components/evaluation/CustomRulesModal";
import {
  MetricsBarChartSvg,
  MetricsTrendChartSvg,
} from "@/components/evaluation/EvaluationChartsSvg";
import { EvaluationLogsModal } from "@/components/evaluation/EvaluationLogsModal";
import { FoundVersesModal } from "@/components/evaluation/FoundVersesModal";
import { ImportVersesModal } from "@/components/evaluation/ImportVersesModal";
import { RelevantVersesModal } from "@/components/evaluation/RelevantVersesModal";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  AdvancedEvalMethodType,
  CustomRuleOut,
  EnsembleMethodMode,
  EvaluationAdvancedMethodResult,
  EvaluationAdvancedRunResponse,
  EvaluationMethodResult,
  EvaluationQueryOut,
  PublicSearchDefaults,
  RelevantVersesPageOut,
  SweepModelType,
  ThresholdSweepResponse,
  UserPublic,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

type ResultViewTab = "table" | "chart" | "compare" | "sweep";

const QUICK_PRESETS = [
  {
    id: "balanced",
    label: "Balanced",
    w2v_weight: 1.0,
    ft_weight: 1.0,
    glove_weight: 1.0,
    w2v_threshold: 0.4,
    ft_threshold: 0.4,
    glove_threshold: 0.5,
    ensemble_threshold: 0.45,
    voting_bonus: 0.05,
    use_voting_filter: false,
  },
  {
    id: "precision",
    label: "Precision Focus",
    w2v_weight: 1.2,
    ft_weight: 1.0,
    glove_weight: 0.8,
    w2v_threshold: 0.6,
    ft_threshold: 0.6,
    glove_threshold: 0.6,
    ensemble_threshold: 0.6,
    voting_bonus: 0.05,
    use_voting_filter: true,
  },
  {
    id: "recall",
    label: "Recall Focus",
    w2v_weight: 1.0,
    ft_weight: 1.2,
    glove_weight: 1.0,
    w2v_threshold: 0.35,
    ft_threshold: 0.35,
    glove_threshold: 0.4,
    ensemble_threshold: 0.35,
    voting_bonus: 0.08,
    use_voting_filter: false,
  },
  {
    id: "conservative",
    label: "Conservative",
    w2v_weight: 0.8,
    ft_weight: 0.8,
    glove_weight: 1.2,
    w2v_threshold: 0.65,
    ft_threshold: 0.65,
    glove_threshold: 0.65,
    ensemble_threshold: 0.65,
    voting_bonus: 0.05,
    use_voting_filter: true,
  },
  {
    id: "aggressive",
    label: "Aggressive",
    w2v_weight: 1.5,
    ft_weight: 1.3,
    glove_weight: 1.0,
    w2v_threshold: 0.3,
    ft_threshold: 0.3,
    glove_threshold: 0.35,
    ensemble_threshold: 0.3,
    voting_bonus: 0.1,
    use_voting_filter: false,
  },
];

function weightImpactLabel(w: number): string {
  if (w === 0) return "Disabled";
  if (w < 0.6) return "Low";
  if (w < 0.95) return "Reduced";
  if (w <= 1.05) return "Normal";
  if (w <= 1.5) return "Enhanced";
  return "High";
}

export function EvaluationV3V4Client({ mode }: { mode: "v3" | "v4" }) {
  const isV4 = mode === "v4";
  const { toast } = useToast();

  const [user, setUser] = useState<UserPublic | null>(null);
  const isAdmin = user?.role === "admin";

  const [queries, setQueries] = useState<EvaluationQueryOut[]>([]);
  const [loadingQueries, setLoadingQueries] = useState(true);
  const [querySearch, setQuerySearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newQueryText, setNewQueryText] = useState("");
  const [creatingQuery, setCreatingQuery] = useState(false);

  const [relevantRefs, setRelevantRefs] = useState<string[]>([]);
  const [relevantTotal, setRelevantTotal] = useState(0);
  const [customRuleCount, setCustomRuleCount] = useState(0);
  const [applyCustomOverride, setApplyCustomOverride] = useState(isV4);

  // Ensemble Config
  const [activePreset, setActivePreset] = useState("balanced");
  const [strategy, setStrategy] = useState<EnsembleMethodMode>("all");
  const [w2vWeight, setW2vWeight] = useState(1.0);
  const [ftWeight, setFtWeight] = useState(1.0);
  const [gloveWeight, setGloveWeight] = useState(1.0);
  const [w2vTh, setW2vTh] = useState(0.35);
  const [ftTh, setFtTh] = useState(0.35);
  const [gloveTh, setGloveTh] = useState(0.55);
  const [ensTh, setEnsTh] = useState(0.4);
  const [votingBonus, setVotingBonus] = useState(0.05);
  const [useVotingFilter, setUseVotingFilter] = useState(false);
  const [resultLimit, setResultLimit] = useState(0);
  const [selectedMethods, setSelectedMethods] = useState<AdvancedEvalMethodType[]>([
    "lexical",
    "word2vec",
    "fasttext",
    "glove",
    "ensemble",
  ]);

  // Run & Views
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<EvaluationAdvancedRunResponse | null>(null);
  const [viewTab, setViewTab] = useState<ResultViewTab>("table");

  // Threshold Sweep
  const [sweepModel, setSweepModel] = useState<SweepModelType>("ensemble");
  const [sweeping, setSweeping] = useState(false);
  const [sweepData, setSweepData] = useState<ThresholdSweepResponse | null>(null);

  // Modals
  const [detailOpen, setDetailOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [foundModalResult, setFoundModalResult] =
    useState<EvaluationMethodResult | null>(null);

  const selectedQuery = useMemo(
    () => queries.find((q) => q.id === selectedId) || null,
    [queries, selectedId]
  );

  const filteredQueries = useMemo(() => {
    const q = querySearch.trim().toLowerCase();
    return q ? queries.filter((item) => item.text.toLowerCase().includes(q)) : queries;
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
      toast("Gagal memuat daftar query evaluasi.", "error");
    } finally {
      setLoadingQueries(false);
    }
  }, [toast]);

  const loadCustomRuleCount = useCallback(
    async (topic?: string) => {
      if (!isV4) return;
      try {
        const qs = topic ? `?topic=${encodeURIComponent(topic)}` : "";
        const res = await apiFetch<CustomRuleOut[]>(`/evaluation/custom-rules${qs}`);
        setCustomRuleCount(res.data.length);
      } catch {
        setCustomRuleCount(0);
      }
    },
    [isV4]
  );

  const loadRelevant = useCallback(async (queryId: number) => {
    try {
      const res = await apiFetch<RelevantVersesPageOut>(
        `/evaluation/queries/${queryId}/relevant-verses?offset=0&limit=1`
      );
      setRelevantRefs(res.data.refs);
      setRelevantTotal(res.data.total);
    } catch {
      setRelevantRefs([]);
      setRelevantTotal(0);
    }
  }, []);

  useEffect(() => {
    apiFetch<UserPublic>("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => setUser(null));

    apiFetch<PublicSearchDefaults>("/search/defaults")
      .then((res) => {
        const d = res.data;
        setW2vTh(d.threshold_word2vec);
        setFtTh(d.threshold_fasttext);
        setGloveTh(d.threshold_glove);
        setEnsTh(d.threshold_ensemble);
      })
      .catch(() => {});

    loadQueries();
  }, [loadQueries]);

  useEffect(() => {
    setRunResult(null);
    setSweepData(null);
    setRunError(null);
    if (selectedId) {
      loadRelevant(selectedId);
    } else {
      setRelevantRefs([]);
      setRelevantTotal(0);
    }
  }, [selectedId, loadRelevant]);

  useEffect(() => {
    if (isV4) {
      loadCustomRuleCount(selectedQuery?.text);
    }
  }, [isV4, selectedQuery?.text, loadCustomRuleCount]);

  function applyPreset(presetId: string) {
    const p = QUICK_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setActivePreset(p.id);
    setW2vWeight(p.w2v_weight);
    setFtWeight(p.ft_weight);
    setGloveWeight(p.glove_weight);
    setW2vTh(p.w2v_threshold);
    setFtTh(p.ft_threshold);
    setGloveTh(p.glove_threshold);
    setEnsTh(p.ensemble_threshold);
    setVotingBonus(p.voting_bonus);
    setUseVotingFilter(p.use_voting_filter);
  }

  async function handleCreateQuery(e: React.FormEvent) {
    e.preventDefault();
    if (!newQueryText.trim()) return;
    setCreatingQuery(true);
    try {
      const res = await apiFetch<EvaluationQueryOut>("/evaluation/queries", {
        method: "POST",
        body: JSON.stringify({ text: newQueryText.trim() }),
      });
      setNewQueryText("");
      await loadQueries();
      setSelectedId(res.data.id);
      toast(`Query "${res.data.text}" ditambahkan.`, "success");
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menambahkan query.",
        "error"
      );
    } finally {
      setCreatingQuery(false);
    }
  }

  async function handleRunAdvanced() {
    if (!selectedQuery) return;
    if (selectedMethods.length === 0) {
      setRunError("Pilih minimal satu metode evaluasi.");
      return;
    }
    setRunning(true);
    setRunError(null);
    try {
      const res = await apiFetch<EvaluationAdvancedRunResponse>(
        `/evaluation/queries/${selectedQuery.id}/run-advanced`,
        {
          method: "POST",
          body: JSON.stringify({
            selected_methods: selectedMethods,
            result_limit: resultLimit,
            threshold_per_model: {
              word2vec: w2vTh,
              fasttext: ftTh,
              glove: gloveTh,
              ensemble: ensTh,
            },
            ensemble_config: {
              method: strategy,
              w2v_weight: w2vWeight,
              ft_weight: ftWeight,
              glove_weight: gloveWeight,
              w2v_threshold: w2vTh,
              ft_threshold: ftTh,
              glove_threshold: gloveTh,
              voting_bonus: votingBonus,
              use_voting_filter: useVotingFilter,
            },
            save_results: isAdmin,
            apply_custom_override: isV4 && applyCustomOverride,
          }),
        }
      );
      setRunResult(res.data);
      if (res.data.saved) {
        toast("Evaluasi selesai & disimpan ke database.", "success");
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

  async function handleRunSweep() {
    if (!selectedQuery) return;
    setSweeping(true);
    try {
      const res = await apiFetch<ThresholdSweepResponse>(
        `/evaluation/queries/${selectedQuery.id}/compare-thresholds`,
        {
          method: "POST",
          body: JSON.stringify({
            model: sweepModel,
            thresholds: [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8],
            result_limit: resultLimit,
          }),
        }
      );
      setSweepData(res.data);
      setViewTab("sweep");
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menjalankan sweep threshold.",
        "error"
      );
    } finally {
      setSweeping(false);
    }
  }

  function handleExportCsv() {
    if (!runResult || !selectedQuery) return;
    exportResultsAsCsv(
      `evaluasi_${mode}_${selectedQuery.text.replace(/\s+/g, "_")}.csv`,
      [
        "Metode",
        "Threshold",
        "TP",
        "FP",
        "FN",
        "Precision",
        "Recall",
        "F1",
        "Accuracy",
        "Waktu (ms)",
        "Ditemukan",
        "Sumber",
      ],
      runResult.results.map((r) => [
        r.label,
        r.threshold_used !== null ? r.threshold_used.toFixed(2) : "-",
        r.error ? "-" : r.true_positive,
        r.error ? "-" : r.false_positive,
        r.error ? "-" : r.false_negative,
        r.error ? "-" : r.precision.toFixed(4),
        r.error ? "-" : r.recall.toFixed(4),
        r.error ? "-" : r.f1.toFixed(4),
        r.error ? "-" : r.accuracy.toFixed(4),
        r.error ? "-" : r.exec_time_ms.toFixed(2),
        r.error ? "-" : r.total_found,
        r.is_custom_override ? "Baseline V4" : "Live",
      ])
    );
  }

  function handleExportJson() {
    if (!runResult || !selectedQuery) return;
    exportResultsAsJson(
      `evaluasi_${mode}_${selectedQuery.text.replace(/\s+/g, "_")}.json`,
      runResult
    );
  }

  const chartData = useMemo(() => {
    if (!runResult) return [];
    return runResult.results
      .filter((r) => !r.error)
      .map((r) => ({
        label: r.label.replace("Semantik ", ""),
        precision: r.precision,
        recall: r.recall,
        f1: r.f1,
      }));
  }, [runResult]);

  const ensembleRows = useMemo(
    () =>
      runResult
        ? runResult.results.filter(
            (r) => r.method.startsWith("ensemble") && !r.error
          )
        : [],
    [runResult]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            {isV4
              ? "Evaluasi Pencarian — Versi 4 (Terpadu)"
              : "Evaluasi Pencarian — Versi 3 (Ensemble Lanjutan)"}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {isV4
              ? "Evaluasi live dengan integrasi transparan aturan baseline terverifikasi (CSV/manual) per kombinasi topik & threshold."
              : "Atur bobot model, strategi ensemble (Weighted, Voting, Meta), quick presets, grafik SVG, dan analisis sensitivitas threshold."}
          </p>
        </div>
        {!isAdmin && (
          <Link
            href={`/login?next=/evaluation/${mode}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
          >
            <Info className="h-3.5 w-3.5 text-[var(--primary)]" />
            Mode Publik · Login Admin untuk Simpan
          </Link>
        )}
      </div>

      {/* V4 Baseline Banner */}
      {isV4 && (
        <Card className="border-emerald-200 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/20">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-[var(--primary)]" />
              <div>
                <p className="text-sm font-semibold text-[var(--text)]">
                  Integrasi Aturan Baseline Terverifikasi
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {selectedQuery
                    ? `${customRuleCount} aturan tersedia untuk topik "${selectedQuery.text}".`
                    : "Pilih query untuk memeriksa kecocokan aturan baseline."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={applyCustomOverride}
                  onChange={(e) => setApplyCustomOverride(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                Terapkan Baseline
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRulesOpen(true)}
              >
                Kelola Aturan Baseline
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Query List */}
        <div className="lg:col-span-4">
          <Card className="h-full">
            <CardHeader>
              <div className="flex items-center justify-between">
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
                    placeholder="Query baru..."
                    className="h-9 text-sm"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={creatingQuery || !newQueryText.trim()}
                    className="h-9 shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </form>
              )}
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <Input
                  value={querySearch}
                  onChange={(e) => setQuerySearch(e.target.value)}
                  placeholder="Filter daftar query..."
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
                {loadingQueries ? (
                  <div className="flex items-center justify-center py-8 text-xs text-[var(--text-muted)]">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Memuat...
                  </div>
                ) : (
                  filteredQueries.map((q) => {
                    const active = q.id === selectedId;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setSelectedId(q.id)}
                        className={cn(
                          "w-full rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer",
                          active
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                            : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]"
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
            </CardContent>
          </Card>
        </div>

        {/* Right Canvas */}
        <div className="space-y-5 lg:col-span-8">
          {/* Ground Truth Strip */}
          {selectedQuery && (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[var(--primary)]" />
                  <span className="text-sm font-semibold text-[var(--text)]">
                    &ldquo;{selectedQuery.text}&rdquo;
                  </span>
                  <Badge variant="teal">{relevantTotal} ground truth</Badge>
                  {relevantRefs.slice(0, 5).map((ref) => (
                    <span
                      key={ref}
                      className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]"
                    >
                      {ref}
                    </span>
                  ))}
                  {relevantRefs.length > 5 && (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      +{relevantRefs.length - 5}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDetailOpen(true)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Ayat
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setLogsOpen(true)}
                  >
                    <History className="h-3.5 w-3.5" />
                    Log
                  </Button>
                  {isAdmin && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setImportOpen(true)}
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--primary)]" />
                      Import
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Advanced Ensemble Config */}
          {selectedQuery && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                    <SlidersHorizontal className="h-4 w-4 text-[var(--primary)]" />
                    Pengaturan Ensemble Lanjutan
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className={cn(
                          "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                          activePreset === p.id
                            ? "bg-[var(--primary)] text-white"
                            : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Strategy + Methods + Limit */}
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="adv-strategy"
                      className="mb-1 block text-xs font-medium text-[var(--text)]"
                    >
                      Strategi Ensemble
                    </label>
                    <select
                      id="adv-strategy"
                      value={strategy}
                      onChange={(e) =>
                        setStrategy(e.target.value as EnsembleMethodMode)
                      }
                      className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                    >
                      <option value="all">Semua (Perbandingan 3 Strategi)</option>
                      <option value="weighted">Weighted Averaging</option>
                      <option value="voting">Voting (≥2 Model)</option>
                      <option value="meta">Meta-Ensemble (Skor + Rank)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="adv-limit"
                      className="mb-1 block text-xs font-medium text-[var(--text)]"
                    >
                      Batas Hasil (0 = Tanpa Batas)
                    </label>
                    <Input
                      id="adv-limit"
                      type="number"
                      min={0}
                      max={500}
                      value={resultLimit}
                      onChange={(e) =>
                        setResultLimit(
                          Math.max(0, Math.min(500, Number(e.target.value) || 0))
                        )
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <label className="flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 px-3 text-xs text-[var(--text)]">
                      <input
                        type="checkbox"
                        checked={useVotingFilter}
                        onChange={(e) => setUseVotingFilter(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-emerald-600"
                      />
                      Filter Voting (≥2 model)
                    </label>
                  </div>
                </div>

                {/* Weights */}
                <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-4">
                  {(
                    [
                      ["Bobot W2V", w2vWeight, setW2vWeight, 0, 2, 0.1, true],
                      ["Bobot FT", ftWeight, setFtWeight, 0, 2, 0.1, true],
                      ["Bobot GloVe", gloveWeight, setGloveWeight, 0, 2, 0.1, true],
                      ["Voting Bonus", votingBonus, setVotingBonus, 0, 0.5, 0.01, false],
                    ] as const
                  ).map(([lbl, val, setter, min, max, step, showImpact]) => (
                    <div key={lbl} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[var(--text)]">{lbl}</span>
                        <span className="font-mono font-semibold text-[var(--primary)]">
                          {val.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={val}
                        onChange={(e) => {
                          setter(Number(e.target.value));
                          setActivePreset("");
                        }}
                        className="h-2 w-full cursor-pointer accent-emerald-600"
                      />
                      {showImpact && (
                        <p className="text-[10px] text-[var(--text-muted)]">
                          Pengaruh: {weightImpactLabel(val)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Per-Model Thresholds (DECIMAL ONLY - NO %) */}
                <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-4">
                  {(
                    [
                      ["Th Word2Vec", w2vTh, setW2vTh],
                      ["Th FastText", ftTh, setFtTh],
                      ["Th GloVe", gloveTh, setGloveTh],
                      ["Th Ensemble", ensTh, setEnsTh],
                    ] as const
                  ).map(([lbl, val, setter]) => (
                    <div key={lbl} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[var(--text)]">{lbl}</span>
                        <span className="rounded bg-[var(--primary-soft)] px-1.5 py-0.5 font-mono font-semibold text-[var(--primary)]">
                          {val.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={0.95}
                        step={0.05}
                        value={val}
                        onChange={(e) => {
                          setter(Number(e.target.value));
                          setActivePreset("");
                        }}
                        className="h-2 w-full cursor-pointer accent-emerald-600"
                      />
                    </div>
                  ))}
                </div>

                {/* Method Checkboxes */}
                <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-4">
                  {(
                    [
                      ["lexical", "Leksikal"],
                      ["word2vec", "Word2Vec"],
                      ["fasttext", "FastText"],
                      ["glove", "GloVe"],
                      ["ensemble", "Ensemble"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <label
                      key={id}
                      className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text)]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedMethods.includes(id)}
                        onChange={() =>
                          setSelectedMethods((prev) =>
                            prev.includes(id)
                              ? prev.filter((m) => m !== id)
                              : [...prev, id]
                          )
                        }
                        className="h-3.5 w-3.5 rounded accent-emerald-600"
                      />
                      {lbl}
                    </label>
                  ))}
                </div>

                {runError && <Alert variant="error">{runError}</Alert>}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <div className="mr-auto flex items-center gap-2">
                    <select
                      value={sweepModel}
                      onChange={(e) =>
                        setSweepModel(e.target.value as SweepModelType)
                      }
                      aria-label="Model untuk sweep threshold"
                      className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text)]"
                    >
                      <option value="ensemble">Sweep: Ensemble</option>
                      <option value="word2vec">Sweep: Word2Vec</option>
                      <option value="fasttext">Sweep: FastText</option>
                      <option value="glove">Sweep: GloVe</option>
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={sweeping || relevantTotal === 0}
                      onClick={handleRunSweep}
                    >
                      {sweeping ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Activity className="h-3.5 w-3.5" />
                      )}
                      Sensitivitas Threshold
                    </Button>
                  </div>

                  <Button
                    type="button"
                    disabled={running || relevantTotal === 0}
                    onClick={handleRunAdvanced}
                  >
                    {running ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Jalankan Evaluasi {mode.toUpperCase()}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Results Area with 4 View Tabs */}
          {(runResult || sweepData) && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1">
                    {(
                      [
                        ["table", "Tabel", Table2],
                        ["chart", "Grafik", BarChart3],
                        ["compare", "Perbandingan Ensemble", GitCompareArrows],
                        ["sweep", "Sensitivitas", Activity],
                      ] as const
                    ).map(([id, lbl, Icon]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setViewTab(id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          viewTab === id
                            ? "bg-[var(--primary)] text-white"
                            : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {runResult && (
                    <div className="flex items-center gap-2">
                      {runResult.is_overridden && (
                        <Badge variant="amber">Baseline V4 Aktif</Badge>
                      )}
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
              </CardHeader>
              <CardContent className="space-y-4">
                {viewTab === "table" && runResult && (
                  <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Metode</th>
                          <th className="px-2.5 py-2.5 text-center font-semibold">
                            Threshold
                          </th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">TP</th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">FP</th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">FN</th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">P</th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">R</th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">F1</th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">Acc</th>
                          <th className="px-2.5 py-2.5 text-right font-semibold">Waktu</th>
                          <th className="px-2.5 py-2.5 text-center font-semibold">Ayat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {runResult.results.map((r: EvaluationAdvancedMethodResult) => {
                          const isBest =
                            !r.error &&
                            runResult.summary.best_method === r.method;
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
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span>{r.label}</span>
                                  {isBest && <Badge variant="emerald">Terbaik</Badge>}
                                  {r.is_custom_override && (
                                    <Badge variant="amber">Baseline</Badge>
                                  )}
                                </div>
                                {r.error && (
                                  <p className="mt-0.5 text-[11px] font-normal text-red-600 dark:text-red-400">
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
                                  className="px-3 py-2.5 text-center text-[var(--text-muted)]"
                                >
                                  Dilewati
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
                                  <td className="px-2.5 py-2.5 text-right font-mono text-[var(--primary)]">
                                    {r.f1.toFixed(4)}
                                  </td>
                                  <td className="px-2.5 py-2.5 text-right font-mono text-[var(--text-muted)]">
                                    {r.accuracy.toFixed(4)}
                                  </td>
                                  <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-[var(--text-muted)]">
                                    <span className="inline-flex items-center gap-0.5">
                                      <Clock className="h-3 w-3" />
                                      {r.exec_time_ms.toFixed(1)} ms
                                    </span>
                                  </td>
                                  <td className="px-2.5 py-2.5 text-center">
                                    {r.is_custom_override ? (
                                      <span className="text-[10px] text-[var(--text-muted)]">
                                        Agregat
                                      </span>
                                    ) : (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setFoundModalResult(r)}
                                        className="h-7 px-2 text-[11px]"
                                      >
                                        Lihat
                                      </Button>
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
                )}

                {viewTab === "chart" && (
                  chartData.length > 0 ? (
                    <MetricsBarChartSvg data={chartData} />
                  ) : (
                    <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                      Jalankan evaluasi untuk melihat grafik batang.
                    </p>
                  )
                )}

                {viewTab === "compare" && (
                  <div className="space-y-4">
                    {runResult?.ensemble_analysis && (
                      <div className="grid gap-3 sm:grid-cols-4">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/30">
                          <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            <Trophy className="h-3.5 w-3.5" />
                            Best F1
                          </p>
                          <p className="mt-1 truncate text-xs font-semibold">
                            {runResult.ensemble_analysis.best_f1_label}
                          </p>
                          <p className="font-mono text-xs text-[var(--primary)]">
                            {runResult.ensemble_analysis.best_f1.toFixed(4)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                          <p className="text-[11px] text-[var(--text-muted)]">
                            Best Precision
                          </p>
                          <p className="mt-1 truncate text-xs font-semibold">
                            {runResult.ensemble_analysis.best_precision_label}
                          </p>
                          <p className="font-mono text-xs">
                            {runResult.ensemble_analysis.best_precision.toFixed(4)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                          <p className="text-[11px] text-[var(--text-muted)]">
                            Best Recall
                          </p>
                          <p className="mt-1 truncate text-xs font-semibold">
                            {runResult.ensemble_analysis.best_recall_label}
                          </p>
                          <p className="font-mono text-xs">
                            {runResult.ensemble_analysis.best_recall.toFixed(4)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                          <p className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                            <Zap className="h-3.5 w-3.5 text-amber-500" />
                            Tercepat
                          </p>
                          <p className="mt-1 truncate text-xs font-semibold">
                            {runResult.ensemble_analysis.fastest_label}
                          </p>
                          <p className="font-mono text-xs">
                            {runResult.ensemble_analysis.fastest_ms.toFixed(1)} ms
                          </p>
                        </div>
                      </div>
                    )}

                    {ensembleRows.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-3">
                        {ensembleRows.map((row) => (
                          <div
                            key={row.method}
                            className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-4"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-[var(--text)]">
                                {row.label}
                              </p>
                              {row.is_custom_override && (
                                <Badge variant="amber">Baseline</Badge>
                              )}
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-center">
                              <div className="rounded-lg bg-[var(--surface)] p-2">
                                <p className="text-[10px] text-[var(--text-muted)]">P</p>
                                <p className="font-mono text-xs font-bold">
                                  {row.precision.toFixed(3)}
                                </p>
                              </div>
                              <div className="rounded-lg bg-[var(--surface)] p-2">
                                <p className="text-[10px] text-[var(--text-muted)]">R</p>
                                <p className="font-mono text-xs font-bold">
                                  {row.recall.toFixed(3)}
                                </p>
                              </div>
                              <div className="rounded-lg bg-[var(--primary-soft)] p-2">
                                <p className="text-[10px] text-[var(--primary)]">F1</p>
                                <p className="font-mono text-xs font-bold text-[var(--primary)]">
                                  {row.f1.toFixed(3)}
                                </p>
                              </div>
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              TP: {row.true_positive} · FP: {row.false_positive} ·
                              FN: {row.false_negative}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                        Pilih strategi <strong>Semua (Perbandingan 3 Strategi)</strong>{" "}
                        dan jalankan evaluasi.
                      </p>
                    )}
                  </div>
                )}

                {viewTab === "sweep" && (
                  sweepData ? (
                    sweepData.error ? (
                      <Alert variant="error">{sweepData.error}</Alert>
                    ) : (
                      <div className="space-y-4">
                        <p className="text-xs text-[var(--text-muted)]">
                          Sweep model{" "}
                          <strong className="uppercase">{sweepData.model}</strong>{" "}
                          selesai dalam{" "}
                          <strong className="font-mono">
                            {sweepData.exec_time_ms.toFixed(1)} ms
                          </strong>{" "}
                          ({sweepData.points.length} titik threshold).
                        </p>
                        <MetricsTrendChartSvg
                          points={sweepData.points.map((p) => ({
                            label: p.threshold.toFixed(2),
                            precision: p.precision,
                            recall: p.recall,
                            f1: p.f1,
                          }))}
                          xAxisLabel="Nilai Threshold (Desimal)"
                        />
                        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[var(--surface-muted)] text-[var(--text-muted)]">
                              <tr>
                                <th className="px-3 py-2 font-semibold">Threshold</th>
                                <th className="px-3 py-2 text-right font-semibold">TP</th>
                                <th className="px-3 py-2 text-right font-semibold">FP</th>
                                <th className="px-3 py-2 text-right font-semibold">FN</th>
                                <th className="px-3 py-2 text-right font-semibold">P</th>
                                <th className="px-3 py-2 text-right font-semibold">R</th>
                                <th className="px-3 py-2 text-right font-semibold">F1</th>
                                <th className="px-3 py-2 text-right font-semibold">Ditemukan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                              {sweepData.points.map((p) => (
                                <tr key={p.threshold}>
                                  <td className="px-3 py-2 font-mono font-semibold text-[var(--primary)]">
                                    {p.threshold.toFixed(2)}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono">{p.true_positive}</td>
                                  <td className="px-3 py-2 text-right font-mono">{p.false_positive}</td>
                                  <td className="px-3 py-2 text-right font-mono">{p.false_negative}</td>
                                  <td className="px-3 py-2 text-right font-mono">{p.precision.toFixed(4)}</td>
                                  <td className="px-3 py-2 text-right font-mono">{p.recall.toFixed(4)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-semibold">{p.f1.toFixed(4)}</td>
                                  <td className="px-3 py-2 text-right font-mono">{p.total_found}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )
                  ) : (
                    <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                      Klik tombol <strong>Sensitivitas Threshold</strong> untuk
                      memetakan kurva Precision/Recall/F1 terhadap threshold.
                    </p>
                  )
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Shared Modals */}
      <RelevantVersesModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        queryId={selectedQuery?.id || null}
        queryText={selectedQuery?.text || ""}
        isAdmin={isAdmin}
        onMutated={() => {
          if (selectedQuery) loadRelevant(selectedQuery.id);
          loadQueries();
        }}
      />
      <ImportVersesModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        queryId={selectedQuery?.id || null}
        queryText={selectedQuery?.text || ""}
        onImported={() => {
          if (selectedQuery) loadRelevant(selectedQuery.id);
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
      {isV4 && (
        <CustomRulesModal
          open={rulesOpen}
          onClose={() => setRulesOpen(false)}
          isAdmin={isAdmin}
          defaultTopic={selectedQuery?.text || ""}
          onChanged={() => loadCustomRuleCount(selectedQuery?.text)}
        />
      )}
    </div>
  );
}

