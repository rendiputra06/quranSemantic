import type { Metadata } from "next";
import { LearningLabClient } from "@/components/playground/LearningLabClient";

export const metadata: Metadata = {
  title: "Simulasi Embedding | QuranSemantic",
  description:
    "Panduan interaktif Word2Vec, FastText, GloVe, serta bedah perhitungan numerik Cosine Similarity, MVSR Aggregation, dan Threshold.",
};

export default function LearnEmbeddingPage() {
  return <LearningLabClient />;
}
