"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Cpu,
  Database,
  ExternalLink,
  Filter,
  FlaskConical,
  LayoutDashboard,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { cn } from "@/lib/utils";

const adminNavItems = [
  { href: "/admin", label: "Ringkasan", icon: LayoutDashboard, exact: true },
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
    href: "/admin/stopwords",
    label: "Manajemen Stopwords",
    icon: Filter,
    exact: false,
  },
  {
    href: "/admin/evaluation-dataset",
    label: "Dataset Evaluasi",
    icon: Database,
    exact: false,
  },
  {
    href: "/admin/analytics",
    label: "Analitik & OOV",
    icon: BarChart3,
    exact: false,
  },
  {
    href: "/admin/users",
    label: "Manajemen Pengguna",
    icon: Users,
    exact: false,
  },
  {
    href: "/admin/audit",
    label: "Audit Keamanan",
    icon: ShieldCheck,
    exact: false,
  },
  {
    href: "/admin/profile",
    label: "Profil Saya",
    icon: UserCog,
    exact: false,
  },
];

const publicLinks = [
  { href: "/evaluation", label: "Evaluasi (V1-V4)", icon: FlaskConical },
  { href: "/", label: "Beranda", icon: ExternalLink },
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
        <p className="mb-2 px-3 text-[11px] font-medium text-[var(--text-muted)]">
          Admin
        </p>
        <nav className="space-y-0.5">
          {adminNavItems.map((item) => {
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
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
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

        <p className="mb-2 px-3 text-[11px] font-medium text-[var(--text-muted)]">
          Situs publik
        </p>
        <nav className="space-y-0.5">
          {publicLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-60 shrink-0 lg:block">{sidebarContent}</aside>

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
          <aside className="relative z-10 w-60 max-w-[80vw]">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
