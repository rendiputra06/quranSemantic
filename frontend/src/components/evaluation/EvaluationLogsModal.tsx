"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Loader2, Minus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { apiFetch } from "@/lib/api";
import type { EvaluationLogOut } from "@/lib/types/api";
import { formatDateTime } from "@/lib/utils";

interface EvaluationLogsModalProps {
  open: boolean;
  onClose: () => void;
  queryId: number | null;
  queryText: string;
}

export function EvaluationLogsModal({
  open,
  onClose,
  queryId,
  queryText,
}: EvaluationLogsModalProps) {
  const [logs, setLogs] = useState<EvaluationLogOut[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !queryId) return;
    let active = true;
    setLoading(true);
    apiFetch<EvaluationLogOut[]>(`/evaluation/queries/${queryId}/logs`)
      .then((res) => {
        if (active) setLogs(res.data);
      })
      .catch(() => {
        if (active) setLogs([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, queryId]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Log Perubahan F1 — "${queryText}"`}
      description="Catatan perubahan skor F1 setiap kali admin menyimpan hasil evaluasi."
      maxWidthClass="max-w-2xl"
    >
      {loading ? (
        <div className="flex items-center justify-center py-8 text-sm text-[var(--text-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Memuat riwayat...
        </div>
      ) : logs.length === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--text-muted)]">
          Belum ada log perubahan evaluasi untuk query ini.
        </p>
      ) : (
        <div className="max-h-[55vh] overflow-x-auto overflow-y-auto rounded-xl border border-[var(--border)]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Waktu</th>
                <th className="px-3.5 py-2.5 font-semibold">Metode</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">F1 Lama</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">F1 Baru</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {logs.map((log) => {
                const delta =
                  log.old_f1 !== null ? log.new_f1 - log.old_f1 : null;
                return (
                  <tr key={log.id} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-[var(--text-muted)]">
                      {formatDateTime(log.changed_at)}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[var(--text)]">
                      {log.method}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-[var(--text-muted)]">
                      {log.old_f1 !== null ? log.old_f1.toFixed(4) : "-"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-[var(--text)]">
                      {log.new_f1.toFixed(4)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      {delta === null ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--text-muted)]">
                          <Minus className="h-3 w-3" /> baru
                        </span>
                      ) : delta > 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                          <ArrowUpRight className="h-3 w-3" />+
                          {delta.toFixed(4)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-red-600 dark:text-red-400">
                          <ArrowDownRight className="h-3 w-3" />
                          {delta.toFixed(4)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

