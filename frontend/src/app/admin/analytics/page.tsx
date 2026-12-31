"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsCsv, exportResultsAsJson } from "@/lib/export";
import type { AdminAnalyticsResponse } from "@/lib/types/api";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";

export default function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminAnalyticsResponse>("/admin/analytics");
      setData(res.data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat analitik pencarian dan cakupan kosakata."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const maxModeCount = useMemo(() => {
    const counts = (data?.mode_breakdown || []).map((m) => m.count);
    return Math.max(1, ...counts);
  }, [data]);

  function handleExportJson() {
    if (!data) return;
    exportResultsAsJson("analytics-oov-quransemantic.json", data);
  }

  function handleExportCsv() {
    if (!data) return;
    const rows: Array<Array<unknown>> = [];
    for (const m of data.model_coverage) {
      rows.push([
        "model_coverage",
        m.model_id,
        m.vocab_size,
        m.corpus_token_coverage.toFixed(4),
        m.corpus_unique_coverage.toFixed(4),
        m.top_corpus_oov.map((t) => `${t.token}(${t.count})`).join("; "),
      ]);
    }
    for (const q of data.top_queries) {
      rows.push([
        "top_query",
        q.query,
        q.count,
        q.avg_results.toFixed(2),
        q.avg_duration_ms.toFixed(2),
        q.zero_hit_count,
      ]);
    }
    for (const z of data.zero_hit_queries) {
      rows.push([
        "zero_hit_query",
        z.query,
        z.count,
        "0.00",
        z.avg_duration_ms.toFixed(2),
        z.last_searched_at || "",
      ]);
    }
    exportResultsAsCsv(
      "analytics-oov-quransemantic.csv",
      ["section", "label", "col_a", "col_b", "col_c", "detail"],
      rows
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Alert variant="error" title="Gagal memuat analitik">
        {error || "Data analitik tidak tersedia."}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          Agregasi riwayat pencarian dan cakupan kosakata aktual pada korpus
          terjemahan Al-Quran.
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadAnalytics}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Muat ulang
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportJson}
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </Button>
        </div>
      </div>

      {/* Divided KPI strip */}
      <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Total pencarian</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(data.total_searches)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Kueri unik</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
            {formatNumber(data.unique_queries)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">
            Pencarian 0 hasil
          </p>
          <p
            className={cn(
              "mt-1 font-mono text-2xl font-bold",
              data.zero_hit_searches > 0
                ? "text-amber-700 dark:text-amber-400"
                : "text-[var(--text)]"
            )}
          >
            {formatNumber(data.zero_hit_searches)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Latensi rata-rata</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[var(--primary)]">
            {data.avg_duration_ms.toFixed(1)} ms
          </p>
        </div>
      </div>

      {/* Section 1: Mode Breakdown */}
      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Distribusi mode &amp; latensi
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Perbandingan frekuensi pemakaian, rata-rata hasil, dan waktu eksekusi
            per mode pencarian.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Mode</th>
                <th className="w-48 px-4 py-2.5 font-semibold">Proporsi</th>
                <th className="px-4 py-2.5 text-right font-semibold">Jumlah</th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  Rata-rata hasil
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  0 hasil
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  Latensi (ms)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {data.mode_breakdown.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-[var(--text-muted)]"
                  >
                    Belum ada log pencarian untuk dianalisis.
                  </td>
                </tr>
              ) : (
                data.mode_breakdown.map((row) => {
                  const pctWidth = Math.max(
                    4,
                    Math.round((row.count / maxModeCount) * 100)
                  );
                  return (
                    <tr key={row.mode}>
                      <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-[var(--text)]">
                        {row.mode}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                          <div
                            className="h-full rounded-full bg-[var(--primary)]"
                            style={{ width: `${pctWidth}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text)]">
                        {formatNumber(row.count)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {row.avg_results.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {formatNumber(row.zero_hit_count)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {row.avg_duration_ms.toFixed(1)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Top Queries & Zero-hit Queries */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Kueri terbanyak
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Query</th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    Frekuensi
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    Rata-rata hasil
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold">ms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {data.top_queries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-[var(--text-muted)]"
                    >
                      Belum ada data kueri.
                    </td>
                  </tr>
                ) : (
                  data.top_queries.map((item) => (
                    <tr key={item.query}>
                      <td className="max-w-[200px] truncate px-4 py-2.5 font-medium text-[var(--text)]">
                        {item.query}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text)]">
                        {formatNumber(item.count)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {item.avg_results.toFixed(1)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {item.avg_duration_ms.toFixed(1)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Kueri tanpa hasil (zero-hit)
            </h2>
            {data.zero_hit_queries.length > 0 && (
              <p className="text-xs text-[var(--text-muted)]">
                Indikasi kata OOV atau nilai threshold terlalu tinggi.
              </p>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Query</th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    Frekuensi
                  </th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    Terakhir dicari
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {data.zero_hit_queries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-4 py-8 text-center text-[var(--text-muted)]"
                    >
                      Tidak ada kueri tanpa hasil.
                    </td>
                  </tr>
                ) : (
                  data.zero_hit_queries.map((item) => (
                    <tr key={item.query}>
                      <td className="max-w-[200px] truncate px-4 py-2.5 font-medium text-amber-700 dark:text-amber-400">
                        {item.query}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text)]">
                        {formatNumber(item.count)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-[11px] text-[var(--text-muted)]">
                        {item.last_searched_at
                          ? formatDateTime(item.last_searched_at)
                          : "-"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Section 3: Corpus Vocabulary Coverage & OOV */}
      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Cakupan kosakata korpus &amp; token OOV
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Korpus aktif: {formatNumber(data.corpus_total_tokens)} total token ·{" "}
            {formatNumber(data.corpus_unique_tokens)} kata unik (setelah hapus
            stopword). FastText menghitung cakupan sub-kata n-gram.
          </p>
        </div>

        <div className="grid divide-y divide-[var(--border)] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {data.model_coverage.map((mc) => (
            <div key={mc.model_id} className="flex flex-col gap-4 p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                    <span
                      className={
                        mc.ready
                          ? "h-2 w-2 rounded-full bg-emerald-500"
                          : "h-2 w-2 rounded-full bg-red-500"
                      }
                    />
                    {mc.model_name}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--primary)]">
                    {mc.ready ? `${mc.dimension}D` : "offline"}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                  {formatNumber(mc.vocab_size)} vocab · {mc.source}
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="mb-1 flex items-baseline justify-between text-xs">
                    <span className="text-[var(--text-muted)]">
                      Cakupan token korpus
                    </span>
                    <span className="font-mono font-semibold text-[var(--text)]">
                      {mc.corpus_token_coverage.toFixed(4)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--primary)]"
                      style={{
                        width: `${Math.round(mc.corpus_token_coverage * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-baseline justify-between text-xs">
                    <span className="text-[var(--text-muted)]">
                      Cakupan kata unik
                    </span>
                    <span className="font-mono font-semibold text-[var(--text)]">
                      {mc.corpus_unique_coverage.toFixed(4)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-emerald-600/80 dark:bg-emerald-500/80"
                      style={{
                        width: `${Math.round(mc.corpus_unique_coverage * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">
                    {formatNumber(mc.covered_unique_tokens)} /{" "}
                    {formatNumber(mc.total_unique_tokens)} kata unik
                  </p>
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <p className="text-[11px] font-semibold text-[var(--text)]">
                  Top OOV di korpus Al-Quran
                </p>
                {mc.top_corpus_oov.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Tidak ada token OOV di korpus.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {mc.top_corpus_oov.slice(0, 12).map((item) => (
                      <span
                        key={item.token}
                        className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text)]"
                      >
                        {item.token}{" "}
                        <span className="text-[var(--text-muted)]">
                          {item.count}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <p className="text-[11px] font-semibold text-[var(--text)]">
                  Top OOV di riwayat pencarian
                </p>
                {mc.top_query_oov.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Belum ada token OOV di log pencarian.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {mc.top_query_oov.slice(0, 12).map((item) => (
                      <span
                        key={item.token}
                        className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 dark:text-amber-300"
                      >
                        {item.token}{" "}
                        <span className="opacity-75">{item.count}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

