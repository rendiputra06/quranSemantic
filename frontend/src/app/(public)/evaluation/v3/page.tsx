import type { Metadata } from "next";
import { EvaluationV3V4Client } from "@/components/evaluation/EvaluationV3V4Client";

export const metadata: Metadata = {
  title: "Evaluasi V3 (Terpadu) | QuranSemantic",
  description:
    "Evaluasi live dengan integrasi aturan baseline per kombinasi topik dan threshold.",
};

export default function EvaluationV3Page() {
  return <EvaluationV3V4Client mode="v3" />;
}
