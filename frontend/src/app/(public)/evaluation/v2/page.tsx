import type { Metadata } from "next";
import { EvaluationV3V4Client } from "@/components/evaluation/EvaluationV3V4Client";

export const metadata: Metadata = {
  title: "Evaluasi V2 (Multi-View) | QuranSemantic",
  description:
    "Atur bobot model, bandingkan strategi Multi-View (Weighted, Voting, Meta), grafik SVG, dan sapuan threshold.",
};

export default function EvaluationV2Page() {
  return <EvaluationV3V4Client mode="v2" />;
}
