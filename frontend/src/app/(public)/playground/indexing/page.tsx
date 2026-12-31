import type { Metadata } from "next";
import { IndexingLabClient } from "@/components/playground/IndexingLabClient";

export const metadata: Metadata = {
  title: "Lab Pengindeksan | QuranSemantic",
  description:
    "Telusuri tahapan preprocessing hingga vektor L2 per ayat di seluruh 114 surah.",
};

export default function IndexingLabPage() {
  return <IndexingLabClient />;
}
