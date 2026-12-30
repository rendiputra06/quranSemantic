"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpenText } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import type { VerseDetail } from "@/lib/types/api";

interface VerseDetailDrawerProps {
  target: { surah: number; verse: number } | null;
  onClose: () => void;
  onNavigate: (surah: number, verse: number) => void;
}

export function VerseDetailDrawer({
  target,
  onClose,
  onNavigate,
}: VerseDetailDrawerProps) {
  const [detail, setDetail] = useState<VerseDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setDetail(null);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    apiFetch<VerseDetail>(`/quran/verses/${target.surah}/${target.verse}`)
      .then((res) => {
        if (active) setDetail(res.data);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Gagal memuat detail ayat dan tafsir."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [target]);

  return (
    <Drawer
      open={Boolean(target)}
      onClose={onClose}
      title={
        detail
          ? `QS. ${detail.surah_name_latin} (${detail.surah_number}): ${detail.verse_number}`
          : target
            ? `Memuat Surah ${target.surah}:${target.verse}...`
            : ""
      }
      subtitle={
        detail
          ? `${detail.surah_meaning_id} · ${detail.total_ayah} ayat`
          : undefined
      }
    >
      {loading && (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      )}

      {error && <Alert variant="error">{error}</Alert>}

      {!loading && !error && detail && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-5">
            <div className="mb-3 flex items-center justify-between">
              <Badge variant="emerald">Teks Ayat</Badge>
              <span className="font-arabic text-xl text-[var(--text-muted)]">
                {detail.surah_name_arabic}
              </span>
            </div>
            <p className="font-arabic text-right text-3xl leading-[2.5] text-[var(--text)]">
              {detail.arabic_text}
            </p>
            <p className="mt-4 text-sm leading-relaxed text-[var(--text)]">
              {detail.translation_id}
            </p>
          </section>

          <section>
            <div className="mb-3 flex items-center gap-2">
              <BookOpenText className="h-4 w-4 text-[var(--primary)]" />
              <h3 className="text-sm font-semibold text-[var(--text)]">
                Tafsir Kementerian Agama RI
              </h3>
            </div>
            {detail.tafsir_kemenag ? (
              <div className="whitespace-pre-line rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm leading-7 text-[var(--text-muted)]">
                {detail.tafsir_kemenag}
              </div>
            ) : (
              <Alert variant="info">
                Tafsir belum tersedia untuk ayat ini.
              </Alert>
            )}
          </section>

          <section className="space-y-3 border-t border-[var(--border)] pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Konteks Ayat di Surah {detail.surah_name_latin}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {detail.previous_verse ? (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      detail.previous_verse!.surah_number,
                      detail.previous_verse!.verse_number
                    )
                  }
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:border-[var(--primary)] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                    <ArrowLeft className="h-3 w-3" />
                    Ayat {detail.previous_verse.verse_number}
                  </span>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                    {detail.previous_verse.translation_id}
                  </p>
                </button>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border)] p-3.5 text-xs text-[var(--text-muted)]">
                  Awal surah
                </div>
              )}

              {detail.next_verse ? (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      detail.next_verse!.surah_number,
                      detail.next_verse!.verse_number
                    )
                  }
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-right transition-colors hover:border-[var(--primary)] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
                    Ayat {detail.next_verse.verse_number}
                    <ArrowRight className="h-3 w-3" />
                  </span>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                    {detail.next_verse.translation_id}
                  </p>
                </button>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border)] p-3.5 text-right text-xs text-[var(--text-muted)]">
                  Akhir surah
                </div>
              )}
            </div>
          </section>

          <div className="flex justify-end pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Tutup
            </Button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

