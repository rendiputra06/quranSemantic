"use client";

import { cn } from "@/lib/utils";

export function SubStepBlock({
  code,
  title,
  description,
  isLast,
  children,
}: {
  code: string;
  title: string;
  description?: string;
  isLast?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 sm:gap-4">
      {/* Left Timeline Rail */}
      <div className="flex w-9 shrink-0 flex-col items-center sm:w-10">
        <span className="z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] font-mono text-[11px] font-bold text-white ring-4 ring-[var(--primary-soft)]/70 sm:h-9 sm:w-9 sm:text-xs">
          {code}
        </span>

        {!isLast && (
          <div
            className="flex flex-1 flex-col items-center pt-1 pb-0.5"
            aria-hidden="true"
          >
            <div className="w-0.5 flex-1 bg-emerald-500/45" />
            <svg
              width="12"
              height="8"
              viewBox="0 0 12 8"
              className="-mt-0.5 shrink-0 text-emerald-500/75"
            >
              <polygon points="0,0 12,0 6,8" fill="currentColor" />
            </svg>
          </div>
        )}
      </div>

      {/* Right Timeline Content */}
      <div className={cn("min-w-0 flex-1", !isLast && "pb-4")}>
        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="border-b border-[var(--border)] pb-2.5">
            <h3 className="text-xs font-bold text-[var(--text)] sm:text-sm">
              {title}
            </h3>
            {description && (
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                {description}
              </p>
            )}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
