import type { Metadata } from "next";
import { Suspense } from "react";
import { SemanticSearchClient } from "@/components/search/SemanticSearchClient";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Pencarian Semantik | QuranSemantic",
  description:
    "Cari ayat Al-Quran berdasarkan kemiripan makna dengan Word2Vec, FastText, GloVe, dan Multi-View.",
};

export default function SemanticSearchPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      }
    >
      <SemanticSearchClient />
    </Suspense>
  );
}
