"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Brain,
  Database,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
} from "lucide-react";
import { StatCard } from "@/components/admin/StatCard";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import type {
  DashboardStats,
  RebuildIndexResponse,
  SemanticModelInfo,
} from "@/lib/types/api";
import { formatDateTime, formatNumber } from "@/lib/utils";

function actionBadgeVariant(
  action: string
): "emerald" | "red" | "amber" | "slate" {
  if (action.includes("failed")) return "red";
  if (action.includes("deleted")) return "amber";
  if (action.includes("success") || action.includes("rebuild") || action.includes("created"))
    return "emerald";
  return "slate";
}

export default function AdminDashboardPage() {
  const { toast } = useToast();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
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
          : "Gagal memuat statistik dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleRebuildIndex() {
    setRebuilding(true);
    try {
      const res = await apiFetch<RebuildIndexResponse>(
        "/admin/lexical/rebuild-index",
        { method: "POST" }
      );
      toast(
        `Indeks FTS5 dibangun ulang: ${formatNumber(res.data.indexed_verses)} ayat (${res.data.duration_ms.toFixed(1)} ms).`,
        "success"
      );
      await loadDashboard();
    } catch (err) {
      toast(
        err instanceof ApiError
          ? err.message
          : "Gagal membangun ulang indeks FTS5.",
        "error"
      );
    } finally {
      setRebuilding(false);
    }
  }

  async function handleReloadSemanticModels() {
    setReloadingModels(true);
    try {
      await apiFetch<SemanticModelInfo[]>("/admin/semantic/reload", {
        method: "POST",
      });
      toast("Model semantik (.npz) berhasil dimuat ulang.", "success");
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-32" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <Alert variant="error" title="Gagal memuat dashboard">
        {error || "Data tidak tersedia."}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Surah"
          value={formatNumber(stats.surah_count)}
          hint="Data lengkap Al-Quran"
          icon={BookOpen}
          tone="emerald"
        />
        <StatCard
          label="Total Ayat"
          value={formatNumber(stats.verse_count)}
          hint="Beserta terjemahan & tafsir"
          icon={Database}
          tone="teal"
        />
        <StatCard
          label="Total Pengguna"
          value={formatNumber(stats.user_count)}
          hint={`${formatNumber(stats.active_user_count)} akun aktif`}
          icon={Users}
          tone="slate"
        />
        <StatCard
          label="Total Pencarian"
          value={formatNumber(stats.total_searches)}
          hint="Tercatat tanpa menyimpan IP mentah"
          icon={Search}
          tone="amber"
        />
      </div>

      {/* FTS5 Lexical Index Health */}
      <Card>
        <CardContent className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Status Indeks Leksikal (SQLite FTS5)
              </h2>
              <Badge variant={stats.fts_status.healthy ? "emerald" : "red"}>
                {stats.fts_status.healthy ? "Sehat & Sinkron" : "Perlu Rebuild"}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {formatNumber(stats.fts_status.indexed_verses)} dari{" "}
              {formatNumber(stats.fts_status.total_verses)} ayat terindeks ·
              Tanpa deserialisasi <code>pickle</code>
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={rebuilding}
            onClick={handleRebuildIndex}
          >
            <RefreshCw
              className={rebuilding ? "h-4 w-4 animate-spin" : "h-4 w-4"}
            />
            {rebuilding ? "Membangun ulang..." : "Bangun Ulang Indeks"}
          </Button>
        </CardContent>
      </Card>

      {/* Zero-Pickle Semantic Models Status */}
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Status Model Semantik (`.npz` Zero-Pickle)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Dimuat read-only dengan <code>allow_pickle=False</code>
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={reloadingModels}
            onClick={handleReloadSemanticModels}
          >
            <RefreshCw
              className={reloadingModels ? "h-4 w-4 animate-spin" : "h-4 w-4"}
            />
            {reloadingModels ? "Memuat ulang..." : "Muat Ulang Model"}
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(stats.semantic_models || []).map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text)]">
                    {m.name}
                  </span>
                  <Badge variant={m.ready ? "emerald" : "red"}>
                    {m.ready ? "Siap" : "Offline"}
                  </Badge>
                </div>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  {m.ready
                    ? `${m.dimension}d · ${formatNumber(m.vocab_size)} fitur · ${formatNumber(m.verse_count)} ayat`
                    : "Jalankan build_semantic_vectors.py"}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Two Column Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-[var(--primary)]" />
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Pencarian Terbaru
              </h2>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Kata Kunci</th>
                  <th className="px-4 py-2.5 font-medium">Mode</th>
                  <th className="px-4 py-2.5 text-right font-medium">Hasil</th>
                  <th className="px-4 py-2.5 text-right font-medium">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {stats.recent_searches.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-xs text-[var(--text-muted)]"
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
                      <td className="px-4 py-2.5">
                        <Badge variant="slate">{item.mode}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs text-[var(--text-muted)]">
                        {formatNumber(item.result_count)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs text-[var(--text-muted)]">
                        {item.duration_ms.toFixed(1)} ms
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[var(--primary)]" />
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Aktivitas Keamanan Terbaru
              </h2>
            </div>
            <Link
              href="/admin/audit"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
            >
              Lihat semua
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <div className="divide-y divide-[var(--border)]">
            {stats.recent_audit_logs.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
                Belum ada catatan audit keamanan.
              </p>
            ) : (
              stats.recent_audit_logs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={actionBadgeVariant(log.action)}>
                        {log.action}
                      </Badge>
                      <span className="truncate text-xs font-medium text-[var(--text)]">
                        {log.actor_username}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      IP: {log.ip_address || "-"}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

