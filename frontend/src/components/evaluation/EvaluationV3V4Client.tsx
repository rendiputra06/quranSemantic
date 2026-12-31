"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileJson, Loader2, Play, Plus, Search } from "lucide-react";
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
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type {
  EvalMethodType,
  EvaluationAdvancedMethodResult,
  EvaluationAdvancedRunResponse,
  EvaluationMethodResult,
  EvaluationQueryOut,
  MultiViewMethodMode,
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
    label: "Seimbang",
    w2v_weight: 1.0,
    ft_weight: 1.0,
    glove_weight: 1.0,
    w2v_threshold: 0.4,
    ft_threshold: 0.4,
    glove_threshold: 0.5,
    multiview_threshold: 0.45,
    voting_bonus: 0.05,
    use_voting_filter: false,
  },
  {
    id: "precision",
    label: "Fokus presisi",
    w2v_weight: 1.2,
    ft_weight: 1.0,
    glove_weight: 0.8,
    w2v_threshold: 0.6,
    ft_threshold: 0.6,
    glove_threshold: 0.6,
    multiview_threshold: 0.6,
    voting_bonus: 0.05,
    use_voting_filter: true,
  },
  {
    id: "recall",
    label: "Fokus recall",
    w2v_weight: 1.0,
    ft_weight: 1.2,
    glove_weight: 1.0,
    w2v_threshold: 0.35,
    ft_threshold: 0.35,
    glove_threshold: 0.4,
    multiview_threshold: 0.35,
    voting_bonus: 0.08,
    use_voting_filter: false,
  },
  {
    id: "conservative",
    label: "Ketat",
    w2v_weight: 0.8,
    ft_weight: 0.8,
    glove_weight: 1.2,
    w2v_threshold: 0.65,
    ft_threshold: 0.65,
    glove_threshold: 0.65,
    multiview_threshold: 0.65,
    voting_bonus: 0.05,
    use_voting_filter: true,
  },
  {
    id: "aggressive",
    label: "Longgar",
    w2v_weight: 1.5,
    ft_weight: 1.3,
    glove_weight: 1.0,
    w2v_threshold: 0.3,
    ft_threshold: 0.3,
    glove_threshold: 0.35,
    multiview_threshold: 0.3,
    voting_bonus: 0.1,
    use_voting_filter: false,
  },
];

function weightImpactLabel(w: number): string {
  if (w === 0) return "Nonaktif";
  if (w < 0.6) return "Rendah";
  if (w < 0.95) return "Sedang";
  if (w <= 1.05) return "Normal";
  if (w <= 1.5) return "Tinggi";
  return "Maksimal";
}

