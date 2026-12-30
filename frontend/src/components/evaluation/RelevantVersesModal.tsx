"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  RelevantVerseItem,
  RelevantVersesPageOut,
} from "@/lib/types/api";

const PAGE_LIMIT = 10;

interface RelevantVersesModalProps {
  open: boolean;
  onClose: () => void;
  queryId: number | null;
  queryText: string;
  isAdmin: boolean;
  onMutated: () => void;
}

export function RelevantVersesModal({
  open,
  onClose,
  queryId,
  queryText,
  isAdmin,
  onMutated,
}: RelevantVersesModalProps) {
  const { toast } = useToast();
  const [items, setItems] = useState<RelevantVerseItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [newRef, setNewRef] = useState("");
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadBatch = useCallback(
    async (offset: number, append: boolean) => {
      if (!queryId) return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await apiFetch<RelevantVersesPageOut>(
          `/evaluation/queries/${queryId}/relevant-verses?offset=${offset}&limit=${PAGE_LIMIT}`
        );
        setTotal(res.data.total);
        setItems((prev) =>
          append ? [...prev, ...res.data.items] : res.data.items
        );
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : "Gagal memuat ayat relevan.";
        toast(msg, "error");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [queryId, toast]
  );

  useEffect(() => {
    if (open && queryId) {
      setItems([]);
      setTotal(0);
      loadBatch(0, false);
    }
  }, [open, queryId, loadBatch]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!queryId || !newRef.trim()) return;
    setAdding(true);
    try {
      await apiFetch<RelevantVerseItem>(
        `/evaluation/queries/${queryId}/relevant-verses`,
        {
          method: "POST",
          body: JSON.stringify({ verse_ref: newRef.trim() }),
        }
      );
      setNewRef("");
      toast("Ayat relevan berhasil ditambahkan.", "success");
      await loadBatch(0, false);
      onMutated();
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "Gagal menambahkan ayat.";
      toast(msg, "error");
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete(verseId: number) {
    setDeletingId(verseId);
    try {
      await apiFetch(`/evaluation/relevant-verses/${verseId}`, {
        method: "DELETE",
      });
      toast("Ayat relevan berhasil dihapus.", "success");
      await loadBatch(0, false);
      onMutated();
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "Gagal menghapus ayat.";
      toast(msg, "error");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Detail Ayat Relevan — "${queryText}"`}
      description={`Menampilkan ${items.length} dari ${total} ayat ground truth (muat bertahap 10 ayat).`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {isAdmin && (
          <form onSubmit={handleAdd} className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={newRef}
              onChange={(e) => setNewRef(e.target.value)}
              placeholder="Tambah ayat (contoh: 2:255 atau Qs.2:255)"
              aria-label="Referensi ayat baru"
              className="flex-1"
            />
            <Button type="submit" disabled={adding || !newRef.trim()}>
              {adding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Tambah Ayat
            </Button>
          </form>
        )}

        <div className="max-h-[55vh] space-y-2.5 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-sm text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Memuat detail ayat...
            </div>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Belum ada ayat relevan untuk query ini.
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 p-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--primary)]">
                    <span>
                      QS. {item.surah_name_latin || item.surah_number} (
                      {item.verse_ref})
                    </span>
                  </div>
                  {item.arabic_text && (
                    <p
                      dir="rtl"
                      className="font-arabic text-right text-xl leading-loose text-[var(--text)]"
                    >
                      {item.arabic_text}
                    </p>
                  )}
                  {item.translation_id && (
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      {item.translation_id}
                    </p>
                  )}
                </div>
                {isAdmin && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Hapus ayat ${item.verse_ref}`}
                    className="shrink-0 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    {deletingId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>

        {!loading && items.length < total && (
          <div className="flex flex-col items-center gap-1.5 border-t border-[var(--border)] pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingMore}
              onClick={() => loadBatch(items.length, true)}
            >
              {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Muat Lebih Banyak ({total - items.length} tersisa)
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

