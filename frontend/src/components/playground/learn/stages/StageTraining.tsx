"use client";

import { SubStepBlock } from "@/components/playground/learn/SubStepBlock";
import {
  formatSourceLabel,
  TRAINING_BRIDGE,
} from "@/components/playground/learn/learnContent";
import { DIM_LABELS_5D } from "@/lib/learningExample5D";
import type { BaseModelType, SemanticModelInfo } from "@/lib/types/api";
import { cn } from "@/lib/utils";

export function StageTraining({
  dataMode,
  activeModelTab,
  onSelectModelTab,
  exampleRef,
  trainingContextPairs,
  ngramWord,
  onSelectNgramWord,
  ngramList,
  coocData,
  vocab5D,
  realModelsInfo,
}: {
  dataMode: "example" | "real";
  activeModelTab: BaseModelType;
  onSelectModelTab: (model: BaseModelType) => void;
  exampleRef: string;
  trainingContextPairs: Array<{ target: string; context: string }>;
  ngramWord: string;
  onSelectNgramWord: (word: string) => void;
  ngramList: string[];
  coocData: { words: string[]; matrix: number[][] };
  vocab5D: Array<{ word: string; vector: number[] | null }>;
  realModelsInfo: SemanticModelInfo[];
}) {
  return (
    <div className="flex flex-col">
      <SubStepBlock
        code="1.1"
        title="Pilih Model dan Alur Data Latih ke Vektor"
        description="Pilih salah satu model untuk melihat tiga langkah konversi dari teks korpus menjadi koordinat vektor."
      >
        <div className="flex flex-wrap gap-2">
          {(["word2vec", "fasttext", "glove"] as const).map((mid) => (
            <button
              key={mid}
              type="button"
              onClick={() => onSelectModelTab(mid)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer",
                activeModelTab === mid
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                  : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              {mid === "word2vec"
                ? "Word2Vec"
                : mid === "fasttext"
                  ? "FastText"
                  : "GloVe"}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3.5">
          <p className="mb-2 text-xs font-semibold text-[var(--text)]">
            Alur pembentukan vektor (
            <span className="capitalize">{activeModelTab}</span>):
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {TRAINING_BRIDGE[activeModelTab].map((b) => (
              <div
                key={b.step}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-[11px]"
              >
                <p className="font-semibold text-[var(--primary)]">{b.step}</p>
                <p className="mt-1 leading-relaxed text-[var(--text-muted)]">
                  {b.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </SubStepBlock>

      {dataMode === "example" ? (
        <>
          <SubStepBlock
            code="1.2"
            title="Simulasi Mekanisme Pelatihan"
            description="Contoh pola yang dipelajari model aktif dari korpus mini sebelum nilai vektor dibentuk."
          >
            {activeModelTab === "word2vec" && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--text)]">
                  Pasangan konteks (window = 2) dari QS. {exampleRef}:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {trainingContextPairs.map((pair, idx) => (
                    <span
                      key={`${pair.target}-${pair.context}-${idx}`}
                      className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]"
                    >
                      ({pair.target} → {pair.context})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeModelTab === "fasttext" && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--text)]">
                  Pemecahan sub-kata (3 sampai 4 huruf). Pilih kata:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {["salat", "zakat", "sabar", "khusyuk", "wustha"].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onSelectNgramWord(w)}
                      className={cn(
                        "rounded border px-2 py-0.5 font-mono text-xs cursor-pointer",
                        ngramWord === w
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-[var(--border)] text-[var(--text-muted)]"
                      )}
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {ngramList.map((g) => (
                    <span
                      key={g}
                      className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeModelTab === "glove" && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--text)]">
                  Matriks ko-okurensi kata (jumlah kemunculan bersama di 5 ayat
                  contoh):
                </p>
                <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full text-center font-mono text-[11px]">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-2 py-1.5 text-left">Kata</th>
                        {coocData.words.map((w) => (
                          <th key={w} className="px-2 py-1.5">
                            {w}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {coocData.words.map((rowWord, rIdx) => (
                        <tr key={rowWord}>
                          <td className="px-2 py-1.5 text-left font-semibold text-[var(--text)]">
                            {rowWord}
                          </td>
                          {coocData.matrix[rIdx].map((cnt, cIdx) => (
                            <td
                              key={cIdx}
                              className={cn(
                                "px-2 py-1.5",
                                cnt > 0
                                  ? "bg-emerald-500/15 font-semibold text-[var(--primary)]"
                                  : "text-[var(--text-muted)]"
                              )}
                            >
                              {cnt}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </SubStepBlock>

          <SubStepBlock
            code="1.3"
            title="Hasil Akhir Matriks Kosakata 5 Dimensi"
            description="Kumpulan vektor 5 dimensi hasil pelatihan yang menjadi kamus rujukan untuk Tahap 3."
            isLast
          >
            <p className="text-xs font-medium text-[var(--text)]">
              Vektor 5 dimensi untuk kamus contoh (
              <span className="capitalize">{activeModelTab}</span>):
            </p>
            <div className="max-h-60 overflow-auto rounded-xl border border-[var(--border)]">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-2.5 py-2">Kata</th>
                    {DIM_LABELS_5D.map((lbl, idx) => (
                      <th key={lbl} className="px-2 py-2 text-right">
                        d{idx + 1} ({lbl})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {vocab5D.map((row) => (
                    <tr key={row.word}>
                      <td className="px-2.5 py-1.5 font-semibold text-[var(--text)]">
                        {row.word}
                      </td>
                      {row.vector ? (
                        row.vector.map((val, i) => (
                          <td key={i} className="px-2 py-1.5 text-right">
                            {val.toFixed(2)}
                          </td>
                        ))
                      ) : (
                        <td
                          colSpan={5}
                          className="px-2 py-1.5 text-center text-red-600 dark:text-red-400"
                        >
                          Tidak terdaftar (OOV untuk demo)
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SubStepBlock>
        </>
      ) : (
        <SubStepBlock
          code="1.2"
          title="Status Artefak Model di Server"
          description="Ringkasan dimensi, ukuran kosakata, dan jumlah ayat pada artefak model aktif di backend."
          isLast
        >
          <p className="text-xs text-[var(--text-muted)]">
            Pelatihan ulang penuh dijalankan lewat script backend atau panel
            Admin. Berikut spesifikasi artefak yang aktif saat ini:
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {realModelsInfo
              .filter((m) => m.id !== "multiview")
              .map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text)]">
                      {m.name}
                    </span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {m.ready ? "Siap" : "Belum"}
                    </span>
                  </div>
                  <dl className="mt-2 space-y-1 font-mono text-[11px] text-[var(--text-muted)]">
                    <div className="flex justify-between">
                      <dt>Sumber</dt>
                      <dd className="text-[var(--text)]">
                        {formatSourceLabel(m.source ?? "-")}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Dimensi</dt>
                      <dd className="text-[var(--text)]">{m.dimension}D</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Kosakata</dt>
                      <dd className="text-[var(--text)]">
                        {m.vocab_size.toLocaleString("id-ID")}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Ayat</dt>
                      <dd className="text-[var(--text)]">
                        {m.verse_count.toLocaleString("id-ID")}
                      </dd>
                    </div>
                  </dl>
                  {m.description && (
                    <p className="mt-2 border-t border-[var(--border)] pt-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                      {m.description}
                    </p>
                  )}
                </div>
              ))}
          </div>
        </SubStepBlock>
      )}
    </div>
  );
}
