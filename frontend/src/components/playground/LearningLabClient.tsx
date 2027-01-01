"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Play,
  Sparkles,
} from "lucide-react";
import { LearningFlowchartSvg } from "@/components/playground/LearningFlowchartSvg";
import { StageAnimationBanner } from "@/components/playground/StageAnimationBanner";
import { VectorGridModal } from "@/components/playground/VectorGridModal";
import { StageFormulaAndInputBox } from "@/components/playground/learn/StageFormulaAndInputBox";
import {
  buildVivaTraceMarkdown,
  parseRefs,
  REAL_PRESETS,
  STAGE_META,
  type LearnEvalMetrics,
} from "@/components/playground/learn/learnContent";
import { StageCosineSimilarity } from "@/components/playground/learn/stages/StageCosineSimilarity";
import { StageEvaluation } from "@/components/playground/learn/stages/StageEvaluation";
import { StageMvsrAggregation } from "@/components/playground/learn/stages/StageMvsrAggregation";
import { StagePreprocessing } from "@/components/playground/learn/stages/StagePreprocessing";
import { StageThreshold } from "@/components/playground/learn/stages/StageThreshold";
import { StageTraining } from "@/components/playground/learn/stages/StageTraining";
import { StageVectorFormation } from "@/components/playground/learn/stages/StageVectorFormation";
import { VerseDetailDrawer } from "@/components/search/VerseDetailDrawer";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import {
  buildGloveCooccurrence,
  buildWord2VecContextPairs,
  computeExample5D,
  EXAMPLE_PRESETS_5D,
  EXAMPLE_VERSES_5D,
  extractCharNgrams,
  getExampleVocabTable,
  type RankedExampleVerse,
} from "@/lib/learningExample5D";
import type {
  BaseModelType,
  MultiViewAggregation,
  PlaygroundSimulateResponse,
  SemanticModelInfo,
  VectorSummary,
  WorkedExampleResponse,
  WorkedModelTrace,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

export function LearningLabClient() {
  const [dataMode, setDataMode] = useState<"example" | "real">("example");
  const [activeStep, setActiveStep] = useState(1);
  const [activeModelTab, setActiveModelTab] =
    useState<BaseModelType>("word2vec");
  const [vecTarget, setVecTarget] = useState<"verse" | "query">("verse");
  const [dimView, setDimView] = useState<"first10" | "top8">("first10");

  // Shared parameters
  const [aggregationMethod, setAggregationMethod] =
    useState<MultiViewAggregation>("score_fusion");
  const [modelWeights, setModelWeights] = useState({
    word2vec: 1.0,
    fasttext: 1.0,
    glove: 1.0,
  });
  const [votingBonus, setVotingBonus] = useState(0.05);
  const [threshold, setThreshold] = useState(0.5);

  // Example 5D state (fixed static dataset, read-only)
  const exQuery = EXAMPLE_PRESETS_5D[0].query;
  const exVerseRef = EXAMPLE_PRESETS_5D[0].defaultRef;
  const exGroundTruth = EXAMPLE_PRESETS_5D[0].groundTruth;
  const [ngramWord, setNgramWord] = useState("salat");

  // Real Backend state (query-first; sample verse auto-picks rank #1 from search)
  const [realQuery, setRealQuery] = useState(REAL_PRESETS[0].query);
  const [realGtText, setRealGtText] = useState(REAL_PRESETS[0].groundTruth);
  const [realModelsInfo, setRealModelsInfo] = useState<SemanticModelInfo[]>([]);
  const [realTrace, setRealTrace] = useState<WorkedExampleResponse | null>(null);
  const [realSim, setRealSim] = useState<PlaygroundSimulateResponse | null>(null);
  const [realLoading, setRealLoading] = useState(false);
  const [realError, setRealError] = useState<string | null>(null);
  const realInitRef = useRef(false);
  const detailTopRef = useRef<HTMLElement | null>(null);

  const handleSelectStep = useCallback((nextStep: number) => {
    setActiveStep(nextStep);
    detailTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const [copied, setCopied] = useState(false);
  const [vectorModal, setVectorModal] = useState<{
    title: string;
    vector: VectorSummary;
  } | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<{
    surah: number;
    verse: number;
  } | null>(null);

  const exampleResult = useMemo(
    () =>
      computeExample5D({
        query: exQuery,
        verseRef: exVerseRef,
        aggregationMethod,
        modelWeights,
        votingBonus,
        threshold,
      }),
    [exQuery, exVerseRef, aggregationMethod, modelWeights, votingBonus, threshold]
  );

  const coocData = useMemo(() => buildGloveCooccurrence(), []);
  const vocab5D = useMemo(
    () => getExampleVocabTable(activeModelTab),
    [activeModelTab]
  );
  const trainingContextPairs = useMemo(
    () =>
      buildWord2VecContextPairs(
        exampleResult.trace.verse_preprocessing.filtered_tokens,
        2
      ).slice(0, 12),
    [exampleResult.trace.verse_preprocessing.filtered_tokens]
  );
  const ngramList = useMemo(() => extractCharNgrams(ngramWord, 3, 4), [ngramWord]);

  const fetchRealData = useCallback(
    async (overrides?: {
      query?: string;
      surah?: number;
      verse?: number;
      agg?: MultiViewAggregation;
      weights?: { word2vec: number; fasttext: number; glove: number };
      voting?: number;
      thr?: number;
    }) => {
      const q = (overrides?.query ?? realQuery).trim();
      const agg = overrides?.agg ?? aggregationMethod;
      const mw = overrides?.weights ?? modelWeights;
      const vb = overrides?.voting ?? votingBonus;
      const thr = overrides?.thr ?? threshold;

      if (!q) {
        setRealError("Masukkan kueri terlebih dahulu.");
        return;
      }

      setRealLoading(true);
      setRealError(null);
      try {
        const simRes = await apiFetch<PlaygroundSimulateResponse>(
          "/playground/simulate",
          {
            method: "POST",
            body: JSON.stringify({
              query: q,
              model: "multiview",
              aggregation_method: agg,
              model_weights: mw,
              voting_bonus: vb,
              limit: 30,
            }),
          }
        );

        let targetSurah = overrides?.surah;
        let targetVerse = overrides?.verse;
        if (targetSurah === undefined || targetVerse === undefined) {
          const topHit = simRes.data.results[0];
          if (!topHit) {
            setRealSim(simRes.data);
            setRealTrace(null);
            setRealError(
              "Tidak ada ayat yang cocok untuk kueri tersebut. Coba kata kunci lain."
            );
            return;
          }
          targetSurah = topHit.surah_number;
          targetVerse = topHit.verse_number;
        }

        const traceRes = await apiFetch<WorkedExampleResponse>(
          "/playground/worked-example",
          {
            method: "POST",
            body: JSON.stringify({
              query: q,
              surah_number: targetSurah,
              verse_number: targetVerse,
              aggregation_method: agg,
              model_weights: mw,
              voting_bonus: vb,
              threshold: thr,
            }),
          }
        );
        setRealSim(simRes.data);
        setRealTrace(traceRes.data);
      } catch (err) {
        setRealError(
          err instanceof ApiError
            ? err.message
            : "Gagal memuat data asli dari backend."
        );
      } finally {
        setRealLoading(false);
      }
    },
    [aggregationMethod, modelWeights, realQuery, threshold, votingBonus]
  );

  useEffect(() => {
    if (dataMode !== "real" || realInitRef.current) return;
    realInitRef.current = true;
    apiFetch<SemanticModelInfo[]>("/search/models")
      .then((res) => setRealModelsInfo(res.data))
      .catch(() => setRealModelsInfo([]));
    fetchRealData();
  }, [dataMode, fetchRealData]);

  const activeData: WorkedExampleResponse | null =
    dataMode === "example" ? exampleResult.trace : realTrace;

  const activeModelTrace: WorkedModelTrace | null = useMemo(() => {
    if (!activeData) return null;
    return (
      activeData.models.find((m) => m.model_id === activeModelTab) ??
      activeData.models[0] ??
      null
    );
  }, [activeData, activeModelTab]);

  const rankedCandidates: RankedExampleVerse[] = useMemo(() => {
    if (dataMode === "example") {
      return exampleResult.rankedVerses;
    }
    if (!realSim) return [];
    return realSim.results.map((r) => ({
      ref: r.ref,
      surah_number: r.surah_number,
      verse_number: r.verse_number,
      surah_name_latin: r.surah_name_latin,
      translation_id: r.translation_id,
      similarity: r.similarity,
      word2vec: r.individual_scores?.word2vec ?? 0,
      fasttext: r.individual_scores?.fasttext ?? 0,
      glove: r.individual_scores?.glove ?? 0,
    }));
  }, [dataMode, exampleResult.rankedVerses, realSim]);

  const evalMetrics: LearnEvalMetrics = useMemo(() => {
    const gt =
      dataMode === "example" ? new Set(exGroundTruth) : parseRefs(realGtText);
    const passed = rankedCandidates.filter((r) => r.similarity >= threshold);
    const foundRefs = new Set(passed.map((r) => r.ref));

    const tpList = [...foundRefs].filter((ref) => gt.has(ref));
    const fpList = [...foundRefs].filter((ref) => !gt.has(ref));
    const fnList = [...gt].filter((ref) => !foundRefs.has(ref));
    const tnList = rankedCandidates
      .map((r) => r.ref)
      .filter((ref) => !gt.has(ref) && !foundRefs.has(ref));

    const tp = tpList.length;
    const fp = fpList.length;
    const fn = fnList.length;
    const tn = tnList.length;
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 =
      precision + recall > 0
        ? (2 * precision * recall) / (precision + recall)
        : 0;

    return {
      gtCount: gt.size,
      passed,
      tpList,
      fpList,
      fnList,
      tnList,
      tp,
      fp,
      fn,
      tn,
      precision,
      recall,
      f1,
    };
  }, [dataMode, exGroundTruth, rankedCandidates, realGtText, threshold]);

  const mvsrComparison = useMemo(() => {
    if (!activeData) return [];
    const mids: BaseModelType[] = ["word2vec", "fasttext", "glove"];
    const byId = Object.fromEntries(
      activeData.models.map((m) => [m.model_id, m])
    ) as Record<BaseModelType, WorkedModelTrace | undefined>;
    const sumW = mids.reduce((acc, m) => acc + modelWeights[m], 0);
    const strongCount = mids.filter(
      (m) => (byId[m]?.cosine_similarity ?? 0) >= 0.25
    ).length;

    const activePairs = mids
      .map((m) => ({
        s: byId[m]?.cosine_similarity ?? 0,
        w: modelWeights[m],
      }))
      .filter((p) => p.s > 0);
    let scoreFusion = 0;
    if (activePairs.length > 0) {
      const d = activePairs.reduce((a, p) => a + p.w, 0);
      const avg =
        d > 1e-6
          ? activePairs.reduce((a, p) => a + p.s * p.w, 0) / d
          : activePairs.reduce((a, p) => a + p.s, 0) / activePairs.length;
      scoreFusion = Math.min(avg + (strongCount >= 2 ? votingBonus : 0), 1);
    }

    const maxRank = dataMode === "example" ? EXAMPLE_VERSES_5D.length : 90;
    const rankDenom = maxRank * Math.max(sumW, 1e-6);
    const rankTotal = mids.reduce((acc, m) => {
      const r = byId[m]?.rank_in_corpus;
      if (r !== null && r !== undefined && r <= maxRank) {
        return acc + modelWeights[m] * (maxRank - (r - 1));
      }
      return acc;
    }, 0);
    const rankFusion = Math.min(rankTotal / rankDenom, 1);

    const nonOov = mids.filter((m) => Boolean(byId[m]?.query_vector));
    const weighted = nonOov.filter((m) => modelWeights[m] > 1e-12);
    const active = weighted.length > 0 ? weighted : nonOov;
    const activeW =
      weighted.length > 0
        ? active.map((m) => modelWeights[m])
        : active.map(() => 1);
    let concatScore = 0;
    if (active.length > 0) {
      const wNorm = Math.sqrt(activeW.reduce((a, w) => a + w * w, 0));
      const nf = Math.max(wNorm * Math.sqrt(active.length), 1e-6);
      const num = active.reduce(
        (a, m, i) =>
          a + activeW[i] * Math.max(byId[m]?.cosine_similarity ?? 0, 0),
        0
      );
      concatScore = Math.min(num / nf, 1);
    }

    return [
      {
        id: "score_fusion" as MultiViewAggregation,
        label: "Score Fusion",
        note: "Rata-rata skor berbobot dan bonus voting",
        score: scoreFusion,
      },
      {
        id: "rank_fusion" as MultiViewAggregation,
        label: "Rank Fusion",
        note: `Berbasis peringkat (max_rank=${maxRank})`,
        score: rankFusion,
      },
      {
        id: "concatenation" as MultiViewAggregation,
        label: "Concatenation",
        note: "Gabungan vektor L2 lintas model aktif",
        score: concatScore,
      },
    ];
  }, [activeData, dataMode, modelWeights, votingBonus]);

  const stepBadges = useMemo<Partial<Record<number, string>>>(() => {
    const badges: Partial<Record<number, string>> = {};
    if (activeData) {
      const m =
        activeData.models.find((item) => item.model_id === activeModelTab) ??
        activeData.models[0];
      if (m && m.cosine_similarity !== null) {
        badges[4] = m.cosine_similarity.toFixed(2);
      }
      badges[5] = activeData.aggregation.final_score.toFixed(2);
      badges[6] = `≥ ${threshold.toFixed(2)}`;
      badges[7] = `F1 ${evalMetrics.f1.toFixed(2)}`;
    }
    return badges;
  }, [activeData, activeModelTab, evalMetrics.f1, threshold]);

  async function handleCopyVivaTrace() {
    if (!activeData) return;
    const text = buildVivaTraceMarkdown({
      dataMode,
      activeData,
      threshold,
      evalMetrics,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setRealError("Tidak dapat menyalin ke clipboard.");
    }
  }

  const stageInfo = STAGE_META[activeStep];
  const mvsrRelevant = Boolean(
    activeData && activeData.aggregation.final_score >= threshold
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
          Simulasi Embedding
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--text-muted)]">
          Alur 7 tahap dari pelatihan model sampai evaluasi akhir (Precision,
          Recall, F1-Score) dengan rumus dan angka yang bisa diuji langsung.
        </p>
      </div>

      {/* Data Mode Selector */}
      <section className="grid gap-3 md:grid-cols-2">
        <button
          type="button"
          onClick={() => setDataMode("example")}
          className={cn(
            "flex items-start gap-3 rounded-xl border p-4 text-left transition-all cursor-pointer",
            dataMode === "example"
              ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 ring-1 ring-[var(--primary)]/30"
              : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60"
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
              dataMode === "example"
                ? "bg-[var(--primary)] text-white"
                : "bg-[var(--surface-muted)] text-[var(--primary)]"
            )}
          >
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text)]">
              Mode Contoh (5 Dimensi · Ringkas &amp; Utuh)
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
              Memakai 5 ayat mini dengan vektor 5 dimensi (Ibadah, Sedekah,
              Kesabaran, Waktu, Doa). Semua angka tampil utuh untuk dicek
              manual.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDataMode("real")}
          className={cn(
            "flex items-start gap-3 rounded-xl border p-4 text-left transition-all cursor-pointer",
            dataMode === "real"
              ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 ring-1 ring-[var(--primary)]/30"
              : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60"
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
              dataMode === "real"
                ? "bg-[var(--primary)] text-white"
                : "bg-[var(--surface-muted)] text-[var(--primary)]"
            )}
          >
            <Database className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text)]">
              Mode Data Asli (Live · 6.236 Ayat)
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
              Mengambil vektor dan skor dari backend aktif (Word2Vec, FastText,
              GloVe) untuk kueri dan ayat pilihan Anda.
            </p>
          </div>
        </button>
      </section>

      {/* Parameter Bar */}
      <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        {dataMode === "example" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="rounded bg-[var(--primary-soft)] px-2 py-0.5 font-semibold text-[var(--primary)]">
                Data contoh tetap
              </span>
              <span>
                Kueri:{" "}
                <strong className="font-mono text-[var(--text)]">
                  &ldquo;{exQuery}&rdquo;
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Ayat sampel:{" "}
                <strong className="font-mono text-[var(--text)]">
                  QS. Al-Baqarah ({exVerseRef})
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>Korpus: 5 ayat</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Pilih metode MVSR"
                value={aggregationMethod}
                onChange={(e) =>
                  setAggregationMethod(e.target.value as MultiViewAggregation)
                }
                className="h-8 w-auto min-w-[130px] py-0.5 text-xs"
              >
                <option value="score_fusion">Score fusion</option>
                <option value="rank_fusion">Rank fusion</option>
                <option value="concatenation">Concatenation</option>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyVivaTrace}
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Salin Trace
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchRealData();
              }}
              className="grid gap-2.5 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-6">
                <label
                  htmlFor="learn-real-q"
                  className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                >
                  Kueri pencarian (otomatis membedah ayat peringkat #1 dari
                  6.236 ayat)
                </label>
                <Input
                  id="learn-real-q"
                  value={realQuery}
                  onChange={(e) => setRealQuery(e.target.value)}
                  placeholder="Contoh: salat, zakat, haji, sabar"
                  className="h-9 text-xs"
                />
              </div>
              <div className="md:col-span-3">
                <label
                  htmlFor="learn-real-agg"
                  className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                >
                  Metode MVSR
                </label>
                <Select
                  id="learn-real-agg"
                  value={aggregationMethod}
                  onChange={(e) =>
                    setAggregationMethod(e.target.value as MultiViewAggregation)
                  }
                  className="h-9 text-xs"
                >
                  <option value="score_fusion">Score fusion</option>
                  <option value="rank_fusion">Rank fusion</option>
                  <option value="concatenation">Concatenation</option>
                </Select>
              </div>
              <div className="flex gap-2 md:col-span-3">
                <Button
                  type="submit"
                  size="sm"
                  disabled={realLoading}
                  className="h-9 flex-1"
                >
                  <Play className="h-3.5 w-3.5" />
                  {realLoading ? "Mencari..." : "Cari & Bedah"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!activeData}
                  onClick={handleCopyVivaTrace}
                  className="h-9 px-2.5"
                  title="Salin Trace"
                  aria-label="Salin Trace"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[var(--text-muted)]">
                  Preset kueri:
                </span>
                {REAL_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setRealQuery(p.query);
                      setRealGtText(p.groundTruth);
                      fetchRealData({ query: p.query });
                    }}
                    className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {p.label.split(" (")[0]}
                  </button>
                ))}
              </div>
              {realTrace && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Ayat sampel bedah:{" "}
                  <strong className="font-mono text-[var(--text)]">
                    QS. {realTrace.surah_name_latin} ({realTrace.ref})
                  </strong>{" "}
                  (ganti lewat daftar di Tahap 6)
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {dataMode === "real" && realError && (
        <Alert variant="error">{realError}</Alert>
      )}

      {/* 2-Column Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-4">
          <div className="lg:sticky lg:top-24">
            <LearningFlowchartSvg
              activeStep={activeStep}
              onSelectStep={handleSelectStep}
              stepBadges={stepBadges}
            />
          </div>
        </aside>

        <section
          ref={detailTopRef}
          className="flex scroll-mt-24 flex-col justify-between space-y-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-8"
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div>
                {stageInfo.conceptTag && (
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
                    {stageInfo.conceptTag}
                  </p>
                )}
                <h2 className="text-base font-bold text-[var(--text)]">
                  {stageInfo.title}
                </h2>
              </div>
              <span className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--primary)]">
                {dataMode === "example" ? "Contoh 5D" : "Data Asli"}
              </span>
            </div>

            <div className="rounded-xl border-l-4 border-l-[var(--primary)] bg-[var(--primary-soft)]/35 px-4 py-3 text-xs leading-relaxed text-[var(--text)]">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
                Cara Kerjanya
              </p>
              <p>{stageInfo.plainExplanation}</p>
            </div>

            <StageFormulaAndInputBox
              activeStep={activeStep}
              dataMode={dataMode}
              formulaTitle={stageInfo.formulaTitle}
              formulaBody={stageInfo.formulaBody}
              activeData={activeData}
              activeModelTrace={activeModelTrace}
              threshold={threshold}
              evalMetrics={evalMetrics}
              totalCandidates={rankedCandidates.length}
              realVocabCount={
                realModelsInfo.find((m) => m.id === activeModelTab)?.vocab_size
              }
              rankedCandidates={rankedCandidates}
              mvsrComparison={mvsrComparison}
              realModelsInfo={realModelsInfo}
            />

            <StageAnimationBanner
              step={activeStep}
              dataMode={dataMode}
              activeModelLabel={activeModelTrace?.label}
              threshold={threshold}
              mvsrScore={activeData?.aggregation.final_score}
            />

            {dataMode === "real" && realLoading && !activeData ? (
              <div className="space-y-3">
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-44 w-full rounded-xl" />
              </div>
            ) : activeStep === 1 ? (
              <StageTraining
                dataMode={dataMode}
                activeModelTab={activeModelTab}
                onSelectModelTab={setActiveModelTab}
                exampleRef={exampleResult.trace.ref}
                trainingContextPairs={trainingContextPairs}
                ngramWord={ngramWord}
                onSelectNgramWord={setNgramWord}
                ngramList={ngramList}
                coocData={coocData}
                vocab5D={vocab5D}
                realModelsInfo={realModelsInfo}
              />
            ) : !activeData ? (
              <Alert variant="info">
                Tekan tombol <strong>Hitung</strong> untuk memuat data asli.
              </Alert>
            ) : activeStep === 2 ? (
              <StagePreprocessing
                activeData={activeData}
                onOpenTafsir={(surah, verse) => setDrawerTarget({ surah, verse })}
              />
            ) : activeStep === 3 ? (
              <StageVectorFormation
                dataMode={dataMode}
                activeData={activeData}
                activeModelTab={activeModelTab}
                onSelectModelTab={setActiveModelTab}
                activeModelTrace={activeModelTrace}
                vecTarget={vecTarget}
                onSelectVecTarget={setVecTarget}
                onOpenVectorModal={(title, vector) =>
                  setVectorModal({ title, vector })
                }
              />
            ) : activeStep === 4 ? (
              <StageCosineSimilarity
                dataMode={dataMode}
                activeData={activeData}
                activeModelTab={activeModelTab}
                onSelectModelTab={setActiveModelTab}
                activeModelTrace={activeModelTrace}
                dimView={dimView}
                onSelectDimView={setDimView}
              />
            ) : activeStep === 5 ? (
              <StageMvsrAggregation
                dataMode={dataMode}
                activeData={activeData}
                aggregationMethod={aggregationMethod}
                modelWeights={modelWeights}
                onChangeModelWeight={(model, value) =>
                  setModelWeights((prev) => ({ ...prev, [model]: value }))
                }
                votingBonus={votingBonus}
                onChangeVotingBonus={setVotingBonus}
                realLoading={realLoading}
                onApplyRealWeights={() => fetchRealData()}
                mvsrComparison={mvsrComparison}
              />
            ) : activeStep === 6 ? (
              <StageThreshold
                dataMode={dataMode}
                activeData={activeData}
                threshold={threshold}
                onChangeThreshold={setThreshold}
                passedCount={evalMetrics.passed.length}
                rankedCandidates={rankedCandidates}
                mvsrRelevant={mvsrRelevant}
                onInspectVerse={(surah, verse) =>
                  fetchRealData({ surah, verse })
                }
              />
            ) : (
              <StageEvaluation
                dataMode={dataMode}
                exGroundTruth={exGroundTruth}
                realGtText={realGtText}
                onChangeRealGtText={setRealGtText}
                threshold={threshold}
                onChangeThreshold={setThreshold}
                evalMetrics={evalMetrics}
                totalCandidates={rankedCandidates.length}
              />
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeStep <= 1}
              onClick={() => handleSelectStep(Math.max(1, activeStep - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Sebelumnya
            </Button>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              Tahap {activeStep} / 7
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={activeStep >= 7}
              onClick={() => handleSelectStep(Math.min(7, activeStep + 1))}
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </section>
      </div>

      <VectorGridModal
        open={Boolean(vectorModal)}
        onClose={() => setVectorModal(null)}
        title={vectorModal?.title || "Vektor"}
        vector={vectorModal?.vector || null}
        filename={`learn_vector_${activeModelTab}.json`}
      />

      <VerseDetailDrawer
        target={drawerTarget}
        onClose={() => setDrawerTarget(null)}
        onNavigate={(surah, verse) => setDrawerTarget({ surah, verse })}
      />
    </div>
  );
}
