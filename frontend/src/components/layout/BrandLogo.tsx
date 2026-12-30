import { BookOpenText } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandLogo({
  className,
  showSubtitle = false,
}: {
  className?: string;
  showSubtitle?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-sm">
        <BookOpenText className="h-5 w-5" />
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-base font-bold tracking-tight text-[var(--text)]">
          Quran<span className="text-[var(--primary)]">Semantic</span>
        </span>
        {showSubtitle && (
          <span className="mt-1 text-[11px] font-medium text-[var(--text-muted)]">
            Pencarian Semantik &amp; Multi-View
          </span>
        )}
      </span>
    </span>
  );
}

