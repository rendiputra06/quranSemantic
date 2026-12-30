"use client";

import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, title: "1. Input & Preprocessing", subtitle: "Lowercase · Token · Stopwords" },
  { id: 2, title: "2. Token Weight & Embedding", subtitle: "Bobot kata · Tetangga terdekat" },
  { id: 3, title: "3. Ruang Vektor 2D (SVD)", subtitle: "Proyeksi kueri vs ayat" },
  { id: 4, title: "4. Similarity & Fusion", subtitle: "Cosine · Score / Rank / Concat" },
  { id: 5, title: "5. Peringkat Ayat", subtitle: "Hasil terurut + Tafsir Kemenag" },
  { id: 6, title: "6. Evaluasi P / R / F1", subtitle: "Confusion matrix real-time" },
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
    <div className="space-y-2">
      {STEPS.map((step, idx) => {
        const active = activeStep === step.id;
        const completed = hasData && step.id < activeStep;
        return (
          <div key={step.id} className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => onSelectStep(step.id)}
              className={cn(
                "w-full rounded-xl border px-4 py-3 text-left transition-all cursor-pointer",
                active
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] shadow-xs"
                  : completed
                    ? "border-emerald-200 bg-[var(--surface)] hover:border-[var(--primary)] dark:border-emerald-800/60"
                    : "border-[var(--border)] bg-[var(--bg)] hover:border-emerald-300"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-xs font-semibold",
                    active ? "text-[var(--primary)]" : "text-[var(--text)]"
                  )}
                >
                  {step.title}
                </span>
                {active && (
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--primary)] animate-pulse" />
                )}
              </div>
              <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                {step.subtitle}
              </span>
            </button>
            {idx < STEPS.length - 1 && (
              <div
                className={cn(
                  "h-3 w-0.5 transition-colors",
                  hasData && step.id < activeStep
                    ? "bg-[var(--primary)]"
                    : "bg-[var(--border)]"
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

