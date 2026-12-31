"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, FileText, Play, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import { exportResultsAsJson } from "@/lib/export";
import type {
  ControlledManifestOut,
  ModelBuildJobStatus,
  ModelBuildSource,
  ModelBuildTarget,
  ModelsOverviewResponse,
  PretrainedSourceInfo,
  SemanticModelInfo,
  TestBenchResponse,
} from "@/lib/types/api";
import { formatDateTime, formatNumber } from "@/lib/utils";

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return "-";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const val = Date.parse(iso);
  return Number.isNaN(val) ? 0 : val;
}

function getStaleReasons(
  model: SemanticModelInfo,
  src: PretrainedSourceInfo | undefined,
  manifest: ControlledManifestOut | null,
  stopwordsUpdatedAt: string | null | undefined
): string[] {
  if (!model.ready || model.id === "multiview" || !model.built_at) return [];
  const builtMs = parseMs(model.built_at);
  if (!builtMs) return [];

  const reasons: string[] = [];
  if (model.source === "controlled") {
    const manifestMs = parseMs(manifest?.trained_at);
    const ctrlMs = parseMs(src?.controlled_mtime);
    if (manifestMs > builtMs + 1000 || ctrlMs > builtMs + 1000) {
      reasons.push("berkas Skenario B lebih baru dari .npz");
    }
  } else if (model.source === "pretrained") {
    const preMs = parseMs(src?.text_vector_mtime);
    if (preMs > builtMs + 1000) {
      reasons.push("berkas pretrained lebih baru dari .npz");
    }
  }

  const swMs = parseMs(stopwordsUpdatedAt);
  if (swMs > builtMs + 1000) {
    reasons.push("stopwords diperbarui setelah build");
  }
  return reasons;
}

const TEST_CHIPS = [
  "sabar",
  "salat",
  "kesabaran",
  "anak yatim",
  "ilmu pengetahuan",
];

