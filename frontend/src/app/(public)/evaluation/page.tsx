import type { Metadata } from "next";
import { EvaluationV1Client } from "@/components/evaluation/EvaluationV1Client";

export const metadata: Metadata = {
  title: "Evaluasi V1 (Dasar) | QuranSemantic",
  description:
    "Uji Precision, Recall, F1-Score, dan rincian TP/FP/FN pada Word2Vec, FastText, GloVe, dan Multi-View.",
};

export default function EvaluationPage() {
  return <EvaluationV1Client />;
}
