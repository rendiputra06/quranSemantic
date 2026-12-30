import type { Metadata } from "next";
import { EvaluationV5Client } from "@/components/evaluation/EvaluationV5Client";

export const metadata: Metadata = {
  title: "Laboratorium Batch Evaluasi (V5) — QuranSemantic",
  description:
    "Eksperimen batch ensemble multi-threshold hingga 10 kombinasi sekaligus dengan progres real-time, grafik tren, dan ekspor CSV/JSON.",
};

export default function EvaluationV5Page() {
  return <EvaluationV5Client />;
}