export function EvaluationV3V4Client({ mode }: { mode: "v2" | "v3" }) {
  const isV3 = mode === "v3";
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
  const [applyCustomOverride, setApplyCustomOverride] = useState(isV3);

  const [activePreset, setActivePreset] = useState("balanced");
  const [strategy, setStrategy] = useState<MultiViewMethodMode>("all");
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
  const [selectedMethods, setSelectedMethods] = useState<EvalMethodType[]>([
    "word2vec",
    "fasttext",
    "glove",
    "multiview",
  ]);

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runResult, setRunResult] =
    useState<EvaluationAdvancedRunResponse | null>(null);
  const [viewTab, setViewTab] = useState<ResultViewTab>("table");

  const [sweepModel, setSweepModel] = useState<SweepModelType>("multiview");
  const [sweeping, setSweeping] = useState(false);
  const [sweepData, setSweepData] = useState<ThresholdSweepResponse | null>(
    null
  );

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
      toast("Gagal memuat daftar query evaluasi.", "error");
    } finally {
      setLoadingQueries(false);
    }
  }, [toast]);

  const loadCustomRuleCount = useCallback(
    async (topic?: string) => {
      if (!isV3) return;
      try {
        const qs = topic ? `?topic=${encodeURIComponent(topic)}` : "";
        const res = await apiFetch<Array<{ id: number }>>(
          `/evaluation/custom-rules${qs}`
        );
        setCustomRuleCount(res.data.length);
      } catch {
        setCustomRuleCount(0);
      }
    },
    [isV3]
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
        setEnsTh(d.threshold_multiview);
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
    if (isV3) {
      loadCustomRuleCount(selectedQuery?.text);
    }
  }, [isV3, selectedQuery?.text, loadCustomRuleCount]);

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
    setEnsTh(p.multiview_threshold);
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
              multiview: ensTh,
            },
            multiview_config: {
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
            apply_custom_override: isV3 && applyCustomOverride,
          }),
        }
      );
      setRunResult(res.data);
      toast(
        res.data.saved
          ? "Evaluasi selesai dan disimpan."
          : "Evaluasi selesai (simulasi publik).",
        "success"
      );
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
        err instanceof ApiError
          ? err.message
          : "Gagal menjalankan sweep threshold.",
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
        r.is_custom_override ? "Baseline V3" : "Live",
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

  const multiviewRows = useMemo(
    () =>
      runResult
        ? runResult.results.filter(
            (r) => r.method.startsWith("multiview") && !r.error
          )
        : [],
    [runResult]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            {isV3 ? "Evaluasi V3 (Terpadu)" : "Evaluasi V2 (Multi-View)"}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {isV3
              ? "Evaluasi live dengan integrasi aturan baseline per kombinasi topik dan threshold."
              : "Atur bobot model, bandingkan strategi Weighted, Voting, dan Meta, serta uji sensitivitas threshold."}
          </p>
        </div>
        {!isAdmin && (
          <Link
            href={`/login?next=/evaluation/${mode}`}
            className="text-xs font-medium text-[var(--primary)] underline-offset-4 hover:underline"
          >
            Login admin untuk simpan hasil
          </Link>
        )}
      </div>

      {isV3 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] border-l-2 border-l-[var(--primary)] bg-[var(--surface)] px-4 py-3 text-xs">
          <div>
            <p className="font-semibold text-[var(--text)]">
              Aturan baseline V3
            </p>
            <p className="mt-0.5 text-[var(--text-muted)]">
              {selectedQuery
                ? `${customRuleCount} aturan tersedia untuk topik "${selectedQuery.text}".`
                : "Pilih query untuk memeriksa aturan baseline."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--text)]">
              <input
                type="checkbox"
                checked={applyCustomOverride}
                onChange={(e) => setApplyCustomOverride(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-emerald-600"
              />
              Terapkan baseline
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRulesOpen(true)}
            >
              Kelola aturan
            </Button>
          </div>
        </div>
      )}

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
                  placeholder="Query baru..."
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={creatingQuery || !newQueryText.trim()}
                  className="h-9 shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </form>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                value={querySearch}
                onChange={(e) => setQuerySearch(e.target.value)}
                placeholder="Saring query..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="max-h-[460px] divide-y divide-[var(--border)] overflow-y-auto border-t border-[var(--border)]">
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
                        "w-full px-2 py-2.5 text-left transition-colors cursor-pointer",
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

        {/* Right Canvas */}
        <div className="space-y-5 lg:col-span-8">
          {selectedQuery && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm font-semibold text-[var(--text)]">
                  {selectedQuery.text}
                </span>
                <span className="font-mono text-[var(--text-muted)]">
                  {relevantTotal} ayat relevan
                </span>
                {relevantRefs.slice(0, 5).map((ref) => (
                  <span
                    key={ref}
                    className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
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
                  Ayat
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLogsOpen(true)}
                >
                  Log
                </Button>
                {isAdmin && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setImportOpen(true)}
                  >
                    Import
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Config Panel */}
          {selectedQuery && (
            <section className="space-y-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Konfigurasi Multi-View
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.id)}
                      className={cn(
                        "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                        activePreset === p.id
                          ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                          : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="adv-strategy"
                    className="mb-1 block text-xs text-[var(--text-muted)]"
                  >
                    Strategi Multi-View
                  </label>
                  <select
                    id="adv-strategy"
                    value={strategy}
                    onChange={(e) =>
                      setStrategy(e.target.value as MultiViewMethodMode)
                    }
                    className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                  >
                    <option value="all">Semua (bandingkan 3 strategi)</option>
                    <option value="weighted">Weighted averaging</option>
                    <option value="voting">Voting (≥ 2 model)</option>
                    <option value="meta">Meta Multi-View (skor + rank)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="adv-limit"
                    className="mb-1 block text-xs text-[var(--text-muted)]"
                  >
                    Batas hasil (0 = tanpa batas)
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
                  <label className="flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-xs text-[var(--text)]">
                    <input
                      type="checkbox"
                      checked={useVotingFilter}
                      onChange={(e) => setUseVotingFilter(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-emerald-600"
                    />
                    Filter voting (≥ 2 model)
                  </label>
                </div>
              </div>

              <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-4">
                {(
                  [
                    ["Bobot W2V", w2vWeight, setW2vWeight, 0, 2, 0.1, true],
                    ["Bobot FT", ftWeight, setFtWeight, 0, 2, 0.1, true],
                    ["Bobot GloVe", gloveWeight, setGloveWeight, 0, 2, 0.1, true],
                    ["Voting bonus", votingBonus, setVotingBonus, 0, 0.5, 0.01, false],
                  ] as const
                ).map(([lbl, val, setter, min, max, step, showImpact]) => (
                  <div key={lbl} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-muted)]">{lbl}</span>
                      <span className="font-mono font-semibold text-[var(--text)]">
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
                        {weightImpactLabel(val)}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-4">
                {(
                  [
                    ["Threshold W2V", w2vTh, setW2vTh],
                    ["Threshold FT", ftTh, setFtTh],
                    ["Threshold GloVe", gloveTh, setGloveTh],
                    ["Threshold Multi-View", ensTh, setEnsTh],
                  ] as const
                ).map(([lbl, val, setter]) => (
                  <div key={lbl} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-muted)]">{lbl}</span>
                      <span className="font-mono font-semibold text-[var(--primary)]">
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

              <div className="flex flex-wrap items-center gap-5 border-t border-[var(--border)] pt-4">
                {(
                  [
                    ["word2vec", "Word2Vec"],
                    ["fasttext", "FastText"],
                    ["glove", "GloVe"],
                    ["multiview", "Multi-View"],
                  ] as const
                ).map(([id, lbl]) => (
                  <label
                    key={id}
                    className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text)]"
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

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={sweepModel}
                    onChange={(e) =>
                      setSweepModel(e.target.value as SweepModelType)
                    }
                    aria-label="Model untuk sweep threshold"
                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)]"
                  >
                    <option value="multiview">Sweep: Multi-View</option>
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
                    {sweeping && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Sensitivitas threshold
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
                  Jalankan evaluasi
                </Button>
              </div>
            </section>
          )}

          {/* Results Area */}
          {(runResult || sweepData) && (
            <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)]">
                <div role="tablist" className="flex flex-wrap items-center gap-5">
                  {(
                    [
                      ["table", "Tabel"],
                      ["chart", "Grafik"],
                      ["compare", "Perbandingan Multi-View"],
                      ["sweep", "Sensitivitas"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={viewTab === id}
                      onClick={() => setViewTab(id)}
                      className={cn(
                        "-mb-px border-b-2 pb-2.5 text-xs font-semibold transition-colors sm:text-sm cursor-pointer",
                        viewTab === id
                          ? "border-[var(--primary)] text-[var(--primary)]"
                          : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                      )}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {runResult && (
                  <div className="flex items-center gap-2 pb-2">
                    {runResult.is_overridden && (
                      <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                        baseline V3 aktif
                      </span>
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

              {viewTab === "table" && runResult && (
                <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Metode</th>
                        <th className="px-2.5 py-2 text-center font-semibold">
                          Threshold
                        </th>
                        <th className="px-2.5 py-2 text-right font-semibold">TP</th>
                        <th className="px-2.5 py-2 text-right font-semibold">FP</th>
                        <th className="px-2.5 py-2 text-right font-semibold">FN</th>
                        <th className="px-2.5 py-2 text-right font-semibold">P</th>
                        <th className="px-2.5 py-2 text-right font-semibold">R</th>
                        <th className="px-2.5 py-2 text-right font-semibold">F1</th>
                        <th className="px-2.5 py-2 text-right font-semibold">Acc</th>
                        <th className="px-2.5 py-2 text-right font-semibold">
                          Waktu
                        </th>
                        <th className="px-2.5 py-2 text-center font-semibold">
                          Ayat
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {runResult.results.map(
                        (r: EvaluationAdvancedMethodResult) => {
                          const isBest =
                            !r.error &&
                            runResult.summary.best_method === r.method;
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
                                  {r.is_custom_override && (
                                    <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                                      baseline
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
                                  <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-[var(--primary)]">
                                    {r.f1.toFixed(4)}
                                  </td>
                                  <td className="px-2.5 py-2.5 text-right font-mono text-[var(--text-muted)]">
                                    {r.accuracy.toFixed(4)}
                                  </td>
                                  <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-mono text-[var(--text-muted)]">
                                    {r.exec_time_ms.toFixed(1)} ms
                                  </td>
                                  <td className="px-2.5 py-2.5 text-center">
                                    {r.is_custom_override ? (
                                      <span className="text-[10px] text-[var(--text-muted)]">
                                        Agregat
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setFoundModalResult(r)}
                                        className="font-medium text-[var(--primary)] hover:underline cursor-pointer"
                                      >
                                        Lihat
                                      </button>
                                    )}
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {viewTab === "chart" &&
                (chartData.length > 0 ? (
                  <MetricsBarChartSvg data={chartData} />
                ) : (
                  <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                    Jalankan evaluasi untuk melihat grafik batang.
                  </p>
                ))}

              {viewTab === "compare" && (
                <div className="space-y-4">
                  {runResult?.multiview_analysis && (
                    <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                      <div className="p-3">
                        <p className="text-[11px] text-[var(--text-muted)]">
                          F1 tertinggi
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--primary)]">
                          {runResult.multiview_analysis.best_f1.toFixed(4)}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {runResult.multiview_analysis.best_f1_label}
                        </p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Precision tertinggi
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                          {runResult.multiview_analysis.best_precision.toFixed(4)}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {runResult.multiview_analysis.best_precision_label}
                        </p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Recall tertinggi
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                          {runResult.multiview_analysis.best_recall.toFixed(4)}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {runResult.multiview_analysis.best_recall_label}
                        </p>
                      </div>
                      <div className="p-3">
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Tercepat
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                          {runResult.multiview_analysis.fastest_ms.toFixed(1)} ms
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {runResult.multiview_analysis.fastest_label}
                        </p>
                      </div>
                    </div>
                  )}

                  {multiviewRows.length > 0 ? (
                    <div className="grid divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      {multiviewRows.map((row) => (
                        <div key={row.method} className="space-y-2 p-4 text-xs">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="font-semibold text-[var(--text)]">
                              {row.label}
                            </p>
                            {row.is_custom_override && (
                              <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                                baseline
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[var(--text)]">
                            P {row.precision.toFixed(3)} · R{" "}
                            {row.recall.toFixed(3)} ·{" "}
                            <span className="font-semibold text-[var(--primary)]">
                              F1 {row.f1.toFixed(3)}
                            </span>
                          </p>
                          <p className="font-mono text-[11px] text-[var(--text-muted)]">
                            TP {row.true_positive} · FP {row.false_positive} · FN{" "}
                            {row.false_negative}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                      Pilih strategi Semua (bandingkan 3 strategi) lalu jalankan
                      evaluasi.
                    </p>
                  )}
                </div>
              )}

              {viewTab === "sweep" &&
                (sweepData ? (
                  sweepData.error ? (
                    <Alert variant="error">{sweepData.error}</Alert>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-xs text-[var(--text-muted)]">
                        Sweep {sweepData.model},{" "}
                        <span className="font-mono">
                          {sweepData.exec_time_ms.toFixed(1)} ms
                        </span>{" "}
                        ({sweepData.points.length} titik threshold)
                      </p>
                      <MetricsTrendChartSvg
                        points={sweepData.points.map((p) => ({
                          label: p.threshold.toFixed(2),
                          precision: p.precision,
                          recall: p.recall,
                          f1: p.f1,
                        }))}
                        xAxisLabel="Threshold (desimal)"
                      />
                      <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                            <tr>
                              <th className="px-3 py-2 font-semibold">
                                Threshold
                              </th>
                              <th className="px-3 py-2 text-right font-semibold">
                                TP
                              </th>
                              <th className="px-3 py-2 text-right font-semibold">
                                FP
                              </th>
                              <th className="px-3 py-2 text-right font-semibold">
                                FN
                              </th>
                              <th className="px-3 py-2 text-right font-semibold">
                                P
                              </th>
                              <th className="px-3 py-2 text-right font-semibold">
                                R
                              </th>
                              <th className="px-3 py-2 text-right font-semibold">
                                F1
                              </th>
                              <th className="px-3 py-2 text-right font-semibold">
                                Total
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border)]">
                            {sweepData.points.map((p) => (
                              <tr key={p.threshold}>
                                <td className="px-3 py-2 font-mono font-semibold text-[var(--primary)]">
                                  {p.threshold.toFixed(2)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {p.true_positive}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {p.false_positive}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {p.false_negative}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {p.precision.toFixed(4)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {p.recall.toFixed(4)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-semibold">
                                  {p.f1.toFixed(4)}
                                </td>
                                <td className="px-3 py-2 text-right font-mono">
                                  {p.total_found}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )
                ) : (
                  <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                    Klik Sensitivitas threshold untuk memetakan kurva Precision,
                    Recall, dan F1.
                  </p>
                ))}
            </section>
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
      {isV3 && (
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
