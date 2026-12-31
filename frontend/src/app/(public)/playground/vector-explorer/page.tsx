import type { Metadata } from "next";
import { VectorExplorerClient } from "@/components/playground/VectorExplorerClient";

export const metadata: Metadata = {
  title: "Vector Explorer | QuranSemantic",
  description:
    "Jelajahi vektor 6.236 ayat, urutkan dengan kata kueri, dan periksa dot product per dimensi.",
};

export default function VectorExplorerPage() {
  return <VectorExplorerClient />;
}
