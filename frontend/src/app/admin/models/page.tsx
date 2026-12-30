"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Play,
  RefreshCw,
  Search,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import type {
  ModelBuildJobStatus,
  ModelBuildTarget,
  ModelsOverviewResponse,
  RebuildIndexResponse,
  SemanticModelInfo,
  TestBenchResponse,
} from "@/lib/types/api";
import { formatDateTime, formatNumber } from "@/lib/utils";

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return "-";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const TEST_CHIPS = ["sabar", "ibadah shalat", "anak yatim", "ilmu pengetahuan"];

export default function AdminModelsPage() {
  const { toast } = useToast();
  const [overview, setOverview] = useState<ModelsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [rebuildingFts, setRebuildingFts] = useState(false);
  const [reloadingDisk, setReloadingDisk] = useState(false);
  const [startingBuild, setStartingBuild] = useState(false);

  const [benchQuery, setBenchQuery] = useState("sabar");
  const [benchLoading, setBenchLoading] = useState(false);
  const [benchResult, setBenchResult] = useState<TestBenchResponse | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<ModelsOverviewResponse>("/admin/models/overview");
      setOverview(res.data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat status model & indeks."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Poll build job status while running
  const jobStatus = overview?.build_job.status;
  useEffect(() => {
    if (jobStatus !== "running") return;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<ModelBuildJobStatus>(
          "/admin/models/rebuild/status"
        );
        setOverview((prev) =>
          prev ? { ...prev, build_job: res.data } : prev
        );
        if (res.data.status !== "running") {
          if (res.data.status === "succeeded") {
            toast(
              `Rebuild model selesai: ${res.data.built_models.join(", ")}.`,
              "success"
            );
          } else if (res.data.status === "failed") {
            toast(
              `Rebuild model gagal: ${res.data.error || "Unknown error"}`,
              "error"
            );
          }
          await loadOverview();
        }
      } catch {
        // Keep silent during transient poll error
      }
    }, 1500);

    return () => window.clearInterval(timer);
  }, [jobStatus, loadOverview, toast]);

  async function handleRebuildFts() {
    setRebuildingFts(true);
    try {
      const res = await apiFetch<RebuildIndexResponse>(
        "/admin/lexical/rebuild-index",
        { method: "POST" }
      );
      toast(
        `FTS5 dibangun ulang: ${formatNumber(res.data.indexed_verses)} ayat (${res.data.duration_ms.toFixed(1)} ms).`,
        "success"
      );
      await loadOverview();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal membangun ulang FTS5.",
        "error"
      );
    } finally {
      setRebuildingFts(false);
    }
  }

  async function handleReloadDisk() {
    setReloadingDisk(true);
    try {
      await apiFetch<SemanticModelInfo[]>("/admin/semantic/reload", {
        method: "POST",
      });
      toast("Model semantik (.npz) berhasil dimuat ulang dari disk.", "success");
      await loadOverview();
    } catch (err) {
      toast(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat ulang model semantik.",
        "error"
      );
    } finally {
      setReloadingDisk(false);
    }
  }

  async function handleStartRebuild(target: ModelBuildTarget) {
    setStartingBuild(true);
    try {
      const res = await apiFetch<ModelBuildJobStatus>("/admin/models/rebuild", {
        method: "POST",
        body: JSON.stringify({ target }),
      });
      setOverview((prev) => (prev ? { ...prev, build_job: res.data } : prev));
      toast(
        `Proses rebuild (${target}) dimulai di latar belakang.`,
        "info"
      );
    } catch (err) {
      toast(
        err instanceof ApiError
          ? err.message
          : "Gagal memulai rebuild model.",
        "error"
      );
    } finally {
      setStartingBuild(false);
    }
  }

  async function handleRunTestBench(customQuery?: string) {
    const q = (customQuery ?? benchQuery).trim();
    if (!q) return;
    setBenchLoading(true);
    try {
      const res = await apiFetch<TestBenchResponse>("/admin/models/test-bench", {
        method: "POST",
        body: JSON.stringify({ query: q }),
      });
      setBenchResult(res.data);
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menjalankan uji cepat.",
        "error"
      );
    } finally {
      setBenchLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (error || !overview) {
    return (
      <Alert variant="error" title="Gagal memuat halaman model">
        {error || "Data tidak tersedia."}
      </Alert>
    );
  }

  const job = overview.build_job;
  const isJobRunning = job.status === "running";

  return (
    <div className="space-y-6">
      {/* FTS5 Card */}
      <Card>
        <CardContent className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <Database className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Indeks Leksikal (SQLite FTS5)
                </h2>
                <Badge variant={overview.fts_status.healthy ? "emerald" : "red"}>
                  {overview.fts_status.healthy ? "Sehat & Sinkron" : "Perlu Rebuild"}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {formatNumber(overview.fts_status.indexed_verses)} /{" "}
                {formatNumber(overview.fts_status.total_verses)} ayat ·{" "}
                {formatNumber(overview.fts_status.total_surahs)} surah · Tokenizer{" "}
                <code>unicode61</code>
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={rebuildingFts}
            onClick={handleRebuildFts}
          >
            <RefreshCw
              className={rebuildingFts ? "h-4 w-4 animate-spin" : "h-4 w-4"}
            />
            {rebuildingFts ? "Membangun ulang..." : "Bangun Ulang FTS5"}
          </Button>
        </CardContent>
      </Card>

      {/* Semantic .npz Models Card */}
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Model Semantik (<code>.npz</code> Zero-Pickle)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Seluruh artefak disimpan atomik sebagai array NumPy numerik &amp;
                dimuat dengan <code>allow_pickle=False</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reloadingDisk || isJobRunning}
              onClick={handleReloadDisk}
            >
              <RefreshCw
                className={reloadingDisk ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              />
              Muat Ulang dari Disk
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={startingBuild || isJobRunning}
              onClick={() => handleStartRebuild("all")}
            >
              <Brain className="h-4 w-4" />
              {isJobRunning ? "Rebuild Berjalan..." : "Rebuild Semua Model"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {job.status !== "idle" && (
            <Alert
              variant={
                job.status === "failed"
                  ? "error"
                  : job.status === "succeeded"
                    ? "success"
                    : "info"
              }
              title={`Job Rebuild (${job.target || "all"}) — ${job.status.toUpperCase()}`}
            >
              <div className="space-y-2">
                <p className="text-xs">
                  {job.step}
                  {job.error ? ` (${job.error})` : ""}
                </p>
                {job.status === "running" && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-teal-200/50 dark:bg-teal-900">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                      style={{ width: `${Math.max(5, job.progress_percent)}%` }}
                    />
                  </div>
                )}
                {job.finished_at && (
                  <p className="text-[11px] opacity-80">
                    Selesai: {formatDateTime(job.finished_at)}
                  </p>
                )}
              </div>
            </Alert>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {overview.semantic_models.map((m) => {
              const isBase = m.id !== "ensemble";
              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-[var(--text)]">
                            {m.name}
                          </h3>
                          {m.ready && m.id !== "ensemble" && (
                            <Badge variant={m.source === "pretrained" ? "amber" : "slate"}>
                              {m.source === "pretrained" ? "Pretrained" : "Korpus SVD"}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {m.description}
                        </p>
                      </div>
                      <Badge variant={m.ready ? "emerald" : "red"}>
                        {m.ready ? "Siap" : "Offline"}
                      </Badge>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2">
                        <p className="text-[10px] text-[var(--text-muted)]">Dimensi</p>
                        <p className="font-semibold text-[var(--text)]">
                          {m.ready ? `${m.dimension}d` : "-"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2">
                        <p className="text-[10px] text-[var(--text-muted)]">Fitur</p>
                        <p className="font-semibold text-[var(--text)]">
                          {m.ready ? formatNumber(m.vocab_size) : "-"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2">
                        <p className="text-[10px] text-[var(--text-muted)]">Ayat</p>
                        <p className="font-semibold text-[var(--text)]">
                          {m.ready ? formatNumber(m.verse_count) : "-"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2">
                        <p className="text-[10px] text-[var(--text-muted)]">Ukuran</p>
                        <p className="font-semibold text-[var(--text)]">
                          {formatBytes(m.file_size_bytes)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Build: {formatDateTime(m.built_at)}
                    </span>
                    {isBase ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={startingBuild || isJobRunning}
                        onClick={() =>
                          handleStartRebuild(
                            m.id as "word2vec" | "fasttext" | "glove"
                          )
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Rebuild {m.id}
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--primary)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Gabungan otomatis
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Cross-Engine Test Bench */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Uji Cepat Lintas Mesin (Test Bench)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Bandingkan hasil, latensi, dan Top-3 ayat di semua mesin memakai
                threshold default dari Pengaturan Pencarian (tidak tercatat ke
                analitik publik).
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunTestBench();
            }}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <Input
              value={benchQuery}
              onChange={(e) => setBenchQuery(e.target.value)}
              placeholder="Masukkan kata kunci uji..."
              aria-label="Query uji cepat lintas mesin"
            />
            <Button type="submit" disabled={benchLoading} className="shrink-0">
              <Play className="h-4 w-4" />
              {benchLoading ? "Menguji..." : "Uji Semua Mesin"}
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Contoh cepat:</span>
            {TEST_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setBenchQuery(chip);
                  handleRunTestBench(chip);
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          {benchResult && (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Mesin</th>
                    <th className="px-4 py-2.5 font-medium">Threshold</th>
                    <th className="px-4 py-2.5 text-right font-medium">Hasil</th>
                    <th className="px-4 py-2.5 text-right font-medium">Latensi</th>
                    <th className="px-4 py-2.5 font-medium">Top-3 Ayat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {benchResult.engines.map((eng) => (
                    <tr key={eng.engine_id}>
                      <td className="px-4 py-3 font-medium text-[var(--text)]">
                        {eng.engine_name}
                        {!eng.ready && (
                          <Badge variant="red" className="ml-2">
                            Offline
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                        {eng.threshold_used !== null
                          ? eng.threshold_used.toFixed(2)
                          : "-"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--primary)]">
                        {formatNumber(eng.total_hits)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {eng.duration_ms.toFixed(2)} ms
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {eng.error ? (
                          <span className="text-xs text-red-500">{eng.error}</span>
                        ) : eng.top_hits.length === 0 ? (
                          <span className="text-xs text-[var(--text-muted)]">
                            Tidak ada hasil
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {eng.top_hits.map((h) => (
                              <Badge key={h.ref} variant="slate">
                                {h.ref}
                                {h.score !== null
                                  ? ` (${(h.score * 100).toFixed(0)}%)`
                                  : ""}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

