"use client";

import { Expand } from "lucide-react";
import { SubStepBlock } from "@/components/playground/learn/SubStepBlock";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DIM_LABELS_5D } from "@/lib/learningExample5D";
import type {
  BaseModelType,
  VectorSummary,
  WorkedExampleResponse,
  WorkedModelTrace,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

export function StageVectorFormation({
  dataMode,
  activeData,
  activeModelTab,
  onSelectModelTab,
  activeModelTrace,
  vecTarget,
  onSelectVecTarget,
  onOpenVectorModal,
}: {
  dataMode: "example" | "real";
  activeData: WorkedExampleResponse;
  activeModelTab: BaseModelType;
  onSelectModelTab: (model: BaseModelType) => void;
  activeModelTrace: WorkedModelTrace | null;
  vecTarget: "verse" | "query";
  onSelectVecTarget: (target: "verse" | "query") => void;
  onOpenVectorModal: (title: string, vector: VectorSummary) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {/* Control toolbar (outside numbered processing steps) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3">
        <div className="flex flex-wrap gap-2">
          {activeData.models.map((m) => (
            <button
              key={m.model_id}
              type="button"
              onClick={() => onSelectModelTab(m.model_id)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                activeModelTab === m.model_id
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              {m.label} ({m.dimension}D)
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => onSelectVecTarget("verse")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium cursor-pointer",
                vecTarget === "verse"
                  ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                  : "text-[var(--text-muted)]"
              )}
            >
              Vektor Ayat
            </button>
            <button
              type="button"
              onClick={() => onSelectVecTarget("query")}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium cursor-pointer",
                vecTarget === "query"
                  ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                  : "text-[var(--text-muted)]"
              )}
            >
              Vektor Kueri
            </button>
          </div>
          {dataMode === "real" && activeModelTrace?.verse_vector && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const vec =
                  vecTarget === "verse"
                    ? activeModelTrace.verse_vector
                    : activeModelTrace.query_vector;
                if (!vec) return;
                onOpenVectorModal(
                  vecTarget === "verse"
                    ? `Vektor Ayat QS. ${activeData.ref} (${activeModelTrace.label})`
                    : `Vektor Kueri "${activeData.query}" (${activeModelTrace.label})`,
                  vec
                );
              }}
            >
              <Expand className="h-3.5 w-3.5" />
              Lihat {activeModelTrace.dimension}D
            </Button>
          )}
        </div>
      </div>

      {activeModelTrace && activeModelTrace.ready ? (
        (() => {
          const tokList =
            vecTarget === "verse"
              ? activeModelTrace.verse_tokens
              : activeModelTrace.query_tokens;
          const validToks = tokList.filter((t) => !t.is_oov);
          const nValid = validToks.length;
          const d1Terms = validToks
            .slice(0, 6)
            .map((t) => (t.values_preview[0] ?? 0).toFixed(4));
          const d1Sum = validToks.reduce(
            (a, t) => a + (t.values_preview[0] ?? 0),
            0
          );
          const d1Mean = nValid > 0 ? d1Sum / nValid : 0;
          const meanVec =
            vecTarget === "verse"
              ? activeModelTrace.verse_mean_preview
              : validToks.length > 0
                ? validToks[0].values_preview.map(
                    (_, i) =>
                      validToks.reduce(
                        (a, t) => a + (t.values_preview[i] ?? 0),
                        0
                      ) / nValid
                  )
                : [];
          const rawMag =
            vecTarget === "verse"
              ? activeModelTrace.verse_raw_magnitude
              : Math.sqrt(meanVec.reduce((a, v) => a + v * v, 0));
          const finalSummary =
            vecTarget === "verse"
              ? activeModelTrace.verse_vector
              : activeModelTrace.query_vector;
          const finalD1 = finalSummary?.values_preview[0] ?? 0;

          return (
            <div className="flex flex-col">
              <SubStepBlock
                code="3.1"
                title="Pemetaan Token ke Vektor Kata dan Deteksi OOV"
                description="Setiap token hasil preprocessing dicari di kamus model untuk mengambil angka vektornya. Kata yang absen ditandai OOV dan tidak ikut dirata-ratakan."
              >
                <div className="max-h-64 overflow-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2">
                          Token {vecTarget === "verse" ? "Ayat" : "Kueri"}
                        </th>
                        <th className="px-2 py-2">Status</th>
                        {dataMode === "example" ? (
                          DIM_LABELS_5D.map((lbl, idx) => (
                            <th key={lbl} className="px-2 py-2 text-right">
                              d{idx + 1} ({lbl})
                            </th>
                          ))
                        ) : (
                          <th className="px-3 py-2">
                            Sampel [d1, d2, d3, d4, d5]
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {tokList.map((tv, idx) => (
                        <tr key={`${tv.token}-${idx}`}>
                          <td className="px-3 py-1.5 font-semibold text-[var(--text)]">
                            {tv.token}
                          </td>
                          <td className="px-2 py-1.5">
                            {tv.is_oov ? (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] text-red-700 dark:bg-red-950/60 dark:text-red-300">
                                OOV
                              </span>
                            ) : (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                Valid
                              </span>
                            )}
                          </td>
                          {dataMode === "example" ? (
                            tv.is_oov ? (
                              <td
                                colSpan={5}
                                className="px-2 py-1.5 text-center text-red-600 dark:text-red-400"
                              >
                                Diabaikan (tidak ikut dirata-ratakan)
                              </td>
                            ) : (
                              tv.values_preview.map((v, i) => (
                                <td key={i} className="px-2 py-1.5 text-right">
                                  {v.toFixed(4)}
                                </td>
                              ))
                            )
                          ) : (
                            <td className="px-3 py-1.5 text-[var(--text-muted)]">
                              {tv.is_oov
                                ? "[ OOV: diabaikan ]"
                                : `[ ${tv.values_preview.map((v) => v.toFixed(4)).join(", ")}, ... ]`}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SubStepBlock>

              <SubStepBlock
                code="3.2"
                title="Mean Pooling, Magnitudo L2, dan Normalisasi"
                description="Vektor token valid dirata-ratakan per dimensi, lalu dibagi panjang L2-nya agar vektor akhir memiliki panjang 1.0000."
                isLast={nValid === 0}
              >
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                    <p className="text-[10px] text-slate-400">
                      1. Mean Pooling (N_valid = {nValid})
                    </p>
                    <p className="mt-1 break-all">
                      [{meanVec.map((v) => v.toFixed(4)).join(", ")}
                      {dataMode === "real" ? ", ..." : ""}]
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-teal-300">
                    <p className="text-[10px] text-slate-400">
                      2. Panjang L2 Mentah (||v_mean||)
                    </p>
                    <p className="mt-1 text-xl font-extrabold sm:text-2xl">
                      {rawMag.toFixed(6)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-400">
                    <p className="text-[10px] text-slate-400">
                      3. Vektor Final (||v|| ={" "}
                      {finalSummary?.magnitude.toFixed(4) ?? "-"})
                    </p>
                    <p className="mt-1 break-all">
                      [
                      {finalSummary?.values_preview
                        .slice(0, 5)
                        .map((v) => v.toFixed(4))
                        .join(", ")}
                      {dataMode === "real" ? ", ..." : ""}]
                    </p>
                  </div>
                </div>
              </SubStepBlock>

              {nValid > 0 && (
                <SubStepBlock
                  code="3.3"
                  title={`Substitusi Hitung (d1${
                    dataMode === "example" ? `: ${DIM_LABELS_5D[0]}` : ""
                  })`}
                  description="Langkah hitung manual pada dimensi pertama (d1) agar proses rata-rata dan normalisasi bisa diverifikasi langsung."
                  isLast
                >
                  <div className="space-y-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                    <p className="break-all">
                      <span className="text-[var(--text)]">Mean d1:</span> (
                      {d1Terms.join(" + ")}
                      {nValid > 6 ? " + ..." : ""}) / {nValid} ={" "}
                      <span className="font-semibold text-[var(--primary)]">
                        {d1Mean.toFixed(4)}
                      </span>
                    </p>
                    <p className="break-all">
                      <span className="text-[var(--text)]">||v_mean||:</span>{" "}
                      √(
                      {meanVec
                        .slice(0, 5)
                        .map((v) => `${v.toFixed(3)}²`)
                        .join(" + ")}
                      {dataMode === "real" ? " + ..." : ""}) ={" "}
                      <span className="font-semibold text-[var(--primary)]">
                        {rawMag.toFixed(6)}
                      </span>
                    </p>
                    <p>
                      <span className="text-[var(--text)]">
                        Normalisasi d1:
                      </span>{" "}
                      {d1Mean.toFixed(4)} / {rawMag.toFixed(4)} ={" "}
                      <span className="font-semibold text-[var(--primary)]">
                        {finalD1.toFixed(4)}
                      </span>
                    </p>
                  </div>
                </SubStepBlock>
              )}
            </div>
          );
        })()
      ) : (
        <Alert variant="info">Model belum tersedia.</Alert>
      )}
    </div>
  );
}
