"use client";

import { useState } from "react";
import { ArrowDownRight, Expand } from "lucide-react";
import { FormulaDetailModal } from "@/components/playground/learn/FormulaDetailModal";
import type { LearnEvalMetrics } from "@/components/playground/learn/learnContent";
import type { RankedExampleVerse } from "@/lib/learningExample5D";
import type {
  MultiViewAggregation,
  SemanticModelInfo,
  WorkedExampleResponse,
  WorkedModelTrace,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

export function StageFormulaAndInputBox({
  activeStep,
  dataMode,
  formulaTitle,
  formulaBody,
  activeData,
  activeModelTrace,
  threshold,
  evalMetrics,
  totalCandidates,
  realVocabCount,
  rankedCandidates,
  mvsrComparison,
  realModelsInfo,
}: {
  activeStep: number;
  dataMode: "example" | "real";
  formulaTitle: string;
  formulaBody: string;
  activeData: WorkedExampleResponse | null;
  activeModelTrace: WorkedModelTrace | null;
  threshold: number;
  evalMetrics: LearnEvalMetrics;
  totalCandidates: number;
  realVocabCount?: number;
  rankedCandidates: RankedExampleVerse[];
  mvsrComparison: Array<{
    id: MultiViewAggregation;
    label: string;
    note: string;
    score: number;
  }>;
  realModelsInfo: SemanticModelInfo[];
}) {
  const [detailOpen, setDetailOpen] = useState(false);
  const mvsrScore = activeData?.aggregation.final_score ?? null;
  const isRelevant = mvsrScore !== null && mvsrScore >= threshold;

  const prevInputTitle =
    activeStep === 1
      ? "Input Awal: Korpus Latih"
      : activeStep === 2
        ? "Input dari Tahap 1"
        : activeStep === 3
          ? "Input dari Tahap 1 dan Tahap 2"
          : activeStep === 4
            ? "Input dari Tahap 3"
            : activeStep === 5
              ? "Input dari Tahap 4"
              : activeStep === 6
                ? "Input dari Tahap 5"
                : "Input dari Tahap 6";

  let liveApplication = "";
  let liveResult = "";
  let liveAccent: "emerald" | "red" = "emerald";

  if (activeStep === 1) {
    if (dataMode === "example") {
      liveApplication = "5 ayat contoh → 16 kata kamus → vektor 5 dimensi per model";
      liveResult = "3 model siap (5D)";
    } else {
      liveApplication = `6.236 ayat Al-Qur'an → ${
        realVocabCount ? realVocabCount.toLocaleString("id-ID") : "ribuan"
      } kata terindeks`;
      liveResult = `${activeModelTrace?.dimension ?? "-"}D (${activeModelTrace?.label ?? "Aktif"})`;
    }
  } else if (activeStep === 2 && activeData) {
    const qAll = activeData.query_preprocessing.tokens_all.length;
    const qClean = activeData.query_preprocessing.filtered_tokens.length;
    const vAll = activeData.verse_preprocessing.tokens_all.length;
    const vClean = activeData.verse_preprocessing.filtered_tokens.length;
    liveApplication = `Kueri: ${qAll} token → ${qClean} bermakna  |  QS. ${activeData.ref}: ${vAll} token → ${vClean} bermakna`;
    liveResult = `${qClean} + ${vClean} token bersih`;
  } else if (activeStep === 3 && activeModelTrace && activeModelTrace.ready) {
    const meanD1 = activeModelTrace.verse_mean_preview[0] ?? 0;
    const rawMag = activeModelTrace.verse_raw_magnitude;
    const finalD1 = activeModelTrace.verse_vector?.values_preview[0] ?? 0;
    liveApplication = `Mean d1 = ${meanD1.toFixed(4)}  |  ||v_mean|| = ${rawMag.toFixed(6)}  |  ${meanD1.toFixed(4)} / ${rawMag.toFixed(4)}`;
    liveResult = `v_final[d1] = ${finalD1.toFixed(4)}`;
  } else if (
    activeStep === 4 &&
    activeModelTrace &&
    activeModelTrace.cosine_similarity !== null
  ) {
    liveApplication = `${activeModelTrace.dot_product?.toFixed(6) ?? "-"} / (${activeModelTrace.query_norm?.toFixed(4) ?? "-"} × ${activeModelTrace.verse_norm?.toFixed(4) ?? "-"})`;
    liveResult = `Cosine = ${activeModelTrace.cosine_similarity.toFixed(4)}`;
  } else if (activeStep === 5 && activeData) {
    liveApplication = activeData.aggregation.formula_substituted;
    liveResult = `MVSR = ${activeData.aggregation.final_score.toFixed(4)}`;
  } else if (activeStep === 6 && mvsrScore !== null) {
    liveApplication = `${mvsrScore.toFixed(4)} ${isRelevant ? "≥" : "<"} ${threshold.toFixed(2)}`;
    liveResult = isRelevant ? "RELEVAN (LOLOS)" : "GUGUR";
    liveAccent = isRelevant ? "emerald" : "red";
  } else if (activeStep === 7) {
    liveApplication = `P = ${evalMetrics.tp}/(${evalMetrics.tp}+${evalMetrics.fp}) = ${evalMetrics.precision.toFixed(4)}  |  R = ${evalMetrics.tp}/(${evalMetrics.tp}+${evalMetrics.fn}) = ${evalMetrics.recall.toFixed(4)}`;
    liveResult = `F1 = ${evalMetrics.f1.toFixed(4)}`;
  }

  return (
    <div className="space-y-3">
      {/* Previous Stage Carry-Over Input */}
      <div className="rounded-xl border border-emerald-500/30 bg-[var(--primary-soft)]/25 p-3.5 text-xs">
        <div className="mb-2 flex items-center gap-1.5 font-semibold text-[var(--primary)]">
          <ArrowDownRight className="h-4 w-4 shrink-0" />
          <span>{prevInputTitle}</span>
        </div>

        {activeStep === 1 ? (
          <p className="text-[var(--text-muted)]">
            Korpus aktif:{" "}
            <strong className="font-mono text-[var(--text)]">
              {dataMode === "example" ? "5 ayat contoh" : "6.236 ayat Al-Qur'an"}
            </strong>{" "}
            untuk melatih 3 model:{" "}
            <strong className="text-[var(--text)]">
              Word2Vec, FastText, GloVe
            </strong>
            .
          </p>
        ) : !activeData ? (
          <p className="text-[var(--text-muted)]">Menunggu data aktif...</p>
        ) : activeStep === 2 ? (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[var(--text-muted)]">
            <span>
              Kueri mentah:{" "}
              <strong className="font-mono text-[var(--text)]">
                &ldquo;{activeData.query}&rdquo;
              </strong>
            </span>
            <span>
              Ayat sampel:{" "}
              <strong className="font-mono text-[var(--text)]">
                QS. {activeData.surah_name_latin} ({activeData.ref})
              </strong>
            </span>
          </div>
        ) : activeStep === 3 ? (
          <div className="space-y-1 font-mono text-[11px] text-[var(--text-muted)]">
            <p>
              Token kueri:{" "}
              <strong className="text-[var(--text)]">
                [{activeData.query_preprocessing.filtered_tokens.join(", ")}]
              </strong>
            </p>
            <p className="line-clamp-2">
              Token ayat ({activeData.verse_preprocessing.filtered_tokens.length}
              ):{" "}
              <strong className="text-[var(--text)]">
                [{activeData.verse_preprocessing.filtered_tokens.join(", ")}]
              </strong>
            </p>
            {activeModelTrace && (
              <p>
                Kamus model aktif:{" "}
                <strong className="text-[var(--primary)]">
                  {activeModelTrace.label} ({activeModelTrace.dimension}D)
                </strong>
              </p>
            )}
          </div>
        ) : activeStep === 4 ? (
          <div className="space-y-1 font-mono text-[11px] text-[var(--text-muted)]">
            <p>
              Model:{" "}
              <strong className="text-[var(--text)]">
                {activeModelTrace?.label ?? "-"} (
                {activeModelTrace?.dimension ?? "-"}D)
              </strong>
            </p>
            <p className="break-all">
              q = [
              {activeModelTrace?.query_vector?.values_preview
                .slice(0, 5)
                .map((v) => v.toFixed(4))
                .join(", ") ?? "-"}
              {dataMode === "real" ? ", ..." : ""}]{" "}
              <span className="text-[var(--primary)]">
                (||q|| = {activeModelTrace?.query_norm?.toFixed(4) ?? "-"})
              </span>
            </p>
            <p className="break-all">
              v = [
              {activeModelTrace?.verse_vector?.values_preview
                .slice(0, 5)
                .map((v) => v.toFixed(4))
                .join(", ") ?? "-"}
              {dataMode === "real" ? ", ..." : ""}]{" "}
              <span className="text-[var(--primary)]">
                (||v|| = {activeModelTrace?.verse_norm?.toFixed(4) ?? "-"})
              </span>
            </p>
          </div>
        ) : activeStep === 5 ? (
          <div className="flex flex-wrap gap-2">
            {activeData.models.map((m) => (
              <span
                key={m.model_id}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-sm font-bold text-[var(--primary)]"
              >
                {m.label}:{" "}
                {m.cosine_similarity !== null
                  ? m.cosine_similarity.toFixed(4)
                  : "OOV"}
              </span>
            ))}
          </div>
        ) : activeStep === 6 ? (
          <div className="flex flex-wrap items-center gap-4 text-[var(--text-muted)]">
            <span>
              Skor Akhir MVSR ({activeData.ref}):{" "}
              <strong className="font-mono text-base font-extrabold text-[var(--primary)]">
                {mvsrScore !== null ? mvsrScore.toFixed(4) : "-"}
              </strong>
            </span>
            <span>
              Kandidat terurut:{" "}
              <strong className="font-mono text-[var(--text)]">
                {totalCandidates} ayat
              </strong>
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[var(--text-muted)]">
            <span>
              Threshold:{" "}
              <strong className="text-amber-700 dark:text-amber-400">
                θ = {threshold.toFixed(2)}
              </strong>
            </span>
            <span>
              Lolos:{" "}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {evalMetrics.passed.length} ayat
              </strong>{" "}
              ({evalMetrics.passed
                .slice(0, 5)
                .map((p) => p.ref)
                .join(", ") || "-"}
              {evalMetrics.passed.length > 5 ? ", ..." : ""})
            </span>
            <span>
              Gugur:{" "}
              <strong className="text-red-600 dark:text-red-400">
                {Math.max(0, totalCandidates - evalMetrics.passed.length)} ayat
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Compact Formula + Live Data Application Box */}
      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-slate-950 p-4 font-mono text-xs">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Rumus Umum: {formulaTitle}
          </p>
          <p className="mt-1 break-words leading-relaxed text-emerald-300">
            {formulaBody}
          </p>
        </div>

        {liveApplication && (
          <div className="flex flex-col justify-between gap-2.5 border-t border-slate-800 pt-3 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Penerapan pada Data Aktif
                </p>
                <button
                  type="button"
                  onClick={() => setDetailOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-sans text-[10px] font-medium text-emerald-300 transition-colors hover:border-emerald-500/60 hover:bg-slate-800 cursor-pointer"
                >
                  <Expand className="h-3 w-3" />
                  Lihat Hitungan Lengkap
                </button>
              </div>
              <p className="mt-1 break-words leading-relaxed text-white">
                {liveApplication}
              </p>
            </div>
            {liveResult && (
              <span
                className={cn(
                  "shrink-0 rounded-md border px-2.5 py-1 text-center font-mono text-xs font-bold",
                  liveAccent === "red"
                    ? "border-red-500/40 bg-red-500/15 text-red-300"
                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                )}
              >
                {liveResult}
              </span>
            )}
          </div>
        )}
      </div>

      <FormulaDetailModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        activeStep={activeStep}
        dataMode={dataMode}
        formulaTitle={formulaTitle}
        formulaBody={formulaBody}
        activeData={activeData}
        activeModelTrace={activeModelTrace}
        threshold={threshold}
        evalMetrics={evalMetrics}
        rankedCandidates={rankedCandidates}
        mvsrComparison={mvsrComparison}
        realModelsInfo={realModelsInfo}
      />
    </div>
  );
}
