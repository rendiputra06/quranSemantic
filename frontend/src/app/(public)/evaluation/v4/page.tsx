import type { Metadata } from "next";
import { EvaluationV3V4Client } from "@/components/evaluation/EvaluationV3V4Client";

export const metadata: Metadata = {
  title: "Evaluasi Pencarian V4 (Terpadu) — QuranSemantic",
  description:
    "Evaluasi terpadu live + integrasi aturan baseline terverifikasi secara transparan dengan dukungan import CSV.",
};

export default function EvaluationV4Page() {
  return <EvaluationV3V4Client mode="v4" />;
}

