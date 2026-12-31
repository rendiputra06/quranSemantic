import type { Metadata } from "next";
import { PipelineSimulatorClient } from "@/components/playground/PipelineSimulatorClient";

export const metadata: Metadata = {
  title: "Pipeline Simulator | QuranSemantic",
  description:
    "Telusuri tahap preprocessing, pembobotan token, proyeksi 2D, fusi Multi-View, dan metrik P/R/F1.",
};

export default function PlaygroundPage() {
  return <PipelineSimulatorClient />;
}
