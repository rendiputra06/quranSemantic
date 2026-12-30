"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { apiFetch } from "@/lib/api";
import type {
  EvaluationMethodResult,
  VerseBatchItem,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

const PER_PAGE = 20;

interface FoundVersesModalProps {
  open: boolean;
  onClose: () => void;
  result: EvaluationMethodResult | null;
}

type TabKey = "tp" | "fp" | "fn";

export function FoundVersesModal({
  open,
  onClose,
  result,
}: FoundVersesModalProps) {
  const [tab, setTab] = useState<TabKey>("tp");
  const [page, setPage] = useState(1);
  const [details, setDetails] = useState<Record<string, VerseBatchItem>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && result) {
      setTab(result.tp_verses.length > 0 ? "tp" : result.fp_verses.length > 0 ? "fp" : "fn");
      setPage(1);
      setDetails({});
    }
  }, [open, result]);

  const activeRefs = useMemo(() => {
    if (!result) return [];
    if (tab === "tp") return result.tp_verses;
    if (tab === "fp") return result.fp_verses;
    return result.fn_verses;
  }, [result, tab]);

  const totalPages = Math.max(1, Math.ceil(activeRefs.length / PER_PAGE));
  const pageRefs = useMemo(() => {
    const start = (page - 1) * PER_PAGE;
    return activeRefs.slice(start, start + PER_PAGE);
  }, [activeRefs, page]);

  useEffect(() => {
    if (!open || pageRefs.length === 0) return;
    const missing = pageRefs.filter((ref) => !details[ref]);
    if (missing.length === 0) return;

    let active = true;
    setLoading(true);
    apiFetch<VerseBatchItem[]>("/evaluation/verses/batch", {
      method: "POST",
      body: JSON.stringify({ refs: missing }),
    })
      .then((res) => {
        if (!active) return;
        setDetails((prev) => {
          const next = { ...prev };
          for (const item of res.data) {
            next[item.verse_ref] = item;
          }
          return next;
        });
      })
      .catch(() => {
        // Leave fallback ref cards visible
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, pageRefs, details]);

  function switchTab(nextTab: TabKey) {
    setTab(nextTab);
    setPage(1);
  }

  if (!result) return null;

  const badgeVariant =
    tab === "tp" ? "emerald" : tab === "fp" ? "slate" : "amber";
  const badgeLabel = tab === "tp" ? "TP" : tab === "fp" ? "FP" : "FN";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Detail Ayat — ${result.label}`}
      description={`TP: ${result.true_positive} · FP: ${result.false_positive} · FN: ${result.false_negative} (Halaman ${page} dari ${totalPages})`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
          {(
            [
              { key: "tp", label: `True Positive (${result.tp_verses.length})` },
              { key: "fp", label: `False Positive (${result.fp_verses.length})` },
              { key: "fn", label: `False Negative (${result.fn_verses.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => switchTab(item.key)}
              className={cn(
                "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                tab === item.key
                  ? "bg-[var(--primary)] text-white"
                  : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="max-h-[52vh] space-y-2.5 overflow-y-auto pr-1">
          {loading && pageRefs.some((r) => !details[r]) ? (
            <div className="flex items-center justify-center py-8 text-sm text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Memuat detail ayat...
            </div>
          ) : pageRefs.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Tidak ada ayat pada kategori ini.
            </p>
          ) : (
            pageRefs.map((ref) => {
              const info = details[ref];
              return (
                <div
                  key={ref}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text)]">
                      {info
                        ? `QS. ${info.surah_name_latin} (${ref})`
                        : `Ayat ${ref}`}
                    </span>
                    <Badge variant={badgeVariant}>{badgeLabel}</Badge>
                  </div>
                  {info && (
                    <>
                      <p
                        dir="rtl"
                        className="font-arabic text-right text-xl leading-loose text-[var(--text)]"
                      >
                        {info.arabic_text}
                      </p>
                      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                        {info.translation_id}
                      </p>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
            <span className="text-xs text-[var(--text-muted)]">
              Halaman {page} dari {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Sebelumnya
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Selanjutnya
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

