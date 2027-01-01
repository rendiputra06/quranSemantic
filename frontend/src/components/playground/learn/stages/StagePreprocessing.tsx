"use client";

import { SubStepBlock } from "@/components/playground/learn/SubStepBlock";
import type { WorkedExampleResponse } from "@/lib/types/api";
import { cn } from "@/lib/utils";

function calcNoiseReduction(total: number, removed: number): number {
  return total > 0 ? Math.round((removed / total) * 100) : 0;
}

export function StagePreprocessing({
  activeData,
  onOpenTafsir,
}: {
  activeData: WorkedExampleResponse;
  onOpenTafsir: (surah: number, verse: number) => void;
}) {
  const qPrep = activeData.query_preprocessing;
  const vPrep = activeData.verse_preprocessing;

  return (
    <div className="flex flex-col">
      <SubStepBlock
        code="2.1"
        title="Teks Mentah dan Lowercase (Kueri dan Ayat)"
        description="Huruf besar diseragamkan ke huruf kecil agar perbedaan kapitalisasi tidak memisahkan kata yang sama."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-4 text-xs">
            <p className="font-semibold text-[var(--text)]">
              Kueri: &ldquo;{activeData.query}&rdquo;
            </p>
            <p className="text-[var(--text-muted)]">
              1. Lowercase:{" "}
              <span className="font-mono text-[var(--text)]">
                {qPrep.lowercased}
              </span>
            </p>
            <p className="text-[var(--text-muted)]">
              2. Tokenisasi ({qPrep.tokens_all.length}):{" "}
              <span className="font-mono text-[var(--text)]">
                [{qPrep.tokens_all.join(", ")}]
              </span>
            </p>
            <p className="text-[var(--text-muted)]">
              3. Stopword dibuang:{" "}
              <span className="font-mono text-amber-700 dark:text-amber-400">
                {qPrep.stopwords_removed.join(", ") || "-"}
              </span>
            </p>
            <p className="text-[var(--text-muted)]">
              4. Token bermakna:{" "}
              <span className="font-mono font-semibold text-[var(--primary)]">
                [{qPrep.filtered_tokens.join(", ")}]
              </span>
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-[var(--text)]">
                QS. {activeData.surah_name_latin} ({activeData.ref})
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenTafsir(activeData.surah_number, activeData.verse_number)
                }
                className="text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
              >
                Lihat Tafsir →
              </button>
            </div>
            <p
              className="font-arabic text-right text-base leading-loose text-[var(--text)]"
              dir="rtl"
            >
              {activeData.arabic_text}
            </p>
            <p className="text-[var(--text-muted)]">
              {activeData.translation_id}
            </p>
          </div>
        </div>
      </SubStepBlock>

      <SubStepBlock
        code="2.2"
        title="Tokenisasi dan Saringan Stopword per Kata"
        description="Kalimat dipecah menjadi token, lalu kata sambung umum dicoret agar vektor hanya dibentuk dari kata inti."
        isLast
      >
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[var(--text)]">Kueri</p>
            <span className="rounded bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
              {qPrep.tokens_all.length} token → {qPrep.filtered_tokens.length}{" "}
              bermakna (-
              {calcNoiseReduction(
                qPrep.tokens_all.length,
                qPrep.stopwords_removed.length
              )}
              % noise)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {qPrep.tokens_all.map((tok, i) => {
              const isStop = qPrep.stopwords_removed.includes(tok);
              return (
                <span
                  key={`q-${tok}-${i}`}
                  className={cn(
                    "rounded border px-2 py-0.5 font-mono text-[11px]",
                    isStop
                      ? "border-amber-400/40 bg-amber-500/10 text-amber-700 line-through opacity-75 dark:text-amber-400"
                      : "border-emerald-500/40 bg-[var(--primary-soft)]/50 font-semibold text-[var(--primary)]"
                  )}
                >
                  {tok}
                </span>
              );
            })}
          </div>

          <div className="border-t border-[var(--border)] pt-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[var(--text)]">
                Ayat QS. {activeData.ref}
              </p>
              <span className="rounded bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                {vPrep.tokens_all.length} token → {vPrep.filtered_tokens.length}{" "}
                bermakna (-
                {calcNoiseReduction(
                  vPrep.tokens_all.length,
                  vPrep.stopwords_removed.length
                )}
                % noise)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {vPrep.tokens_all.map((tok, i) => {
                const isStop = vPrep.stopwords_removed.includes(tok);
                return (
                  <span
                    key={`v-${tok}-${i}`}
                    className={cn(
                      "rounded border px-2 py-0.5 font-mono text-[11px]",
                      isStop
                        ? "border-amber-400/40 bg-amber-500/10 text-amber-700 line-through opacity-75 dark:text-amber-400"
                        : "border-emerald-500/40 bg-[var(--primary-soft)]/50 font-semibold text-[var(--primary)]"
                    )}
                  >
                    {tok}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </SubStepBlock>
    </div>
  );
}
