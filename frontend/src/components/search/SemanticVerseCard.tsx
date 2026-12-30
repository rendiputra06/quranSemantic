"use client";

import { useState } from "react";
import { BookOpen, Check, Copy } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { type ArabicSize } from "@/components/search/VerseResultCard";
import type { SemanticSearchHit } from "@/lib/types/api";
import { cn } from "@/lib/utils";

const arabicSizeClasses: Record<ArabicSize, string> = {
  sm: "text-2xl leading-[2.4]",
  md: "text-3xl leading-[2.5]",
  lg: "text-4xl leading-[2.5]",
};

function scoreBadgeVariant(score: number): "emerald" | "teal" | "amber" | "slate" {
  if (score >= 0.7) return "emerald";
  if (score >= 0.5) return "teal";
  if (score >= 0.35) return "amber";
  return "slate";
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-[var(--text-muted)]">{label}</span>
        <span className="font-semibold text-[var(--text)]">
          {pct.toFixed(1)}% ({value.toFixed(3)})
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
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

  const pct = (hit.similarity * 100).toFixed(1);
  const ind = hit.individual_scores;

  async function handleCopy() {
    const text = [
      `QS. ${hit.surah_name_latin} (${hit.surah_number}): ${hit.verse_number} [Skor: ${pct}%]`,
      hit.arabic_text,
      `"${hit.translation_id}"`,
    ].join("\n\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast("Ayat berhasil disalin ke clipboard.", "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Gagal menyalin ayat.", "error");
    }
  }

  return (
    <article className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs transition-all duration-150 hover:border-emerald-300 hover:shadow-md dark:hover:border-emerald-700/70 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex h-8 items-center rounded-lg bg-[var(--primary-soft)] px-2.5 text-xs font-bold text-[var(--primary)]">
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

        <div className="flex items-center gap-2">
          {hit.model_count > 1 && (
            <Badge variant="slate">{hit.model_count} model</Badge>
          )}
          <Badge variant={scoreBadgeVariant(hit.similarity)}>
            {pct}% cocok
          </Badge>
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
        <div className="mt-4 grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 p-3.5 sm:grid-cols-3">
          {ind.word2vec !== null && (
            <ScoreBar label="Word2Vec" value={ind.word2vec} />
          )}
          {ind.fasttext !== null && (
            <ScoreBar label="FastText" value={ind.fasttext} />
          )}
          {ind.glove !== null && <ScoreBar label="GloVe" value={ind.glove} />}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-3.5">
        <Button type="button" variant="ghost" size="sm" onClick={handleCopy}>
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Disalin
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Salin Ayat
            </>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenDetail(hit.surah_number, hit.verse_number)}
        >
          <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
          Tafsir &amp; Konteks
        </Button>
      </div>
    </article>
  );
}

