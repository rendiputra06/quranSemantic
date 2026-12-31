"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import type { AuditLogItem, AuditLogPage } from "@/lib/types/api";
import { cn, formatDateTime } from "@/lib/utils";

const ACTION_FILTERS = [
  { value: "", label: "Semua aksi" },
  { value: "auth.login.success", label: "Login berhasil" },
  { value: "auth.login.failed", label: "Login gagal" },
  { value: "auth.logout", label: "Logout" },
  { value: "auth.profile.updated", label: "Profil diperbarui" },
  { value: "auth.password.changed", label: "Password diubah" },
  { value: "auth.password.change_failed", label: "Gagal ubah password" },
  { value: "user.created", label: "User dibuat" },
  { value: "user.updated", label: "User diperbarui" },
  { value: "user.deleted", label: "User dihapus" },
  { value: "semantic.reload_models", label: "Reload model .npz" },
  { value: "semantic.rebuild.started", label: "Rebuild dimulai" },
  { value: "semantic.rebuild.completed", label: "Rebuild selesai" },
  { value: "semantic.rebuild.failed", label: "Rebuild gagal" },
  { value: "settings.search.updated", label: "Pengaturan diubah" },
  { value: "settings.search.reset", label: "Pengaturan direset" },
  { value: "preprocessing.stopwords.updated", label: "Stopwords diperbarui" },
  { value: "preprocessing.stopwords.reset", label: "Stopwords direset" },
  { value: "evaluation.run", label: "Evaluasi V1 dijalankan" },
  { value: "evaluation.run_advanced", label: "Evaluasi V2/V3/V4 dijalankan" },
  { value: "evaluation.benchmark_all", label: "Benchmark semua query" },
  { value: "evaluation.query_create", label: "Query evaluasi dibuat" },
  { value: "evaluation.query_update", label: "Query evaluasi diubah" },
  { value: "evaluation.query_delete", label: "Query evaluasi dihapus" },
  { value: "evaluation.verses_import", label: "Ayat relevan diimpor" },
  { value: "evaluation.verses_reset", label: "Ayat relevan direset" },
  { value: "evaluation.custom_rule_create", label: "Aturan baseline dibuat" },
  { value: "evaluation.custom_rule_update", label: "Aturan baseline diubah" },
  { value: "evaluation.custom_rule_delete", label: "Aturan baseline dihapus" },
  { value: "evaluation.custom_rule_bulk_import", label: "Impor aturan baseline" },
];

function actionColorClass(action: string): string {
  if (action.includes("failed")) return "text-red-600 dark:text-red-400";
  if (action.includes("deleted") || action.includes("reset"))
    return "text-amber-700 dark:text-amber-400";
  if (
    action.includes("success") ||
    action.includes("created") ||
    action.includes("completed")
  )
    return "text-emerald-700 dark:text-emerald-400";
  return "text-[var(--text-muted)]";
}

function prettyJson(raw: string | null): string {
  if (!raw) return "-";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export default function AdminAuditPage() {
  const [data, setData] = useState<AuditLogPage | null>(null);
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailLog, setDetailLog] = useState<AuditLogItem | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "20",
      });
      if (actionFilter) params.set("action", actionFilter);
      const res = await apiFetch<AuditLogPage>(
        `/admin/audit-logs?${params.toString()}`
      );
      setData(res.data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memuat log audit."
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}

      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Log audit
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Catatan autentikasi, perubahan pengguna, pengaturan, evaluasi, dan
              rebuild model.
            </p>
          </div>

          <div className="w-60">
            <Select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter aksi audit"
            >
              {ACTION_FILTERS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-5 py-2.5 font-semibold">Waktu</th>
                    <th className="px-4 py-2.5 font-semibold">Aksi</th>
                    <th className="px-4 py-2.5 font-semibold">Aktor</th>
                    <th className="px-4 py-2.5 font-semibold">Target</th>
                    <th className="px-4 py-2.5 font-semibold">IP</th>
                    <th className="px-5 py-2.5 text-right font-semibold">
                      Detail
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {!data || data.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-10 text-center text-[var(--text-muted)]"
                      >
                        Tidak ada catatan audit untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    data.items.map((log) => (
                      <tr
                        key={log.id}
                        className="hover:bg-[var(--surface-muted)]/40"
                      >
                        <td className="whitespace-nowrap px-5 py-3 text-[var(--text-muted)]">
                          {formatDateTime(log.created_at)}
                        </td>
                        <td
                          className={cn(
                            "px-4 py-3 font-mono text-[11px] font-semibold",
                            actionColorClass(log.action)
                          )}
                        >
                          {log.action}
                        </td>
                        <td className="px-4 py-3 font-medium text-[var(--text)]">
                          {log.actor_username}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-muted)]">
                          {log.target_type
                            ? `${log.target_type}${log.target_id ? `:${log.target_id}` : ""}`
                            : "-"}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-muted)]">
                          {log.ip_address || "-"}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          {log.details_json ? (
                            <button
                              type="button"
                              onClick={() => setDetailLog(log)}
                              className="font-medium text-[var(--primary)] hover:underline cursor-pointer"
                            >
                              Lihat
                            </button>
                          ) : (
                            <span className="text-[var(--text-muted)]">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {data && data.total_pages > 1 && (
              <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-3 text-xs text-[var(--text-muted)]">
                <span className="font-mono">
                  Halaman {data.page} / {data.total_pages} ({data.total} entri)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= data.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <Modal
        open={Boolean(detailLog)}
        onClose={() => setDetailLog(null)}
        title={`Detail log #${detailLog?.id ?? ""}`}
        description={
          detailLog
            ? `${detailLog.action} · ${detailLog.actor_username} · ${formatDateTime(detailLog.created_at)}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {detailLog && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[var(--text-muted)]">Target</dt>
                <dd className="mt-0.5 font-mono text-[var(--text)]">
                  {detailLog.target_type
                    ? `${detailLog.target_type}${detailLog.target_id ? `:${detailLog.target_id}` : ""}`
                    : "-"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">IP</dt>
                <dd className="mt-0.5 font-mono text-[var(--text)]">
                  {detailLog.ip_address || "-"}
                </dd>
              </div>
            </dl>
            <pre className="max-h-80 overflow-auto rounded-lg bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-400">
              {prettyJson(detailLog.details_json)}
            </pre>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setDetailLog(null)}
              >
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
