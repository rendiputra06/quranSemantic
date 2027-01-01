"use client";

import { SubStepBlock } from "@/components/playground/learn/SubStepBlock";
import { Button } from "@/components/ui/Button";
import type {
  MultiViewAggregation,
  WorkedExampleResponse,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

export function StageMvsrAggregation({
  dataMode,
  activeData,
  aggregationMethod,
  modelWeights,
  onChangeModelWeight,
  votingBonus,
  onChangeVotingBonus,
  realLoading,
  onApplyRealWeights,
  mvsrComparison,
}: {
  dataMode: "example" | "real";
  activeData: WorkedExampleResponse;
  aggregationMethod: MultiViewAggregation;
  modelWeights: { word2vec: number; fasttext: number; glove: number };
  onChangeModelWeight: (
    model: "word2vec" | "fasttext" | "glove",
    value: number
  ) => void;
  votingBonus: number;
  onChangeVotingBonus: (value: number) => void;
  realLoading: boolean;
  onApplyRealWeights: () => void;
  mvsrComparison: Array<{
    id: MultiViewAggregation;
    label: string;
    note: string;
    score: number;
  }>;
}) {
  return (
    <div className="flex flex-col">
      <SubStepBlock
        code="5.1"
        title="Atur Bobot Model dan Bonus Voting"
        description="Geser bobot tiap model untuk mengatur kontribusinya, serta tentukan tambahan skor bila minimal 2 model sepakat."
      >
        <div className="grid gap-4 sm:grid-cols-4">
          {(["word2vec", "fasttext", "glove"] as const).map((mid) => (
            <div key={mid}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="capitalize text-[var(--text-muted)]">
                  Bobot {mid}
                </span>
                <span className="font-mono font-semibold text-[var(--text)]">
                  {modelWeights[mid].toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.1}
                value={modelWeights[mid]}
                onChange={(e) =>
                  onChangeModelWeight(mid, Number(e.target.value))
                }
                className="h-2 w-full cursor-pointer accent-emerald-600"
              />
            </div>
          ))}
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-[var(--text-muted)]">Voting bonus</span>
              <span className="font-mono font-semibold text-[var(--text)]">
                +{votingBonus.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.2}
              step={0.01}
              value={votingBonus}
              onChange={(e) => onChangeVotingBonus(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-emerald-600"
            />
          </div>
        </div>

        {dataMode === "real" && (
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={realLoading}
              onClick={onApplyRealWeights}
            >
              Terapkan Bobot ke Data Asli
            </Button>
          </div>
        )}
      </SubStepBlock>

      <SubStepBlock
        code="5.2"
        title="Cek Kelayakan Voting dan Substitusi Rumus"
        description="Sistem memeriksa model mana yang mencapai skor ≥ 0.25, lalu memasukkan ketiga skor Cosine ke rumus MVSR aktif."
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--primary-soft)]/30 px-4 py-3 text-xs">
          <div className="space-y-1.5 text-[var(--text-muted)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {activeData.models.map((m) => {
                const strong =
                  m.cosine_similarity !== null && m.cosine_similarity >= 0.25;
                return (
                  <span
                    key={m.model_id}
                    className={cn(
                      "rounded border px-2 py-0.5 font-mono text-[10px] font-semibold",
                      strong
                        ? "border-emerald-500/40 bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
                    )}
                  >
                    {m.label} ≥ 0.25 {strong ? "✓" : "✗"}
                  </span>
                );
              })}
            </div>
            <p>
              Bonus voting:{" "}
              <span className="font-mono font-semibold text-[var(--text)]">
                {activeData.aggregation.voting_applied
                  ? `Aktif (+${activeData.aggregation.voting_bonus.toFixed(2)}) karena ${activeData.aggregation.strong_model_count} model ≥ 0.25`
                  : `Tidak aktif (${activeData.aggregation.strong_model_count} model ≥ 0.25, syarat minimal 2)`}
              </span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-[var(--text-muted)]">
              Skor Akhir MVSR
            </p>
            <p className="font-mono text-3xl font-extrabold text-[var(--primary)] sm:text-4xl">
              {activeData.aggregation.final_score.toFixed(4)}
            </p>
          </div>
        </div>

        <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-slate-950 p-3.5 font-mono text-xs">
          <p className="text-[10px] uppercase tracking-wider text-slate-400">
            Substitusi Angka Aktual ({activeData.aggregation.method})
          </p>
          <p className="break-words text-emerald-400">
            {activeData.aggregation.formula_substituted}
          </p>
        </div>
      </SubStepBlock>

      <SubStepBlock
        code="5.3"
        title="Perbandingan 3 Strategi MVSR"
        description="Bandingkan skor akhir ayat sampel jika dihitung memakai Score Fusion, Rank Fusion, atau Concatenation."
        isLast
      >
        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2">Strategi</th>
                <th className="px-3 py-2">Karakteristik</th>
                <th className="px-3 py-2 text-right">Skor Akhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {mvsrComparison.map((row) => {
                const isActive = row.id === aggregationMethod;
                return (
                  <tr
                    key={row.id}
                    className={isActive ? "bg-[var(--primary-soft)]/35" : ""}
                  >
                    <td className="px-3 py-2 font-semibold text-[var(--text)]">
                      {row.label}
                      {isActive && (
                        <span className="ml-2 rounded bg-[var(--primary)] px-1.5 py-0.5 text-[10px] font-medium text-white">
                          Aktif
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[var(--text-muted)]">
                      {row.note}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-[var(--primary)]">
                      {row.score.toFixed(4)}
                    </td>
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
