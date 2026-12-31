"use client";

import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, title: "1. Input & preprocessing", subtitle: "Bersihkan teks · buang kata umum" },
  { id: 2, title: "2. Bobot kata & makna", subtitle: "Ubah kata jadi angka · tetangga kata" },
  { id: 3, title: "3. Peta kedekatan 2D", subtitle: "Proyeksi kueri vs ayat (SVD)" },
  { id: 4, title: "4. Skor & penggabungan", subtitle: "Hitung skor 0-1 · gabung model" },
  { id: 5, title: "5. Peringkat ayat", subtitle: "Ayat terurut di atas batas skor" },
  { id: 6, title: "6. Evaluasi hasil", subtitle: "Bandingkan dengan kunci jawaban" },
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
