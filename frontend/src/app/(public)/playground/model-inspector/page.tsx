import type { Metadata } from "next";
import { ModelInspectorClient } from "@/components/playground/ModelInspectorClient";

export const metadata: Metadata = {
  title: "Model Inspector | QuranSemantic",
  description:
    "Bandingkan representasi vektor kata, kata serupa, dan heatmap antar model semantik secara berdampingan.",
};

export default function ModelInspectorPage() {
  return <ModelInspectorClient />;
}

