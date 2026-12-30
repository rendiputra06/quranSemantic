"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookMarked,
  Cpu,
  FlaskConical,
  LayoutDashboard,
  Library,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

const activeNavItems = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  {
    href: "/admin/search-settings",
    label: "Pengaturan Pencarian",
    icon: SlidersHorizontal,
    exact: false,
  },
  {
    href: "/admin/models",
    label: "Manajemen Model",
    icon: Cpu,
    exact: false,
  },
  {
    href: "/evaluation",
    label: "Evaluation Studio",
    icon: FlaskConical,
    exact: false,
  },
  { href: "/admin/users", label: "Manajemen User", icon: Users, exact: false },
  {
    href: "/admin/audit",
    label: "Audit Keamanan",
    icon: ShieldCheck,
    exact: false,
  },
];

const upcomingNavItems = [
  { label: "Indeks Al-Quran", icon: BookMarked },
  { label: "Tesaurus", icon: Library },
];

export function AdminSidebar({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-[var(--border)] bg-[var(--surface)]">
      <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-5">
        <Link href="/admin" onClick={onClose}>
          <BrandLogo showSubtitle />
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] lg:hidden cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5">
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Utama
        </p>
        <nav className="space-y-1">
          {activeNavItems.map((item) => {
            const isActive = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="my-5 border-t border-[var(--border)]" />

        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Tahap Berikutnya
        </p>
        <div className="space-y-1">
          {upcomingNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex cursor-not-allowed items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm text-[var(--text-muted)] opacity-60"
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                <Badge variant="slate" className="text-[10px]">
                  Segera
                </Badge>
              </div>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[var(--border)] px-5 py-4 text-xs text-[var(--text-muted)]">
        <p className="font-medium text-[var(--text)]">Keamanan Aktif</p>
        <p className="mt-0.5">Cookie JWT HttpOnly · CSRF · Audit Trail</p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onClose}
          />
          <aside className="relative z-10 w-64 max-w-[80vw]">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}

