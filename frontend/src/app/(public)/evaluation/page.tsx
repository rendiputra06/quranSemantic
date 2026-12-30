import type { Metadata } from "next";
import { EvaluationV1Client } from "@/components/evaluation/EvaluationV1Client";

export const metadata: Metadata = {
  title: "Evaluasi Pencarian V1 (Dasar) — QuranSemantic",
  description:
    "Evaluasi metode pencarian Semantik (Word2Vec, FastText, GloVe) dan Multi-View dengan metrik Precision, Recall, F1, dan inspeksi TP/FP/FN.",
};

export default function EvaluationPage() {
  return <EvaluationV1Client />;
}
