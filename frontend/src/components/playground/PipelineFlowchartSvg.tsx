"use client";

import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, title: "1. Input & preprocessing", subtitle: "Lowercase · token · stopwords" },
  { id: 2, title: "2. Bobot token & embedding", subtitle: "Bobot kata · tetangga terdekat" },
  { id: 3, title: "3. Ruang vektor 2D (SVD)", subtitle: "Proyeksi kueri vs ayat" },
  { id: 4, title: "4. Similarity & fusion", subtitle: "Cosine · score / rank / concat" },
  { id: 5, title: "5. Peringkat ayat", subtitle: "Hasil terurut · tafsir Kemenag" },
  { id: 6, title: "6. Evaluasi P / R / F1", subtitle: "Confusion matrix · TP / FP / FN" },
];

export function PipelineFlowchartSvg({
  activeStep,
  hasData,
  onSelectStep,
}: {
  activeStep: number;
  hasData: boolean;
  onSelectStep: (step: number) => void;
}) {
  return (
    <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      {STEPS.map((step) => {
        const active = activeStep === step.id;
        const completed = hasData && step.id < activeStep;
        return (
          <button
            key={step.id}
            type="button"
            onClick={() => onSelectStep(step.id)}
            className={cn(
              "w-full border-l-2 px-4 py-3 text-left transition-colors cursor-pointer",
              active
                ? "border-l-[var(--primary)] bg-[var(--primary-soft)]/60"
                : completed
                  ? "border-l-emerald-400/70 hover:bg-[var(--surface-muted)]/60"
                  : "border-l-transparent hover:bg-[var(--surface-muted)]/60"
            )}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={cn(
                  "text-xs font-semibold",
                  active ? "text-[var(--primary)]" : "text-[var(--text)]"
                )}
              >
                {step.title}
              </span>
              {completed && (
                <span className="font-mono text-[10px] text-[var(--primary)]">
                  selesai
                </span>
              )}
            </div>
            <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
              {step.subtitle}
            </span>
          </button>
        );
      })}
    </div>
  );
}
