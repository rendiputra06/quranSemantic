"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SubStepBlock } from "@/components/playground/learn/SubStepBlock";
import type { LearnEvalMetrics } from "@/components/playground/learn/learnContent";
import { Input } from "@/components/ui/Input";
import { EXAMPLE_VERSES_5D } from "@/lib/learningExample5D";
import { cn } from "@/lib/utils";

export function StageEvaluation({
  dataMode,
  exGroundTruth,
  realGtText,
  onChangeRealGtText,
  threshold,
  onChangeThreshold,
  evalMetrics,
  totalCandidates,
}: {
  dataMode: "example" | "real";
  exGroundTruth: string[];
  realGtText: string;
  onChangeRealGtText: (val: string) => void;
  threshold: number;
  onChangeThreshold: (val: number) => void;
  evalMetrics: LearnEvalMetrics;
  totalCandidates: number;
}) {
  return (
    <div className="flex flex-col">
      <SubStepBlock
        code="7.1"
        title="Tentukan Kunci Jawaban (Ground Truth) dan Threshold"
        description="Kunci jawaban menjadi acuan kebenaran untuk menilai apakah ayat yang lolos pada threshold θ sudah tepat."
      >
        <div className="grid gap-4 md:grid-cols-12 md:items-start">
          <div className="space-y-2 md:col-span-7">
            <p className="text-xs font-semibold text-[var(--text)]">
              Kunci Jawaban ({evalMetrics.gtCount} ayat):
            </p>
            {dataMode === "example" ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap gap-2">
                  {EXAMPLE_VERSES_5D.map((v) => {
                    const isGt = exGroundTruth.includes(v.ref);
                    return (
                      <span
                        key={v.ref}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs",
                          isGt
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 font-semibold text-[var(--primary)]"
                            : "border-[var(--border)] text-[var(--text-muted)] opacity-60"
                        )}
                      >
                        {v.ref} {isGt ? "✓" : ""}
                      </span>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Kunci jawaban tetap untuk mode contoh.
                </p>
              </div>
            ) : (
              <Input
                value={realGtText}
                onChange={(e) => onChangeRealGtText(e.target.value)}
                placeholder="Contoh: 2:238, 2:43, 2:45"
                className="h-9 text-xs"
              />
            )}
          </div>

          <div className="md:col-span-5">
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-[var(--text-muted)]">Threshold (θ)</span>
              <span className="font-mono font-semibold text-[var(--primary)]">
                {threshold.toFixed(2)}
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
        </div>
      </SubStepBlock>

      <SubStepBlock
        code="7.2"
        title="Confusion Matrix 2×2 (TP, FP, FN, TN)"
        description="Setiap kandidat dipetakan ke 4 kelompok berdasarkan kecocokan prediksi threshold terhadap kunci jawaban."
      >
        <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full text-center text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-3 py-2 text-left">Kondisi</th>
                <th className="px-3 py-2">Kunci: Relevan</th>
                <th className="px-3 py-2">Kunci: Bukan Relevan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              <tr>
                <td className="px-3 py-2.5 text-left font-medium text-[var(--text)]">
                  Prediksi: Lolos (≥ {threshold.toFixed(2)})
                </td>
                <td className="bg-emerald-500/10 px-3 py-2.5">
                  <span className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                    TP = {evalMetrics.tp}
                  </span>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    Benar ditemukan
                  </span>
                </td>
                <td className="bg-amber-500/10 px-3 py-2.5">
                  <span className="font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                    FP = {evalMetrics.fp}
                  </span>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    Salah masuk
                  </span>
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 text-left font-medium text-[var(--text)]">
                  Prediksi: Gugur (&lt; {threshold.toFixed(2)})
                </td>
                <td className="bg-red-500/10 px-3 py-2.5">
                  <span className="font-mono text-base font-bold text-red-600 dark:text-red-400">
                    FN = {evalMetrics.fn}
                  </span>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    Terlewat
                  </span>
                </td>
                <td className="bg-[var(--surface-muted)]/40 px-3 py-2.5">
                  <span className="font-mono text-base font-bold text-[var(--text-muted)]">
                    TN = {evalMetrics.tn}
                  </span>
                  <span className="block text-[10px] text-[var(--text-muted)]">
                    Benar diabaikan
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </SubStepBlock>

      <SubStepBlock
        code="7.3"
        title="Substitusi Rumus Precision, Recall, dan F1-Score"
        description="Nilai TP, FP, dan FN dimasukkan ke rumus evaluasi untuk mengukur ketepatan, kelengkapan, dan keseimbangan hasil."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] p-3.5 text-center">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Precision (Ketepatan)
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-[var(--text)]">
              {evalMetrics.precision.toFixed(4)}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
              {evalMetrics.tp} / ({evalMetrics.tp} + {evalMetrics.fp})
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] p-3.5 text-center">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Recall (Kelengkapan)
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-[var(--text)]">
              {evalMetrics.recall.toFixed(4)}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
              {evalMetrics.tp} / ({evalMetrics.tp} + {evalMetrics.fn})
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--primary-soft)]/30 p-3.5 text-center">
            <p className="text-[11px] font-medium text-[var(--primary)]">
              F1-Score (Keseimbangan)
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-[var(--primary)]">
              {evalMetrics.f1.toFixed(4)}
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
              2×({evalMetrics.precision.toFixed(2)}×
              {evalMetrics.recall.toFixed(2)}) / (
              {evalMetrics.precision.toFixed(2)}+
              {evalMetrics.recall.toFixed(2)})
            </p>
          </div>
        </div>
      </SubStepBlock>

      <SubStepBlock
        code="7.4"
        title="Rincian Ayat (TP / FP / FN) dan Catatan Interpretasi"
        description="Daftar referensi ayat pada tiap kategori beserta saran arah penyesuaian threshold dari kondisi FP dan FN saat ini."
        isLast
      >
        <div className="rounded-xl border-l-4 border-l-[var(--primary)] bg-[var(--primary-soft)]/30 px-4 py-2.5 text-xs leading-relaxed text-[var(--text)]">
          <span className="font-semibold text-[var(--primary)]">
            Interpretasi:
          </span>{" "}
          {evalMetrics.fp > 0 && evalMetrics.fn > 0
            ? `Ada ${evalMetrics.fp} ayat salah masuk (FP) dan ${evalMetrics.fn} ayat terlewat (FN). Naikkan threshold untuk menaikkan Precision, atau turunkan untuk menaikkan Recall.`
            : evalMetrics.fp > 0
              ? `Seluruh kunci jawaban tertangkap (Recall 1.0000), dengan ${evalMetrics.fp} ayat non-kunci ikut lolos. Naikkan threshold untuk memperketat Precision.`
              : evalMetrics.fn > 0
                ? `Tidak ada hasil salah (Precision 1.0000), namun ${evalMetrics.fn} ayat kunci belum tertangkap. Turunkan threshold untuk menaikkan Recall.`
                : evalMetrics.tp > 0
                  ? `Semua ayat kunci pada kandidat uji tertangkap tanpa salah masuk (F1 = 1.0000).`
                  : `Belum ada ayat relevan yang lolos pada threshold ${threshold.toFixed(2)}. Turunkan threshold untuk melihat hasil yang cocok.`}
        </div>

        <div className="grid divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-3">
            <p className="font-semibold text-emerald-700 dark:text-emerald-400">
              TP · Benar ditemukan ({evalMetrics.tp})
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
              {evalMetrics.tpList.join(", ") || "-"}
            </p>
          </div>
          <div className="p-3">
            <p className="font-semibold text-amber-700 dark:text-amber-400">
              FP · Salah masuk ({evalMetrics.fp})
            </p>
            <p className="mt-1 line-clamp-3 font-mono text-[11px] text-[var(--text-muted)]">
              {evalMetrics.fpList.join(", ") || "-"}
            </p>
          </div>
          <div className="p-3">
            <p className="font-semibold text-red-600 dark:text-red-400">
              FN · Terlewat ({evalMetrics.fn})
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
              {evalMetrics.fnList.join(", ") || "-"}
            </p>
          </div>
        </div>

        {dataMode === "real" && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <p>Dihitung dari Top-{totalCandidates} kandidat live.</p>
            <Link
              href="/evaluation"
              className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
            >
              Evaluasi penuh 6.236 ayat
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </SubStepBlock>
    </div>
  );
}
