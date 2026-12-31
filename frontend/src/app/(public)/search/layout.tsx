"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/search/semantic", label: "Semantik" },
  { href: "/search/combination", label: "Kombinasi Model" },
];

export default function SearchWorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const activeTab = TABS.find((t) => pathname.startsWith(t.href)) || TABS[0];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-12 sm:px-6">
      <div className="mb-6 flex flex-col justify-between gap-3 border-b border-[var(--border)] sm:flex-row sm:items-end">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 pb-2.5 text-xs text-[var(--text-muted)]"
        >
          <Link href="/" className="hover:text-[var(--primary)]">
            Beranda
          </Link>
          <span>/</span>
          <span>Pencarian</span>
          <span>/</span>
          <span className="font-medium text-[var(--text)]">
            {activeTab.label}
          </span>
        </nav>

        <div
          role="tablist"
          aria-label="Mode pencarian Al-Quran"
          className="flex items-center gap-6"
        >
          {TABS.map((tab) => {
            const active = pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                role="tab"
                aria-selected={active}
                className={cn(
                  "-mb-px border-b-2 pb-2.5 text-sm font-semibold transition-colors",
                  active
                    ? "border-[var(--primary)] text-[var(--primary)]"
                    : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>

      {children}
    </div>
  );
}
