import type { Metadata } from "next";
import { EvaluationV1Client } from "@/components/evaluation/EvaluationV1Client";

export const metadata: Metadata = {
  title: "Evaluasi Pencarian (V1) — QuranSemantic",
  description:
    "Evaluasi lengkap metode pencarian Leksikal, Semantik, Ensemble, dan Semantik + Ontologi dengan metrik Precision, Recall, F1, dan inspeksi TP/FP/FN.",
};

export default function EvaluationPage() {
  return <EvaluationV1Client />;
}

