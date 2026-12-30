import type { Metadata } from "next";
import { EvaluationV3V4Client } from "@/components/evaluation/EvaluationV3V4Client";

export const metadata: Metadata = {
  title: "Evaluasi Pencarian V3 (Ensemble Lanjutan) — QuranSemantic",
  description:
    "Konfigurasi ensemble lanjutan dengan quick presets, perbandingan Weighted/Voting/Meta, grafik batang SVG, dan analisis sensitivitas threshold.",
};

export default function EvaluationV3Page() {
  return <EvaluationV3V4Client mode="v3" />;
}

