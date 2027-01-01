"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CosineGeometryLab } from "@/components/landing/CosineGeometryLab";
import { EmbeddingModelsExplorer } from "@/components/landing/EmbeddingModelsExplorer";
import { MultiViewFusionLab } from "@/components/landing/MultiViewFusionLab";
import { apiFetch } from "@/lib/api";
import type { SemanticModelInfo } from "@/lib/types/api";
import { formatNumber } from "@/lib/utils";

const TOOLS = [
  {
    href: "/search/semantic",
    title: "Pencarian Semantik",
    description:
      "Cari ayat berdasarkan makna dengan Word2Vec, FastText, GloVe, atau Multi-View.",
  },
  {
    href: "/search/combination",
    title: "Kombinasi Model",
    description:
      "Gabungkan dua atau tiga model dengan bobot kustom dan filter konsensus.",
  },
  {
    href: "/playground/model-inspector",
    title: "Model Inspector",
    description:
      "Bandingkan vektor kata, heatmap SVG, dan irisan Jaccard dua model berdampingan.",
  },
  {
    href: "/playground/learn",
    secondaryHref: "/playground/vector-explorer",
    secondaryLabel: "Vector Explorer",
    title: "Simulasi Embedding & Vector Explorer",
    description:
      "Simulasi 7 tahap Word Embedding, MVSR, pengindeksan surah, dan dot product tiap ayat.",
  },
  {
    href: "/evaluation",
    secondaryHref: "/evaluation/v4",
    secondaryLabel: "Batch Lab V4",
    title: "Evaluasi IR (V1 sampai V4)",
    description:
      "Hitung Precision, Recall, F1, TP/FP/FN, dan sapuan threshold desimal.",
  },
];

const STATIC_SPECS = [
  { id: "word2vec", label: "Word2Vec", dim: "200D", detail: "150.000 token", ready: true },
  { id: "fasttext", label: "FastText", dim: "100D", detail: "36.038 token", ready: true },
  { id: "glove", label: "GloVe", dim: "100D", detail: "9.865 kata dasar", ready: true },
  { id: "multiview", label: "Multi-View", dim: "400D", detail: "Score / Rank / Concat", ready: true },
];

export function LandingPageClient() {
  const [models, setModels] = useState<SemanticModelInfo[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch<SemanticModelInfo[]>("/search/models")
      .then((res) => {
        if (active && Array.isArray(res.data)) {
          setModels(res.data);
        }
      })
      .catch(() => {
        if (active) setModels([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const baseModels = models.filter((m) => m.id !== "multiview");
  const multiviewModel = models.find((m) => m.id === "multiview");
  const totalConcatDim = baseModels.reduce(
    (sum, m) => sum + (m.ready ? m.dimension : 0),
    0
  );

  const specRows =
    baseModels.length > 0
      ? [
          ...baseModels.map((m) => ({
            id: m.id,
            label: m.name.split(" (")[0],
            dim: m.ready ? `${m.dimension}D` : "0D",
            detail: `${formatNumber(m.vocab_size)} token`,
            ready: m.ready,
          })),
          {
            id: "multiview",
            label: "Multi-View",
            dim: totalConcatDim > 0 ? `${totalConcatDim}D` : "0D",
            detail: "Score / Rank / Concat",
            ready: Boolean(multiviewModel?.ready),
          },
        ]
      : STATIC_SPECS;

  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 pt-10 pb-16 sm:px-6">
      {/* Asymmetric Editorial Opening */}
      <section className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="space-y-5 lg:col-span-7">
          <p className="font-mono text-xs text-[var(--text-muted)]">
            114 surah · 6.236 ayat · 3 ruang vektor
          </p>

          <h1 className="text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl">
            Word Embedding dan Multi-View Embedding pada Korpus Al-Quran
          </h1>

          <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
            Terjemahan Al-Quran dipetakan ke vektor numerik dengan Word2Vec,
            FastText, dan GloVe dalam format NumPy (.npz). Halaman ini merinci
            rumus dasar dan menyediakan simulasi interaktif sebelum masuk ke
            pencarian atau evaluasi.
          </p>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-1">
            <Link
              href="/search/semantic"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--primary-hover)]"
            >
              Pencarian Semantik
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/playground/model-inspector"
              className="text-sm font-medium text-[var(--text)] underline-offset-4 hover:text-[var(--primary)] hover:underline"
            >
              Model Inspector
            </Link>
            <Link
              href="/playground/learn"
              className="text-sm font-medium text-[var(--text)] underline-offset-4 hover:text-[var(--primary)] hover:underline"
            >
              Simulasi Embedding
            </Link>
            <Link
              href="/evaluation"
              className="text-sm font-medium text-[var(--text)] underline-offset-4 hover:text-[var(--primary)] hover:underline"
            >
              Evaluasi V1–V4
            </Link>
          </div>
        </div>

        {/* Live Index Spec Table */}
        <aside className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-5">
          <div className="mb-2 flex items-baseline justify-between border-b border-[var(--border)] pb-2">
            <span className="text-xs font-semibold text-[var(--text)]">
              Indeks vektor aktif
            </span>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              float32 · .npz
            </span>
          </div>
          <dl className="divide-y divide-[var(--border)]">
            {specRows.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-3 py-2.5 text-xs"
              >
                <dt className="flex items-center gap-2 font-semibold text-[var(--text)]">
                  <span
                    className={
                      row.ready
                        ? "h-2 w-2 rounded-full bg-emerald-500"
                        : "h-2 w-2 rounded-full bg-amber-500"
                    }
                    aria-label={row.ready ? "Siap" : "Belum siap"}
                  />
                  {row.label}
                </dt>
                <dd className="flex items-baseline gap-3">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {row.detail}
                  </span>
                  <span className="w-11 text-right font-mono font-semibold text-[var(--primary)]">
                    {row.dim}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </aside>
      </section>

      <CosineGeometryLab />

      <EmbeddingModelsExplorer />

      <MultiViewFusionLab />

      {/* Tight 2-column hairline directory */}
      <section
        id="perangkat"
        className="scroll-mt-24 space-y-5 border-t border-[var(--border)] pt-12"
      >
        <div className="space-y-1">
          <p className="font-mono text-xs font-semibold text-[var(--primary)]">
            04
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            Perangkat pengujian
          </h2>
        </div>

        <div className="grid gap-x-10 divide-y divide-[var(--border)] border-y border-[var(--border)] md:grid-cols-2 md:divide-y-0">
          {TOOLS.map((tool, idx) => (
            <div
              key={tool.href}
              className={
                idx >= 2
                  ? "flex flex-col justify-between gap-2 py-4 md:border-t md:border-[var(--border)]"
                  : "flex flex-col justify-between gap-2 py-4"
              }
            >
              <div className="space-y-1">
                <Link
                  href={tool.href}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
                >
                  {tool.title}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {tool.description}
                </p>
              </div>
              {tool.secondaryHref && tool.secondaryLabel && (
                <Link
                  href={tool.secondaryHref}
                  className="w-fit text-xs font-medium text-[var(--primary)] hover:underline"
                >
                  {tool.secondaryLabel}
                </Link>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
