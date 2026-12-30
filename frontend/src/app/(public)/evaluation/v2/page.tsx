import type { Metadata } from "next";
import { EvaluationV1Client } from "@/components/evaluation/EvaluationV1Client";

export const metadata: Metadata = {
  title: "Evaluasi Pencarian V2 (Tanpa Ontologi) — QuranSemantic",
  description:
    "Evaluasi terfokus 5 metode inti (Leksikal FTS5, Word2Vec, FastText, GloVe, dan Ensemble) tanpa ekspansi ontologi.",
};

export default function EvaluationV2Page() {
  return <EvaluationV1Client variant="v2" />;
}

