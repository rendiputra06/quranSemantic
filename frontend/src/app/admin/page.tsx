"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import type { DashboardStats, SemanticModelInfo } from "@/lib/types/api";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";

function actionColorClass(action: string): string {
  if (action.includes("failed")) return "text-red-600 dark:text-red-400";
  if (action.includes("deleted")) return "text-amber-700 dark:text-amber-400";
  if (
    action.includes("success") ||
    action.includes("rebuild") ||
    action.includes("created")
  )
    return "text-emerald-700 dark:text-emerald-400";
  return "text-[var(--text-muted)]";
}

export default function AdminDashboardPage() {
  const { toast } = useToast();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadingModels, setReloadingModels] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardStats>("/admin/dashboard");
      setStats(res.data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat statistik ringkasan."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleReloadSemanticModels() {
    setReloadingModels(true);
    try {
      await apiFetch<SemanticModelInfo[]>("/admin/semantic/reload", {
        method: "POST",
      });
      toast("Model semantik dimuat ulang dari disk.", "success");
      await loadDashboard();
    } catch (err) {
      toast(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat ulang model semantik.",
        "error"
      );
    } finally {
      setReloadingModels(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <Alert variant="error" title="Gagal memuat ringkasan">
        {error || "Data tidak tersedia."}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Divided KPI strip */}
      <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Surah</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(stats.surah_count)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Ayat</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(stats.verse_count)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            Terjemahan &amp; tafsir
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Pengguna</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(stats.user_count)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {formatNumber(stats.active_user_count)} aktif
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Total pencarian</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--primary)]">
            {formatNumber(stats.total_searches)}
          </p>
        </div>
      </div>

      {/* Semantic models strip */}
      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Model semantik
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Status indeks vektor .npz aktif di memori server.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={reloadingModels}
            onClick={handleReloadSemanticModels}
          >
            <RefreshCw
              className={reloadingModels ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
            />
            {reloadingModels ? "Memuat ulang..." : "Muat ulang"}
          </Button>
        </div>
        <div className="grid divide-y divide-[var(--border)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          {(stats.semantic_models || []).map((m) => (
            <div key={m.id} className="space-y-1 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                  <span
                    className={
                      m.ready
                        ? "h-2 w-2 rounded-full bg-emerald-500"
                        : "h-2 w-2 rounded-full bg-red-500"
                    }
                  />
                  {m.name}
                </span>
                <span className="font-mono text-[11px] font-semibold text-[var(--primary)]">
                  {m.ready ? `${m.dimension}D` : "offline"}
                </span>
              </div>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">
                {m.ready
                  ? `${formatNumber(m.vocab_size)} token · ${formatNumber(m.verse_count)} ayat`
                  : "Jalankan build_semantic_vectors.py"}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Two Column Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Pencarian terbaru
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Kata kunci</th>
                  <th className="px-4 py-2.5 font-semibold">Mode</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Hasil</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {stats.recent_searches.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-[var(--text-muted)]"
                    >
                      Belum ada riwayat pencarian.
                    </td>
                  </tr>
                ) : (
                  stats.recent_searches.map((item) => (
                    <tr key={item.id}>
                      <td className="max-w-[180px] truncate px-4 py-2.5 font-medium text-[var(--text)]">
                        {item.query}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {item.mode}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {formatNumber(item.result_count)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {item.duration_ms.toFixed(1)} ms
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Audit terbaru
            </h2>
            <Link
              href="/admin/audit"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
            >
              Semua
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {stats.recent_audit_logs.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
                Belum ada catatan audit.
              </p>
            ) : (
              stats.recent_audit_logs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-baseline justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-2">
                      <span
                        className={cn(
                          "font-mono text-[11px] font-semibold",
                          actionColorClass(log.action)
                        )}
                      >
                        {log.action}
                      </span>
                      <span className="truncate font-medium text-[var(--text)]">
                        {log.actor_username}
                      </span>
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {log.ip_address || "-"}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
