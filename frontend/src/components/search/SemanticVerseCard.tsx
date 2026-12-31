"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { SemanticSearchHit } from "@/lib/types/api";
import { cn } from "@/lib/utils";

export type ArabicSize = "sm" | "md" | "lg";

const arabicSizeClasses: Record<ArabicSize, string> = {
  sm: "text-2xl leading-[2.4]",
  md: "text-3xl leading-[2.5]",
  lg: "text-4xl leading-[2.5]",
};

function scoreTextClass(score: number): string {
  if (score >= 0.7) return "text-emerald-700 dark:text-emerald-400";
  if (score >= 0.5) return "text-teal-700 dark:text-teal-400";
  if (score >= 0.35) return "text-amber-700 dark:text-amber-400";
  return "text-[var(--text-muted)]";
}

function ScoreBar({
  label,
  value,
  barClass,
}: {
  label: string;
  value: number;
  barClass: string;
}) {
  const widthPct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[var(--text-muted)]">{label}</span>
        <span className="font-mono font-semibold text-[var(--text)]">
          {value.toFixed(4)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div
          className={cn("h-full rounded-full transition-all duration-200", barClass)}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  );
}

interface SemanticVerseCardProps {
  hit: SemanticSearchHit;
  arabicSize: ArabicSize;
  showDetails?: boolean;
  onOpenDetail: (surahNumber: number, verseNumber: number) => void;
}

export function SemanticVerseCard({
  hit,
  arabicSize,
  showDetails = false,
  onOpenDetail,
}: SemanticVerseCardProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const ind = hit.individual_scores;

  async function handleCopy() {
    const text = [
      `QS. ${hit.surah_name_latin} (${hit.surah_number}): ${hit.verse_number} [Cosine: ${hit.similarity.toFixed(4)}]`,
      hit.arabic_text,
      `"${hit.translation_id}"`,
    ].join("\n\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast("Ayat disalin.", "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Gagal menyalin ayat.", "error");
    }
  }

  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--primary)]/50">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="font-mono text-xs font-semibold text-[var(--primary)]">
            {hit.surah_number}:{hit.verse_number}
          </span>
          <h3 className="text-sm font-semibold text-[var(--text)]">
            QS. {hit.surah_name_latin}
            <span className="ml-1.5 font-normal text-[var(--text-muted)]">
              ({hit.surah_meaning_id})
            </span>
          </h3>
          <span className="font-arabic text-lg text-[var(--text-muted)]">
            {hit.surah_name_arabic}
          </span>
        </div>

        <div className="flex items-baseline gap-3 text-xs">
          {hit.model_count > 1 && (
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {hit.model_count} view
            </span>
          )}
          <span
            className={cn(
              "font-mono font-semibold",
              scoreTextClass(hit.similarity)
            )}
          >
            cosine {hit.similarity.toFixed(4)}
          </span>
        </div>
      </div>

      <p
        className={cn(
          "font-arabic mt-5 text-right text-[var(--text)]",
          arabicSizeClasses[arabicSize]
        )}
      >
        {hit.arabic_text}
      </p>

      <p className="mt-4 text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
        {hit.translation_id}
      </p>

      {showDetails && ind && (
        <div className="mt-4 grid gap-4 border-t border-[var(--border)] pt-3.5 sm:grid-cols-3">
          {ind.word2vec !== null && (
            <ScoreBar
              label="Word2Vec"
              value={ind.word2vec}
              barClass="bg-emerald-600"
            />
          )}
          {ind.fasttext !== null && (
            <ScoreBar
              label="FastText"
              value={ind.fasttext}
              barClass="bg-teal-600"
            />
          )}
          {ind.glove !== null && (
            <ScoreBar label="GloVe" value={ind.glove} barClass="bg-amber-600" />
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
        <Button type="button" variant="ghost" size="sm" onClick={handleCopy}>
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Disalin
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Salin
            </>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenDetail(hit.surah_number, hit.verse_number)}
        >
          Tafsir &amp; konteks
        </Button>
      </div>
    </article>
  );
}
