import type { Metadata } from "next";
import { EvaluationV5Client } from "@/components/evaluation/EvaluationV5Client";

export const metadata: Metadata = {
  title: "Laboratorium Batch Evaluasi (V4) — QuranSemantic",
  description:
    "Eksperimen batch Multi-View multi-threshold hingga 10 kombinasi sekaligus dengan progres real-time, grafik tren, dan ekspor CSV/JSON.",
};

export default function EvaluationV4Page() {
  return <EvaluationV5Client />;
}
