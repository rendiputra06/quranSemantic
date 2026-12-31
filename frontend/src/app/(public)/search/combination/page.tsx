import type { Metadata } from "next";
import { Suspense } from "react";
import { CombinationSearchClient } from "@/components/search/CombinationSearchClient";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Kombinasi Model | QuranSemantic",
  description:
    "Gabungkan skor dua atau tiga model embedding dengan bobot kustom dan filter irisan ayat.",
};

export default function CombinationSearchPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      }
    >
      <CombinationSearchClient />
    </Suspense>
  );
}
