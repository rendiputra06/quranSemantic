"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import type { AuditLogPage } from "@/lib/types/api";
import { formatDateTime } from "@/lib/utils";

const ACTION_FILTERS = [
  { value: "", label: "Semua Aksi" },
  { value: "auth.login.success", label: "Login Berhasil" },
  { value: "auth.login.failed", label: "Login Gagal" },
  { value: "auth.logout", label: "Logout" },
  { value: "user.created", label: "User Dibuat" },
  { value: "user.updated", label: "User Diperbarui" },
  { value: "user.deleted", label: "User Dihapus" },
  { value: "lexical.rebuild_index", label: "Rebuild Indeks FTS5" },
  { value: "semantic.reload_models", label: "Reload Model .npz" },
  { value: "semantic.rebuild.started", label: "Rebuild Model Dimulai" },
  { value: "semantic.rebuild.completed", label: "Rebuild Model Selesai" },
  { value: "semantic.rebuild.failed", label: "Rebuild Model Gagal" },
  { value: "settings.search.updated", label: "Pengaturan Pencarian Diubah" },
  { value: "settings.search.reset", label: "Pengaturan Pencarian Direset" },
];

function badgeTone(action: string): "emerald" | "red" | "amber" | "slate" {
  if (action.includes("failed")) return "red";
  if (action.includes("deleted")) return "amber";
  if (
    action.includes("success") ||
    action.includes("created") ||
    action.includes("rebuild")
  )
    return "emerald";
  return "slate";
}

export default function AdminAuditPage() {
  const [data, setData] = useState<AuditLogPage | null>(null);
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Log Audit Keamanan
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Jejak aktivitas autentikasi, manajemen pengguna, dan rebuild indeks.
              </p>
            </div>
          </div>

          <div className="w-52">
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
        </CardHeader>

        {loading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Waktu</th>
                    <th className="px-5 py-3 font-medium">Aksi</th>
                    <th className="px-5 py-3 font-medium">Aktor</th>
                    <th className="px-5 py-3 font-medium">Target</th>
                    <th className="px-5 py-3 font-medium">IP</th>
                    <th className="px-5 py-3 font-medium">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {!data || data.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-10 text-center text-xs text-[var(--text-muted)]"
                      >
                        Tidak ada catatan audit untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    data.items.map((log) => (
                      <tr key={log.id} className="hover:bg-[var(--surface-muted)]/30">
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-[var(--text-muted)]">
                          {formatDateTime(log.created_at)}
                        </td>
                        <td className="px-5 py-3">
                          <Badge variant={badgeTone(log.action)}>
                            {log.action}
                          </Badge>
                        </td>
                        <td className="px-5 py-3 text-xs font-medium text-[var(--text)]">
                          {log.actor_username}
                        </td>
                        <td className="px-5 py-3 text-xs text-[var(--text-muted)]">
                          {log.target_type
                            ? `${log.target_type}${log.target_id ? `:${log.target_id}` : ""}`
                            : "-"}
                        </td>
                        <td className="px-5 py-3 text-xs text-[var(--text-muted)]">
                          {log.ip_address || "-"}
                        </td>
                        <td className="max-w-xs truncate px-5 py-3 font-mono text-[11px] text-[var(--text-muted)]">
                          {log.details_json || "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {data && data.total_pages > 1 && (
              <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-3">
                <span className="text-xs text-[var(--text-muted)]">
                  Halaman {data.page} dari {data.total_pages} ({data.total} entri)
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
      </Card>
    </div>
  );
}

