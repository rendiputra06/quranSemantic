"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  Brain,
  ClipboardCheck,
  FlaskConical,
  Scale,
  Search,
} from "lucide-react";
import { CosineGeometryLab } from "@/components/landing/CosineGeometryLab";
import { EmbeddingModelsExplorer } from "@/components/landing/EmbeddingModelsExplorer";
import { MultiViewFusionLab } from "@/components/landing/MultiViewFusionLab";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { apiFetch } from "@/lib/api";
import type { SemanticModelInfo } from "@/lib/types/api";
import { formatNumber } from "@/lib/utils";

const QUICK_NAV = [
  { href: "#word-embedding", label: "Word Embedding & Cosine" },
  { href: "#arsitektur-model", label: "Word2Vec, FastText & GloVe" },
  { href: "#multiview-embedding", label: "Multi-View Fusion" },
  { href: "#eksplorasi-riset", label: "Eksplorasi & Evaluasi" },
];

const RESEARCH_HUB_CARDS = [
  {
    href: "/search/semantic",
    secondaryHref: "/search/combination",
    secondaryLabel: "Kombinasi Model",
    icon: Brain,
    title: "Pencarian Semantik & Kombinasi",
    description:
      "Cari ayat Al-Quran berdasarkan makna dengan Word2Vec, FastText, GloVe, maupun Multi-View dengan bobot kustom.",
  },
  {
    href: "/playground/model-inspector",
    icon: Scale,
    title: "Model Inspector & Heatmap",
    description:
      "Bandingkan representasi vektor kata, statistik distribusi, irisan Jaccard, dan heatmap SVG dua model berdampingan.",
  },
  {
    href: "/playground",
    secondaryHref: "/playground/vector-explorer",
    secondaryLabel: "Vector Explorer",
    icon: FlaskConical,
    title: "Playground & Visualisasi",
    description:
      "Simulasikan pipeline preprocessing hingga proyeksi PCA 2D, lab pengindeksan surah, dan inspeksi dot product 6.236 ayat.",
  },
  {
    href: "/evaluation",
    secondaryHref: "/evaluation/v4",
    secondaryLabel: "Batch Lab V4",
    icon: ClipboardCheck,
    title: "Suite Evaluasi IR (V1–V4)",
    description:
      "Uji Precision, Recall, F1, TP/FP/FN, sensitivitas threshold desimal, serta eksperimen batch lintas konfigurasi Multi-View.",
  },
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

  return (
    <div className="mx-auto max-w-6xl space-y-16 px-4 pt-8 pb-16 sm:px-6">
      {/* Hero Section */}
      <section className="geometric-pattern relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 shadow-sm sm:px-10 sm:py-14">
        <div className="mx-auto max-w-4xl space-y-6 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--primary)]/25 bg-[var(--primary-soft)] px-3.5 py-1 text-xs font-semibold text-[var(--primary)]">
            <BookOpenCheck className="h-3.5 w-3.5" />
            Platform Riset Semantik Al-Quran · Multi-View Embedding
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-5xl">
            Memahami{" "}
            <span className="text-[var(--primary)]">Word Embedding</span> &amp;{" "}
            <span className="text-teal-600 dark:text-teal-400">
              Multi-View Embedding
            </span>{" "}
            Secara Matematis &amp; Interaktif
          </h1>

          <p className="mx-auto max-w-2xl text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
            Pelajari bagaimana teks terjemahan 6.236 ayat Al-Quran diubah menjadi
            vektor semantik padat menggunakan <strong>Word2Vec</strong>,{" "}
            <strong>FastText</strong>, dan <strong>GloVe</strong>, lalu digabungkan
            melalui formulasi <strong>Multi-View Embedding</strong> untuk pencarian
            makna yang lebih akurat.
          </p>

          {/* CTA Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/search/semantic"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--primary-hover)]"
            >
              <Search className="h-4 w-4" />
              Mulai Pencarian Semantik
            </Link>
            <Link
              href="/playground/model-inspector"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              <Scale className="h-4 w-4 text-[var(--primary)]" />
              Buka Model Inspector
            </Link>
            <Link
              href="/playground"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)]"
            >
              <FlaskConical className="h-4 w-4 text-[var(--primary)]" />
              Coba Playground
            </Link>
          </div>

          {/* Live Model Architecture Strip */}
          <div className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            {baseModels.length > 0 ? (
              <>
                {baseModels.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/85 p-3.5 text-left backdrop-blur-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--text)]">
                        {m.name.split(" (")[0]}
                      </span>
                      <Badge variant={m.ready ? "emerald" : "amber"}>
                        {m.ready ? "Siap" : "Belum"}
                      </Badge>
                    </div>
                    <p className="mt-1.5 font-mono text-lg font-bold text-[var(--primary)]">
                      {m.ready ? `${m.dimension}D` : "—"}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {formatNumber(m.vocab_size)} kosakata ·{" "}
                      {m.source === "pretrained" ? "Pretrained" : "Corpus SVD"}
                    </p>
                  </div>
                ))}
                <div className="rounded-2xl border border-[var(--primary)]/35 bg-[var(--primary-soft)]/50 p-3.5 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text)]">
                      Multi-View
                    </span>
                    <Badge variant={multiviewModel?.ready ? "emerald" : "slate"}>
                      {multiviewModel?.ready ? "3 View" : "Parsial"}
                    </Badge>
                  </div>
                  <p className="mt-1.5 font-mono text-lg font-bold text-[var(--primary)]">
                    {totalConcatDim > 0 ? `${totalConcatDim}D` : "—"}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Concat / Score &amp; Rank Fusion
                  </p>
                </div>
              </>
            ) : (
              <>
                <StaticModelPill label="Word2Vec" dim="200D" sub="Konteks Lokal" />
                <StaticModelPill label="FastText" dim="100D" sub="Sub-kata N-gram" />
                <StaticModelPill label="GloVe" dim="100D" sub="Co-occurrence Global" />
                <StaticModelPill label="Multi-View" dim="400D" sub="Fusi 3 Ruang Vektor" highlight />
              </>
            )}
          </div>
        </div>
      </section>

      {/* Section Quick Jump Pills */}
      <nav
        aria-label="Navigasi Bagian Materi"
        className="flex flex-wrap items-center justify-center gap-2"
      >
        {QUICK_NAV.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-xs font-semibold text-[var(--text-muted)] shadow-xs transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
          >
            {item.label}
          </a>
        ))}
      </nav>

      {/* Section 1: Cosine Geometry Lab */}
      <CosineGeometryLab />

      {/* Section 2: Word Embedding Models Explorer */}
      <EmbeddingModelsExplorer />

      {/* Section 3: Multi-View Fusion Lab */}
      <MultiViewFusionLab />

      {/* Section 4: Research Exploration Hub */}
      <section id="eksplorasi-riset" className="scroll-mt-24 space-y-6">
        <div className="space-y-2 text-center">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
            Eksplorasi &amp; Validasi Penelitian
          </h2>
          <p className="mx-auto max-w-2xl text-sm text-[var(--text-muted)]">
            Lanjutkan dari konsep dan rumus ke pengujian nyata menggunakan seluruh
            perangkat pencarian, inspeksi, simulasi, dan evaluasi pada platform ini.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {RESEARCH_HUB_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Card
                key={card.href}
                className="group transition-all hover:border-[var(--primary)]/60 hover:shadow-md"
              >
                <CardContent className="flex h-full flex-col justify-between gap-4 pt-5">
                  <div className="space-y-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-bold text-[var(--text)]">
                      {card.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      {card.description}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold">
                    <Link
                      href={card.href}
                      className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
                    >
                      Buka Halaman <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    {card.secondaryHref && card.secondaryLabel && (
                      <Link
                        href={card.secondaryHref}
                        className="text-[var(--text-muted)] hover:text-[var(--primary)] hover:underline"
                      >
                        {card.secondaryLabel}
                      </Link>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function StaticModelPill({
  label,
  dim,
  sub,
  highlight,
}: {
  label: string;
  dim: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={
        highlight
          ? "rounded-2xl border border-[var(--primary)]/35 bg-[var(--primary-soft)]/50 p-3.5 text-left"
          : "rounded-2xl border border-[var(--border)] bg-[var(--bg)]/85 p-3.5 text-left"
      }
    >
      <span className="text-xs font-bold text-[var(--text)]">{label}</span>
      <p className="mt-1.5 font-mono text-lg font-bold text-[var(--primary)]">
        {dim}
      </p>
      <p className="text-[11px] text-[var(--text-muted)]">{sub}</p>
    </div>
  );
}

