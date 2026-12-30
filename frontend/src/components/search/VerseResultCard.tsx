"use client";

import { useState } from "react";
import { BookOpen, Check, Copy } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { highlightText } from "@/lib/highlight";
import type { LexicalSearchHit, SearchMode } from "@/lib/types/api";
import { cn } from "@/lib/utils";

export type ArabicSize = "sm" | "md" | "lg";

const arabicSizeClasses: Record<ArabicSize, string> = {
  sm: "text-2xl leading-[2.4]",
  md: "text-3xl leading-[2.5]",
  lg: "text-4xl leading-[2.5]",
};

const modeMeta: Record<SearchMode, { label: string; variant: "emerald" | "teal" | "amber" | "slate" }> = {
  all_words: { label: "Semua Kata", variant: "emerald" },
  any_word: { label: "Salah Satu", variant: "teal" },
  exact_phrase: { label: "Frasa Persis", variant: "amber" },
  regex: { label: "Regex", variant: "slate" },
};

interface VerseResultCardProps {
  hit: LexicalSearchHit;
  matchedTerms: string[];
  regexPattern?: string | null;
  arabicSize: ArabicSize;
  onOpenDetail: (surahNumber: number, verseNumber: number) => void;
}

export function VerseResultCard({
  hit,
  matchedTerms,
  regexPattern,
  arabicSize,
  onOpenDetail,
}: VerseResultCardProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const meta = modeMeta[hit.match_mode];

  async function handleCopy() {
    const text = [
      `QS. ${hit.surah_name_latin} (${hit.surah_number}): ${hit.verse_number}`,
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
    <article className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs transition-all duration-150 hover:border-emerald-300 hover:shadow-md dark:hover:border-emerald-700/70 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex h-8 items-center rounded-lg bg-[var(--primary-soft)] px-2.5 text-xs font-bold text-[var(--primary)]">
            {hit.surah_number}:{hit.verse_number}
          </span>
          <div>
            <h3 className="text-sm font-semibold text-[var(--text)]">
              QS. {hit.surah_name_latin}
              <span className="ml-1.5 font-normal text-[var(--text-muted)]">
                ({hit.surah_meaning_id})
              </span>
            </h3>
          </div>
          <span className="font-arabic text-lg text-[var(--text-muted)]">
            {hit.surah_name_arabic}
          </span>
        </div>

        <Badge variant={meta.variant}>{meta.label}</Badge>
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
        {highlightText(hit.translation_id, matchedTerms, regexPattern)}
      </p>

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

