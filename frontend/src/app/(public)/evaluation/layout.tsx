"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronRight,
  ClipboardCheck,
  FlaskConical,
  GitCompareArrows,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/evaluation",
    label: "V1 Lengkap",
    icon: ClipboardCheck,
    exact: true,
  },
  {
    href: "/evaluation/v2",
    label: "V2 Tanpa Ontologi",
    icon: SlidersHorizontal,
    exact: false,
  },
  {
    href: "/evaluation/v3",
    label: "V3 Ensemble",
    icon: GitCompareArrows,
    exact: false,
  },
  {
    href: "/evaluation/v4",
    label: "V4 Terpadu",
    icon: ShieldCheck,
    exact: false,
  },
  {
    href: "/evaluation/v5",
    label: "V5 Lab Batch",
    icon: FlaskConical,
    exact: false,
  },
];

export default function EvaluationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const activeTab =
    TABS.find((t) =>
      t.exact ? pathname === t.href : pathname.startsWith(t.href)
    ) || TABS[0];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-6">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-5 lg:flex-row lg:items-center">
        <nav
          aria-label="Breadcrumb"
          className="flex shrink-0 items-center gap-1.5 text-xs text-[var(--text-muted)]"
        >
          <Link href="/" className="hover:text-[var(--primary)]">
            Beranda
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span>Evaluasi</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-semibold text-[var(--text)]">
            {activeTab.label}
          </span>
        </nav>

        <div
          role="tablist"
          aria-label="Versi Evaluasi Pencarian"
          className="inline-flex flex-wrap gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xs"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.exact
              ? pathname === tab.href
              : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                role="tab"
                aria-selected={active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all sm:text-[13px]",
                  active
                    ? "bg-[var(--primary)] text-white shadow-xs"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {children}
    </div>
  );
}
