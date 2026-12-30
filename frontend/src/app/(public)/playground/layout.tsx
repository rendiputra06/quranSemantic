"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronRight,
  Compass,
  FlaskConical,
  Microscope,
  Scale,
} from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/playground",
    label: "Pipeline Simulator",
    icon: FlaskConical,
    exact: true,
  },
  {
    href: "/playground/indexing",
    label: "Lab Pengindeksan",
    icon: Microscope,
    exact: false,
  },
  {
    href: "/playground/vector-explorer",
    label: "Vector Explorer",
    icon: Compass,
    exact: false,
  },
  {
    href: "/playground/model-inspector",
    label: "Model Inspector",
    icon: Scale,
    exact: false,
  },
];

export default function PlaygroundLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const activeTab =
    TABS.find((t) => (t.exact ? pathname === t.href : pathname.startsWith(t.href))) ||
    TABS[0];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-6">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-center">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]"
        >
          <Link href="/" className="hover:text-[var(--primary)]">
            Beranda
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span>Playground</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-semibold text-[var(--text)]">
            {activeTab.label}
          </span>
        </nav>

        <div
          role="tablist"
          aria-label="Alat Playground Semantik"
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
                  "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all sm:text-sm",
                  active
                    ? "bg-[var(--primary)] text-white shadow-xs"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                )}
              >
                <Icon className="h-4 w-4" />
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