export default function AdminModelsPage() {
  const { toast } = useToast();
  const [overview, setOverview] = useState<ModelsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reloadingDisk, setReloadingDisk] = useState(false);
  const [startingBuild, setStartingBuild] = useState(false);
  const [buildSource, setBuildSource] = useState<ModelBuildSource>("auto");
  const syncedSourceRef = useRef(false);

  const [manifestOpen, setManifestOpen] = useState(false);

  const [benchQuery, setBenchQuery] = useState("sabar");
  const [benchLoading, setBenchLoading] = useState(false);
  const [benchResult, setBenchResult] = useState<TestBenchResponse | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<ModelsOverviewResponse>("/admin/models/overview");
      setOverview(res.data);

      // Sync dropdown once with active scenario so per-model rebuild avoids accidental mixing
      if (!syncedSourceRef.current) {
        const bases = res.data.semantic_models.filter((m) => m.id !== "multiview");
        if (bases.length === 3 && bases.every((m) => m.ready)) {
          const srcs = new Set(bases.map((m) => m.source));
          if (srcs.size === 1) {
            const only = bases[0].source;
            if (only === "controlled") setBuildSource("controlled");
            else if (only === "pretrained") setBuildSource("pretrained");
            else if (only === "corpus_svd") setBuildSource("corpus");
          }
        }
        syncedSourceRef.current = true;
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memuat status model."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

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
              `Rebuild selesai: ${res.data.built_models.join(", ")}.`,
              "success"
            );
          } else if (res.data.status === "failed") {
            toast(
              `Rebuild gagal: ${res.data.error || "Unknown error"}`,
              "error"
            );
          }
          await loadOverview();
        }
      } catch {
        // Abaikan error sementara saat polling
      }
    }, 1500);

    return () => window.clearInterval(timer);
  }, [jobStatus, loadOverview, toast]);

  async function handleReloadDisk() {
    setReloadingDisk(true);
    try {
      await apiFetch<SemanticModelInfo[]>("/admin/semantic/reload", {
        method: "POST",
      });
      toast("Model semantik dimuat ulang dari disk.", "success");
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

  async function handleStartRebuild(
    target: ModelBuildTarget,
    overrideSource?: ModelBuildSource
  ) {
    const src = overrideSource ?? buildSource;
    setStartingBuild(true);
    try {
      const res = await apiFetch<ModelBuildJobStatus>("/admin/models/rebuild", {
        method: "POST",
        body: JSON.stringify({ target, source: src }),
      });
      setOverview((prev) => (prev ? { ...prev, build_job: res.data } : prev));
      if (overrideSource) setBuildSource(overrideSource);
      toast(
        `Rebuild (${target}, sumber: ${src}) dimulai di latar belakang.`,
        "info"
      );
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal memulai rebuild model.",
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

  const derived = useMemo(() => {
    if (!overview) return null;
    const pretrainedSources = overview.pretrained_sources || [];
    const sourceById = new Map(pretrainedSources.map((s) => [s.model_id, s]));
    const manifest = overview.controlled_manifest ?? null;
    const baseModels = overview.semantic_models.filter((m) => m.id !== "multiview");

    const readyBase = baseModels.filter((m) => m.ready);
    const activeSourcesSet = new Set(readyBase.map((m) => m.source));
    let activeScenario: "pretrained" | "controlled" | "corpus_svd" | "mixed" | "offline" =
      "offline";
    if (readyBase.length === 3 && activeSourcesSet.size === 1) {
      const s = readyBase[0].source;
      if (s === "pretrained" || s === "controlled" || s === "corpus_svd") {
        activeScenario = s;
      } else {
        activeScenario = "mixed";
      }
    } else if (readyBase.length > 0) {
      activeScenario = "mixed";
    }

    const staleMap: Record<string, string[]> = {};
    const staleIds: string[] = [];
    for (const m of baseModels) {
      const reasons = getStaleReasons(
        m,
        sourceById.get(m.id),
        manifest,
        overview.stopwords_updated_at
      );
      if (reasons.length > 0) {
        staleMap[m.id] = reasons;
        staleIds.push(m.id);
      }
    }

    const dims = baseModels.map((m) => (m.ready ? `${m.dimension}` : "-"));
    const uniqueDims = new Set(baseModels.filter((m) => m.ready).map((m) => m.dimension));
    const multiViewDimLabel =
      readyBase.length === 0
        ? "-"
        : uniqueDims.size === 1
          ? `${readyBase[0].dimension}D × ${readyBase.length}`
          : `${dims.join("/")}D`;

    return {
      pretrainedSources,
      missingPretrained: pretrainedSources.filter((s) => !s.pretrained_ready),
      missingControlled: pretrainedSources.filter((s) => !s.controlled_ready),
      manifest,
      extraCorpusFiles: overview.training_corpus_files || [],
      activeScenario,
      scenarioAActive: activeScenario === "pretrained",
      scenarioBActive: activeScenario === "controlled",
      scenarioAReady:
        pretrainedSources.length === 3 &&
        pretrainedSources.every((s) => s.pretrained_ready),
      scenarioBReady:
        pretrainedSources.length === 3 &&
        pretrainedSources.every((s) => s.controlled_ready),
      staleMap,
      staleIds,
      multiViewDimLabel,
    };
  }, [overview]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !overview || !derived) {
    return (
      <Alert variant="error" title="Gagal memuat halaman model">
        {error || "Data tidak tersedia."}
      </Alert>
    );
  }

  const job = overview.build_job;
  const isJobRunning = job.status === "running";
  const {
    pretrainedSources,
    missingPretrained,
    missingControlled,
    manifest,
    extraCorpusFiles,
    activeScenario,
    scenarioAActive,
    scenarioBActive,
    scenarioAReady,
    scenarioBReady,
    staleMap,
    staleIds,
    multiViewDimLabel,
  } = derived;

  const scenarioBannerLabel =
    activeScenario === "pretrained"
      ? "Aktif: Skenario A"
      : activeScenario === "controlled"
        ? "Aktif: Skenario B"
        : activeScenario === "corpus_svd"
          ? "Aktif: Korpus SVD"
          : activeScenario === "mixed"
            ? "Aktif: Campuran (Mixed)"
            : "Offline";

  const rebuildStaleSource: ModelBuildSource =
    activeScenario === "controlled"
      ? "controlled"
      : activeScenario === "pretrained"
        ? "pretrained"
        : activeScenario === "corpus_svd"
          ? "corpus"
          : buildSource;

  return (
    <div className="space-y-6">
      {/* Upgrade #1: Stale .npz warning banner */}
      {staleIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="space-y-0.5">
            <p className="font-semibold">
              Model aktif perlu rebuild ({staleIds.join(", ")})
            </p>
            <p className="opacity-90">
              Berkas sumber vektor atau konfigurasi stopwords lebih baru dari
              indeks .npz yang sedang dimuat di memori.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={startingBuild || isJobRunning}
            onClick={() => handleStartRebuild("all", rebuildStaleSource)}
            className="border-amber-600/40 bg-[var(--surface)] text-amber-900 hover:bg-amber-500/10 dark:text-amber-200"
          >
            Rebuild sekarang ({rebuildStaleSource})
          </Button>
        </div>
      )}

      {/* Dual-Scenario Experiment Switcher */}
      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Skenario eksperimen (A vs B)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Beralih antara model pretrained heterogen dan model neural terkontrol
              dengan korpus serta dimensi identik.
            </p>
          </div>
          <span
            className={
              activeScenario === "mixed"
                ? "font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                : "font-mono text-[11px] font-semibold text-[var(--primary)]"
            }
          >
            {scenarioBannerLabel}
          </span>
        </div>

        <div className="grid divide-y divide-[var(--border)] md:grid-cols-2 md:divide-x md:divide-y-0">
          {/* Scenario A */}
          <div className="flex flex-col justify-between gap-4 p-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Skenario A: Pretrained Heterogen
                </h3>
                <span className="font-mono text-[11px] font-semibold text-[var(--primary)]">
                  {scenarioAActive
                    ? staleIds.length > 0
                      ? "aktif · perlu rebuild"
                      : "aktif"
                    : scenarioAReady
                      ? "siap"
                      : "belum lengkap"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                Word2Vec Wikipedia (200D), FastText Al-Quran (100D), dan GloVe
                Al-Quran stemmed (100D) dari{" "}
                <span className="font-mono">data/pretrained/</span>.
              </p>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">
                {pretrainedSources.filter((s) => s.pretrained_ready).length} / 3 berkas vektor teks tersedia
              </p>
            </div>
            <div>
              <Button
                type="button"
                variant={scenarioAActive ? "outline" : "primary"}
                size="sm"
                disabled={!scenarioAReady || startingBuild || isJobRunning}
                onClick={() => handleStartRebuild("all", "pretrained")}
              >
                {scenarioAActive ? "Rebuild Skenario A" : "Aktifkan Skenario A"}
              </Button>
            </div>
          </div>

          {/* Scenario B */}
          <div className="flex flex-col justify-between gap-4 p-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Skenario B: Terkontrol Neural (Opsi 3)
                </h3>
                <span
                  className={
                    scenarioBActive && staleIds.length > 0
                      ? "font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                      : "font-mono text-[11px] font-semibold text-[var(--primary)]"
                  }
                >
                  {scenarioBActive
                    ? staleIds.length > 0
                      ? "aktif · perlu rebuild"
                      : "aktif"
                    : scenarioBReady
                      ? "siap"
                      : "belum dilatih"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                Ketiga model dilatih ulang dengan korpus, stopword, dimensi,
                window, dan seed identik di{" "}
                <span className="font-mono">data/controlled/</span>.
              </p>
              {manifest ? (
                <p className="font-mono text-[11px] text-[var(--text-muted)]">
                  {manifest.dimension}D · window {manifest.window} · min_count{" "}
                  {manifest.min_count} · {manifest.epochs}/{manifest.glove_epochs}{" "}
                  epoch · seed {manifest.seed} · {formatNumber(manifest.total_tokens)}{" "}
                  token · {formatNumber(manifest.vocab_size)} vocab
                </p>
              ) : (
                <p className="font-mono text-[11px] text-[var(--text-muted)]">
                  Jalankan ./backend/scripts/train_controlled_models_docker.sh --dim 200
                </p>
              )}
              <p className="text-[11px] text-[var(--text-muted)]">
                Korpus tambahan (<span className="font-mono">data/training_corpus/</span>):{" "}
                <span className="font-mono font-semibold text-[var(--text)]">
                  {extraCorpusFiles.length}
                </span>{" "}
                berkas .txt
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={scenarioBActive && staleIds.length === 0 ? "outline" : "primary"}
                size="sm"
                disabled={!scenarioBReady || startingBuild || isJobRunning}
                onClick={() => handleStartRebuild("all", "controlled")}
              >
                {scenarioBActive ? "Rebuild Skenario B" : "Aktifkan Skenario B"}
              </Button>
              {manifest && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setManifestOpen(true)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Detail manifest &amp; korpus
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Models panel */}
      <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Model semantik (.npz)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Muat ulang dari disk atau bangun ulang vektor ayat per model.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Sumber build model"
              value={buildSource}
              onChange={(e) => setBuildSource(e.target.value as ModelBuildSource)}
              disabled={isJobRunning}
              className="h-9 w-auto min-w-[190px] py-1 text-xs"
            >
              <option value="auto">Sumber: Otomatis</option>
              <option value="pretrained">Sumber: Pretrained (Skenario A)</option>
              <option value="controlled">Sumber: Terkontrol Neural (Skenario B)</option>
              <option value="corpus">Sumber: Korpus SVD (128D)</option>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reloadingDisk || isJobRunning}
              onClick={handleReloadDisk}
            >
              <RefreshCw
                className={reloadingDisk ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
              />
              Muat ulang
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={startingBuild || isJobRunning}
              onClick={() => handleStartRebuild("all")}
            >
              {isJobRunning ? "Rebuild berjalan..." : "Rebuild semua"}
            </Button>
          </div>
        </div>

        {buildSource === "pretrained" && missingPretrained.length > 0 && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            Berkas teks pretrained (.vec/.txt) belum ditemukan untuk:{" "}
            <span className="font-mono font-semibold">
              {missingPretrained.map((s) => s.model_id).join(", ")}
            </span>
            . Mode pretrained akan gagal jika dijalankan untuk model tersebut.
          </p>
        )}

        {buildSource === "controlled" && missingControlled.length > 0 && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            Berkas Skenario B (data/controlled/) belum ditemukan untuk:{" "}
            <span className="font-mono font-semibold">
              {missingControlled.map((s) => s.model_id).join(", ")}
            </span>
            . Jalankan skrip train_controlled_models_docker.sh terlebih dahulu.
          </p>
        )}

        {job.status !== "idle" && (
          <Alert
            variant={
              job.status === "failed"
                ? "error"
                : job.status === "succeeded"
                  ? "success"
                  : "info"
            }
            title={`Status rebuild (${job.target || "all"}${job.source ? ` · ${job.source}` : ""}): ${job.status}`}
          >
            <div className="space-y-2">
              <p className="text-xs">
                {job.step}
                {job.error ? ` (${job.error})` : ""}
              </p>
              {job.status === "running" && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-200/50 dark:bg-teal-900">
                  <div
                    className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                    style={{ width: `${Math.max(5, job.progress_percent)}%` }}
                  />
                </div>
              )}
              {job.status === "succeeded" && (
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium">
                  <Link
                    href="/admin/evaluation-dataset"
                    className="inline-flex items-center gap-1 underline hover:opacity-80"
                  >
                    Buka Dataset Evaluasi
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/admin/analytics"
                    className="inline-flex items-center gap-1 underline hover:opacity-80"
                  >
                    Lihat Analitik &amp; OOV
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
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
            const isBase = m.id !== "multiview";
            const modelStaleReasons = isBase ? staleMap[m.id] || [] : [];
            return (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={
                            !m.ready
                              ? "h-2 w-2 rounded-full bg-red-500"
                              : modelStaleReasons.length > 0
                                ? "h-2 w-2 rounded-full bg-amber-500"
                                : "h-2 w-2 rounded-full bg-emerald-500"
                          }
                        />
                        <h3 className="text-sm font-semibold text-[var(--text)]">
                          {m.name}
                        </h3>
                        {m.ready && isBase && (
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">
                            {m.source === "pretrained"
                              ? "pretrained"
                              : m.source === "controlled"
                                ? "terkontrol neural"
                                : "korpus SVD"}
                            {m.source_file ? ` · ${m.source_file}` : ""}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                        {m.description}
                      </p>
                    </div>
                    <span
                      className={
                        modelStaleReasons.length > 0
                          ? "shrink-0 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                          : "shrink-0 font-mono text-[11px] text-[var(--text-muted)]"
                      }
                    >
                      {!m.ready
                        ? "offline"
                        : modelStaleReasons.length > 0
                          ? "perlu rebuild"
                          : "siap"}
                    </span>
                  </div>

                  <dl className="grid grid-cols-4 divide-x divide-[var(--border)] border-y border-[var(--border)] py-2 text-xs">
                    <div className="pr-2">
                      <dt className="text-[10px] text-[var(--text-muted)]">
                        Dimensi
                      </dt>
                      <dd className="font-mono font-semibold text-[var(--text)]">
                        {isBase
                          ? m.ready
                            ? `${m.dimension}D`
                            : "-"
                          : multiViewDimLabel}
                      </dd>
                    </div>
                    <div className="px-2">
                      <dt className="text-[10px] text-[var(--text-muted)]">
                        Kosakata
                      </dt>
                      <dd className="font-mono font-semibold text-[var(--text)]">
                        {m.ready ? formatNumber(m.vocab_size) : "-"}
                      </dd>
                    </div>
                    <div className="px-2">
                      <dt className="text-[10px] text-[var(--text-muted)]">
                        Ayat
                      </dt>
                      <dd className="font-mono font-semibold text-[var(--text)]">
                        {m.ready ? formatNumber(m.verse_count) : "-"}
                      </dd>
                    </div>
                    <div className="pl-2">
                      <dt className="text-[10px] text-[var(--text-muted)]">
                        Ukuran
                      </dt>
                      <dd className="font-mono font-semibold text-[var(--text)]">
                        {formatBytes(m.file_size_bytes)}
                      </dd>
                    </div>
                  </dl>
                  {modelStaleReasons.length > 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      {modelStaleReasons.join(" · ")}
                    </p>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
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
                      Rebuild {m.id} ({buildSource})
                    </Button>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Gabungan otomatis
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pretrained Sources Inspection */}
      {pretrainedSources.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Sumber build &amp; berkas pretrained
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Daftar berkas vektor teks (.vec/.txt) di folder terizin dan status
              berkas warisan (.model) yang belum dikonversi.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Model</th>
                  <th className="px-4 py-2.5 font-semibold">Direktori</th>
                  <th className="px-4 py-2.5 font-semibold">Berkas .vec/.txt</th>
                  <th className="px-4 py-2.5 font-semibold">Skenario B (controlled)</th>
                  <th className="px-4 py-2.5 font-semibold">Legacy .model</th>
                  <th className="px-4 py-2.5 font-semibold">Mode auto</th>
                  <th className="px-4 py-2.5 font-semibold">Sumber aktif (.npz)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pretrainedSources.map((src) => (
                  <tr key={src.model_id}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-[var(--text)]">
                      {src.model_id}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {src.subdir}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {src.text_vector_file ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {src.text_vector_file}{" "}
                          <span className="text-[var(--text-muted)]">
                            ({formatBytes(src.text_vector_size_bytes)})
                          </span>
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">tidak ada</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {src.controlled_file ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {src.controlled_file}{" "}
                          <span className="text-[var(--text-muted)]">
                            ({formatBytes(src.controlled_size_bytes)})
                          </span>
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">belum dilatih</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {src.legacy_model_file
                        ? `${src.legacy_model_file} (${formatBytes(src.legacy_model_size_bytes)})`
                        : "-"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text)]">
                      {src.auto_will_use}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {src.active_source}
                      {src.active_source_file ? ` · ${src.active_source_file}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Cross-Engine Test Bench with Upgrade #5 OOV Diagnostics */}
      <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Uji cepat lintas model
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Bandingkan hasil, token OOV, latensi, dan 3 ayat teratas memakai
            threshold dari Pengaturan Pencarian (tidak tercatat ke analitik publik).
          </p>
        </div>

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
            {benchLoading ? "Menguji..." : "Jalankan uji"}
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 text-[var(--text-muted)]">Contoh:</span>
          {TEST_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setBenchQuery(chip);
                handleRunTestBench(chip);
              }}
              className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        {benchResult && (
          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Model</th>
                  <th className="px-4 py-2.5 font-semibold">Threshold</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Hasil</th>
                  <th className="px-4 py-2.5 text-right font-semibold">
                    Latensi
                  </th>
                  <th className="px-4 py-2.5 font-semibold">
                    3 ayat teratas &amp; diagnostik token
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {benchResult.engines.map((eng) => {
                  const oov = eng.oov_tokens || [];
                  const matched = eng.matched_tokens || [];
                  const fullOov =
                    eng.ready && matched.length === 0 && oov.length > 0;
                  return (
                    <tr key={eng.engine_id}>
                      <td className="px-4 py-3 font-medium text-[var(--text)]">
                        {eng.engine_name}
                        {!eng.ready && (
                          <span className="ml-2 font-mono text-[10px] text-red-600 dark:text-red-400">
                            offline
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[var(--text-muted)]">
                        {eng.threshold_used !== null
                          ? eng.threshold_used.toFixed(2)
                          : "-"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[var(--primary)]">
                        {formatNumber(eng.total_hits)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[var(--text-muted)]">
                        {eng.duration_ms.toFixed(1)} ms
                      </td>
                      <td className="px-4 py-3 space-y-1.5">
                        {eng.error ? (
                          <span className="text-red-600 dark:text-red-400">
                            {eng.error}
                          </span>
                        ) : fullOov ? (
                          <span className="text-amber-700 dark:text-amber-400">
                            OOV (token tidak ada di kosakata)
                          </span>
                        ) : eng.top_hits.length === 0 ? (
                          <span className="text-[var(--text-muted)]">
                            0 hasil di atas threshold
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-2 font-mono text-[11px] text-[var(--text)]">
                            {eng.top_hits.map((h) => (
                              <span
                                key={h.ref}
                                className="rounded border border-[var(--border)] px-1.5 py-0.5"
                              >
                                {h.ref}
                                {h.score !== null ? ` (${h.score.toFixed(4)})` : ""}
                              </span>
                            ))}
                          </div>
                        )}
                        {oov.length > 0 && (
                          <p className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                            OOV: {oov.join(", ")}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Upgrade #3: Manifest & Training Corpus Detail Modal */}
      <Modal
        open={manifestOpen && manifest !== null}
        onClose={() => setManifestOpen(false)}
        title="Detail manifest & korpus Skenario B"
        description="Spesifikasi hyperparameter, sumber korpus, dan artefak model terkontrol (data/controlled/manifest.json)."
        maxWidthClass="max-w-2xl"
      >
        {manifest && (
          <div className="space-y-5 text-xs">
            <dl className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-3">
                <dt className="text-[10px] text-[var(--text-muted)]">Dimensi</dt>
                <dd className="font-mono font-semibold text-[var(--text)]">
                  {manifest.dimension}D
                </dd>
              </div>
              <div className="p-3">
                <dt className="text-[10px] text-[var(--text-muted)]">
                  Window / Min Count
                </dt>
                <dd className="font-mono font-semibold text-[var(--text)]">
                  {manifest.window} / {manifest.min_count}
                </dd>
              </div>
              <div className="p-3">
                <dt className="text-[10px] text-[var(--text-muted)]">
                  Epoch (W2V+FT / GV)
                </dt>
                <dd className="font-mono font-semibold text-[var(--text)]">
                  {manifest.epochs} / {manifest.glove_epochs}
                </dd>
              </div>
              <div className="p-3">
                <dt className="text-[10px] text-[var(--text-muted)]">
                  Seed / Stopwords
                </dt>
                <dd className="font-mono font-semibold text-[var(--text)]">
                  {manifest.seed} / {manifest.stopwords_count}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <h3 className="font-semibold text-[var(--text)]">
                Sumber korpus latihan ({formatNumber(manifest.total_sentences)} kalimat ·{" "}
                {formatNumber(manifest.total_tokens)} token)
              </h3>
              <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Sumber</th>
                      <th className="px-3 py-2 text-right font-semibold">Kalimat</th>
                      <th className="px-3 py-2 text-right font-semibold">Token</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {manifest.corpus_sources.map((cs) => (
                      <tr key={cs.name}>
                        <td className="px-3 py-2 font-mono text-[var(--text)]">
                          {cs.name}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[var(--text-muted)]">
                          {formatNumber(cs.sentences)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[var(--text)]">
                          {formatNumber(cs.tokens)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="font-semibold text-[var(--text)]">
                Artefak model terkontrol
              </h3>
              <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Model</th>
                      <th className="px-3 py-2 font-semibold">Berkas</th>
                      <th className="px-3 py-2 text-right font-semibold">Kosakata</th>
                      <th className="px-3 py-2 text-right font-semibold">Durasi</th>
                      <th className="px-3 py-2 text-right font-semibold">Ukuran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {Object.entries(manifest.models).map(([mid, info]) => (
                      <tr key={mid}>
                        <td className="px-3 py-2 font-mono font-semibold text-[var(--text)]">
                          {mid}
                        </td>
                        <td className="px-3 py-2 font-mono text-[var(--text-muted)]">
                          {info.file || "-"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[var(--text)]">
                          {info.vocab_size ? formatNumber(info.vocab_size) : "-"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[var(--text-muted)]">
                          {info.duration_sec !== undefined
                            ? `${info.duration_sec.toFixed(1)} s`
                            : "-"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[var(--text-muted)]">
                          {formatBytes(info.size_bytes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {extraCorpusFiles.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="font-semibold text-[var(--text)]">
                  Berkas di data/training_corpus/
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {extraCorpusFiles.map((f) => (
                    <span
                      key={f.filename}
                      className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--text)]"
                    >
                      {f.filename} ({formatBytes(f.size_bytes)})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
              <span className="text-[11px] text-[var(--text-muted)]">
                Dilatih: {formatDateTime(manifest.trained_at)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  exportResultsAsJson("scenario-b-manifest.json", manifest)
                }
              >
                <Download className="h-3.5 w-3.5" />
                Ekspor manifest.json
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
