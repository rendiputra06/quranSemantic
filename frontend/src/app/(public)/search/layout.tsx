"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brain, ChevronRight, Layers, Search } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  {
    href: "/search/lexical",
    label: "Leksikal",
    icon: Search,
  },
  {
    href: "/search/semantic",
    label: "Semantik",
    icon: Brain,
  },
  {
    href: "/search/combination",
    label: "Kombinasi Model",
    icon: Layers,
  },
];

export default function SearchWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const activeTab = TABS.find((t) => pathname.startsWith(t.href)) || TABS[0];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-10 sm:px-6">
      {/* Breadcrumb & Unified Mode Switcher */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-center">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]"
        >
          <Link href="/" className="hover:text-[var(--primary)]">
            Beranda
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span>Pencarian</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-semibold text-[var(--text)]">
            {activeTab.label}
          </span>
        </nav>

        <div
          role="tablist"
          aria-label="Mode pencarian Al-Quran"
          className="inline-flex flex-wrap gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xs"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = pathname.startsWith(tab.href);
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

