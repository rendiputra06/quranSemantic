"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import { SubStepBlock } from "@/components/playground/learn/SubStepBlock";
import type { RankedExampleVerse } from "@/lib/learningExample5D";
import type { WorkedExampleResponse } from "@/lib/types/api";
import { cn } from "@/lib/utils";

export function StageThreshold({
  dataMode,
  activeData,
  threshold,
  onChangeThreshold,
  passedCount,
  rankedCandidates,
  mvsrRelevant,
  onInspectVerse,
}: {
  dataMode?: "example" | "real";
  activeData: WorkedExampleResponse;
  threshold: number;
  onChangeThreshold: (value: number) => void;
  passedCount: number;
  rankedCandidates: RankedExampleVerse[];
  mvsrRelevant: boolean;
  onInspectVerse?: (surah: number, verse: number) => void;
}) {
  return (
    <div className="flex flex-col">
      <SubStepBlock
        code="6.1"
        title="Atur Threshold (θ) dan Keputusan Ayat Sampel"
        description="Geser batas lulus θ untuk melihat perubahan status Relevan atau Gugur tanpa mengubah skor MVSR."
      >
        <div className="grid gap-4 md:grid-cols-12 md:items-center">
          <div className="md:col-span-7">
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-[var(--text-muted)]">
                Geser Threshold (θ)
              </span>
              <span className="font-mono font-semibold text-[var(--primary)]">
                {threshold.toFixed(2)} ({passedCount} / {rankedCandidates.length}{" "}
                lolos)
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={threshold}
              onChange={(e) => onChangeThreshold(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-amber-500"
            />
          </div>
          <div
            className={cn(
              "flex items-center gap-2.5 rounded-xl border p-3 md:col-span-5",
              mvsrRelevant
                ? "border-emerald-500/40 bg-emerald-500/10"
                : "border-red-500/40 bg-red-500/10"
            )}
          >
            {mvsrRelevant ? (
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="h-6 w-6 shrink-0 text-red-500" />
            )}
            <div className="text-xs">
              <p className="font-bold text-[var(--text)]">
                Ayat sampel {activeData.ref}:{" "}
                {mvsrRelevant ? "Relevan" : "Gugur"}
              </p>
              <p className="font-mono text-sm font-bold text-[var(--text)] sm:text-base">
                {activeData.aggregation.final_score.toFixed(4)}{" "}
                {mvsrRelevant ? "≥" : "<"} {threshold.toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      </SubStepBlock>

      <SubStepBlock
        code="6.2"
        title="Grafik Batang dan Garis Batas Threshold"
        description="Garis putus-putus menunjukkan posisi θ. Ayat yang melewati garis lolos sebagai hasil pencarian."
      >
        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>Top-{Math.min(rankedCandidates.length, 10)} kandidat ayat</span>
          <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
            Garis batas θ = {threshold.toFixed(2)}
          </span>
        </div>
        <div className="space-y-2 pt-1">
          {rankedCandidates.slice(0, 10).map((r) => {
            const pass = r.similarity >= threshold;
            const pct = Math.max(0, Math.min(100, r.similarity * 100));
            return (
              <div
                key={`bar-${r.ref}`}
                className="grid grid-cols-12 items-center gap-2 text-[11px]"
              >
                <span className="col-span-3 truncate font-mono font-medium text-[var(--text)] sm:col-span-2">
                  {r.ref}
                </span>
                <div className="relative col-span-7 h-5 overflow-hidden rounded bg-[var(--surface-muted)] sm:col-span-8">
                  <div
                    className={cn(
                      "h-full rounded transition-all",
                      pass ? "bg-emerald-500/80" : "bg-slate-400/50"
                    )}
                    style={{ width: `${pct}%` }}
                  />
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0 border-l-2 border-dashed border-amber-500"
                    style={{ left: `${threshold * 100}%` }}
                  />
                </div>
                <span
                  className={cn(
                    "col-span-2 text-right font-mono font-semibold",
                    pass ? "text-[var(--primary)]" : "text-[var(--text-muted)]"
                  )}
                >
                  {r.similarity.toFixed(2)}
                </span>
              </div>
            );
          })}
        </div>
      </SubStepBlock>

      <SubStepBlock
        code="6.3"
        title="Tabel Peringkat Kandidat (Status Lolos / Gugur)"
        description="Daftar ayat terurut berdasarkan skor MVSR beserta status lolos atau gugur terhadap nilai θ."
        isLast
      >
        <div className="max-h-72 overflow-auto rounded-xl border border-[var(--border)]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2">Ayat</th>
                <th className="px-2 py-2 text-right">W2V</th>
                <th className="px-2 py-2 text-right">FT</th>
                <th className="px-2 py-2 text-right">GloVe</th>
                <th className="px-2 py-2 text-right">MVSR</th>
                <th className="px-3 py-2 text-center">Status</th>
                {dataMode === "real" && onInspectVerse && (
                  <th className="px-3 py-2 text-center">Bedah</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rankedCandidates.map((r) => {
                const pass = r.similarity >= threshold;
                const isInspected = r.ref === activeData.ref;
                return (
                  <tr
                    key={r.ref}
                    className={cn(
                      isInspected && "bg-[var(--primary-soft)]/30",
                      !pass && "opacity-60"
                    )}
                  >
                    <td className="px-3 py-2 font-medium text-[var(--text)]">
                      QS. {r.surah_name_latin} ({r.ref})
                      {isInspected && (
                        <span className="ml-1.5 rounded bg-[var(--primary)] px-1.5 py-0.5 text-[10px] font-medium text-white">
                          Sampel
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right font-mono">
                      {r.word2vec.toFixed(4)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono">
                      {r.fasttext.toFixed(4)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono">
                      {r.glove.toFixed(4)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-bold text-[var(--primary)]">
                      {r.similarity.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={cn(
                          "rounded px-2 py-0.5 text-[10px] font-semibold",
                          pass
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                        )}
                      >
                        {pass ? "Lolos" : "Gugur"}
                      </span>
                    </td>
                    {dataMode === "real" && onInspectVerse && (
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onInspectVerse(r.surah_number, r.verse_number)
                          }
                          disabled={isInspected}
                          className={cn(
                            "rounded border px-2 py-0.5 text-[10px] font-medium transition-colors",
                            isInspected
                              ? "border-[var(--border)] text-[var(--text-muted)] opacity-60"
                              : "border-[var(--primary)]/50 text-[var(--primary)] hover:bg-[var(--primary-soft)] cursor-pointer"
                          )}
                        >
                          {isInspected ? "Aktif" : "Pilih"}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SubStepBlock>
    </div>
  );
}
