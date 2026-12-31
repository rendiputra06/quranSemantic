import type { Metadata } from "next";
import { EvaluationV5Client } from "@/components/evaluation/EvaluationV5Client";

export const metadata: Metadata = {
  title: "Evaluasi V4 (Batch) | QuranSemantic",
  description:
    "Uji hingga 10 set threshold Word2Vec, FastText, dan GloVe secara berurutan dengan grafik tren dan ekspor CSV/JSON.",
};

export default function EvaluationV4Page() {
  return <EvaluationV5Client />;
}
