"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/playground/indexing", label: "Lab Pengindeksan", exact: false },
  { href: "/playground/vector-explorer", label: "Vector Explorer", exact: false },
  { href: "/playground/model-inspector", label: "Model Inspector", exact: false },
];

export default function PlaygroundLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (pathname.startsWith("/playground/learn")) {
    return (
      <div className="mx-auto max-w-6xl px-4 pt-6 pb-12 sm:px-6">
        {children}
      </div>
    );
  }

  const activeTab =
    TABS.find((t) =>
      t.exact ? pathname === t.href : pathname.startsWith(t.href)
    ) || TABS[0];

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-12 sm:px-6">
      <div className="mb-6 flex flex-col justify-between gap-3 border-b border-[var(--border)] lg:flex-row lg:items-end">
        <nav
          aria-label="Breadcrumb"
          className="flex shrink-0 items-center gap-1.5 pb-2.5 text-xs text-[var(--text-muted)]"
        >
          <Link href="/" className="hover:text-[var(--primary)]">
            Beranda
          </Link>
          <span>/</span>
          <span>Playground</span>
          <span>/</span>
          <span className="font-medium text-[var(--text)]">
            {activeTab.label}
          </span>
        </nav>

        <div
          role="tablist"
          aria-label="Alat playground semantik"
          className="flex flex-wrap items-center gap-5 sm:gap-6"
        >
          {TABS.map((tab) => {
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
