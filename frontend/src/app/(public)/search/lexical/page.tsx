import { Suspense } from "react";
import { LexicalSearchClient } from "@/components/search/LexicalSearchClient";
import { Skeleton } from "@/components/ui/Skeleton";

export default function LexicalSearchPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-64 w-full rounded-3xl" />
          <Skeleton className="h-32 w-full" />
        </div>
      }
    >
      <LexicalSearchClient basePath="/search/lexical" compactHero />
    </Suspense>
  );
}

