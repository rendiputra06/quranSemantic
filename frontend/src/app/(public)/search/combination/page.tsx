import { Suspense } from "react";
import { CombinationSearchClient } from "@/components/search/CombinationSearchClient";
import { Skeleton } from "@/components/ui/Skeleton";

export default function CombinationSearchPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-64 w-full rounded-3xl" />
          <Skeleton className="h-32 w-full" />
        </div>
      }
    >
      <CombinationSearchClient />
    </Suspense>
  );
}

