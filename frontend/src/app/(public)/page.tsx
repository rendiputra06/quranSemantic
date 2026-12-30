import { Suspense } from "react";
import { LexicalSearchClient } from "@/components/search/LexicalSearchClient";
import { Skeleton } from "@/components/ui/Skeleton";

export default function LandingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-10 sm:px-6">
          <Skeleton className="h-72 w-full rounded-3xl" />
          <Skeleton className="h-32 w-full" />
        </div>
      }
    >
      <LexicalSearchClient />
    </Suspense>
  );
}

