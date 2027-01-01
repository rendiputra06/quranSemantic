"use client";

import { cn } from "@/lib/utils";

const STAGES = [
  {
    id: 1,
    title: "Pelatihan Model",
    subtitle: "Cara komputer belajar vektor kata",
  },
  {
    id: 2,
    title: "Preprocessing Teks",
    subtitle: "Bersihkan teks & buang stopword",
  },
  {
    id: 3,
    title: "Pembentukan Vektor",
    subtitle: "Vektor kata → Mean Pooling → L2 Norm",
  },
  {
    id: 4,
    title: "Cosine Similarity",
    subtitle: "Ukur kemiripan per model (W2V, FT, GloVe)",
    isCoreConcept: true,
  },
  {
    id: 5,
    title: "MVSR Aggregation",
    subtitle: "Gabungkan skor 3 model jadi 1",
    isCoreConcept: true,
  },
  {
    id: 6,
    title: "Threshold",
    subtitle: "Ambang batas Relevan / Gugur",
    isCoreConcept: true,
  },
  {
    id: 7,
    title: "Evaluasi Akhir",
    subtitle: "TP, FP, FN → Precision, Recall, F1",
  },
];

export function LearningFlowchartSvg({
  activeStep,
  onSelectStep,
  stepBadges,
}: {
  activeStep: number;
  onSelectStep: (step: number) => void;
  stepBadges?: Partial<Record<number, string>>;
}) {
  return (
    <div
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
      role="navigation"
      aria-label="Alur pembelajaran Word Embedding dan MVSR"
    >
      <p className="mb-3 px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        Flowchart 7 Tahap (Klik untuk Detail)
      </p>

      <div className="flex flex-col">
        {STAGES.map((stage, idx) => {
          const isActive = activeStep === stage.id;
          const isDone = stage.id < activeStep;
          const badge = stepBadges?.[stage.id];
          return (
            <div key={stage.id} className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => onSelectStep(stage.id)}
                aria-current={isActive ? "step" : undefined}
                className={cn(
                  "w-full rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer",
                  isActive
                    ? "border-[var(--primary)] bg-[var(--primary-soft)]/70 shadow-xs"
                    : isDone
                      ? "border-emerald-500/35 bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60"
                      : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/60"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                        isActive
                          ? "bg-[var(--primary)] text-white"
                          : isDone
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                      )}
                    >
                      {stage.id}
                    </span>
                    <span
                      className={cn(
                        "truncate text-xs font-semibold",
                        isActive
                          ? "text-[var(--primary)]"
                          : "text-[var(--text)]"
                      )}
                    >
                      {stage.title}
                    </span>
                    {"isCoreConcept" in stage && stage.isCoreConcept && (
                      <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        Inti
                      </span>
                    )}
                  </div>
                  {badge && (
                    <span className="shrink-0 rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--primary)]">
                      {badge}
                    </span>
                  )}
                </div>
                <p className="mt-1 pl-8 text-[11px] leading-snug text-[var(--text-muted)]">
                  {stage.subtitle}
                </p>
              </button>

              {idx < STAGES.length - 1 && (
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 18 18"
                  aria-hidden="true"
                  className={cn(
                    "my-0.5 shrink-0",
                    isDone
                      ? "text-emerald-500"
                      : "text-[var(--border)]"
                  )}
                >
                  <line
                    x1="9"
                    y1="0"
                    x2="9"
                    y2="13"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <polygon points="5,11 13,11 9,17" fill="currentColor" />
                </svg>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
