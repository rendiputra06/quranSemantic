"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Brain,
  ChevronDown,
  ClipboardCheck,
  Compass,
  FlaskConical,
  GitCompareArrows,
  Layers,
  LayoutDashboard,
  LogIn,
  Menu,
  Microscope,
  Scale,
  ShieldCheck,
  UserCircle,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { apiFetch } from "@/lib/api";
import type { UserPublic } from "@/lib/types/api";
import { cn } from "@/lib/utils";

const SEARCH_ITEMS = [
  {
    href: "/search/semantic",
    label: "Semantik",
    description: "Pencarian makna dengan Word2Vec, FastText, GloVe & Multi-View",
    icon: Brain,
  },
  {
    href: "/search/combination",
    label: "Kombinasi Model",
    description: "Bandingkan & gabungkan dua atau tiga model dengan bobot kustom",
    icon: Layers,
  },
];

const EVALUATION_ITEMS = [
  {
    href: "/evaluation",
    label: "Versi 1 (Dasar)",
    description: "Evaluasi Word2Vec, FastText, GloVe & Multi-View (TP/FP/FN)",
    icon: ClipboardCheck,
  },
  {
    href: "/evaluation/v2",
    label: "Versi 2 (Multi-View)",
    description: "Preset bobot, voting/meta, grafik & sensitivitas threshold",
    icon: GitCompareArrows,
  },
  {
    href: "/evaluation/v3",
    label: "Versi 3 (Terpadu)",
    description: "Evaluasi live + integrasi aturan baseline terverifikasi",
    icon: ShieldCheck,
  },
  {
    href: "/evaluation/v4",
    label: "Laboratorium Batch (V4)",
    description: "Eksperimen multi-threshold hingga 10 set + grafik tren",
    icon: FlaskConical,
  },
];

const PLAYGROUND_ITEMS = [
  {
    href: "/playground/learn",
    label: "Simulasi Embedding",
    description: "Panduan Word2Vec, FastText, GloVe & bedah hitung Cosine/MVSR",
    icon: BookOpen,
  },
  {
    href: "/playground/indexing",
    label: "Lab Pengindeksan",
    description: "Langkah teks mentah hingga vektor .npz (114 surah)",
    icon: Microscope,
  },
  {
    href: "/playground/vector-explorer",
    label: "Vector Explorer",
    description: "Jelajahi 6.236 vektor ayat & inspeksi dot product",
    icon: Compass,
  },
  {
    href: "/playground/model-inspector",
    label: "Model Inspector",
    description: "Bandingkan vektor kata, kata serupa & heatmap dua model",
    icon: Scale,
  },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const [user, setUser] = useState<UserPublic | null>(null);
  const [openMenu, setOpenMenu] = useState<
    "search" | "evaluation" | "playground" | null
  >(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<UserPublic>("/auth/me")
      .then((res) => {
        if (active) setUser(res.data);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [pathname]);

  const isSearchActive = pathname.startsWith("/search");
  const isEvaluationActive = pathname.startsWith("/evaluation");
  const isPlaygroundActive = pathname.startsWith("/playground");

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0">
          <BrandLogo />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-6 md:flex" ref={navRef}>
          <Link
            href="/"
            className={cn(
              "text-sm font-medium transition-colors",
              pathname === "/"
                ? "text-[var(--primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            Beranda
          </Link>

          {/* Pencarian Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) => (prev === "search" ? null : "search"))
              }
              aria-expanded={openMenu === "search"}
              aria-haspopup="menu"
              className={cn(
                "inline-flex items-center gap-1.5 text-sm font-medium transition-colors cursor-pointer",
                isSearchActive
                  ? "text-[var(--primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              Pencarian
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-150",
                  openMenu === "search" && "rotate-180"
                )}
              />
            </button>

            {openMenu === "search" && (
              <div
                role="menu"
                className="absolute top-full left-1/2 mt-3 w-80 -translate-x-1/2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl"
              >
                {SEARCH_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      className={cn(
                        "flex items-start gap-3 rounded-xl p-3 transition-colors",
                        active
                          ? "bg-[var(--primary-soft)]"
                          : "hover:bg-[var(--surface-muted)]"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          active
                            ? "bg-[var(--primary)] text-white"
                            : "bg-[var(--surface-muted)] text-[var(--primary)]"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            "block text-sm font-semibold",
                            active
                              ? "text-[var(--primary)]"
                              : "text-[var(--text)]"
                          )}
                        >
                          {item.label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
                          {item.description}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Evaluasi Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) =>
                  prev === "evaluation" ? null : "evaluation"
                )
              }
              aria-expanded={openMenu === "evaluation"}
              aria-haspopup="menu"
              className={cn(
                "inline-flex items-center gap-1.5 text-sm font-medium transition-colors cursor-pointer",
                isEvaluationActive
                  ? "text-[var(--primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              Evaluasi
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-150",
                  openMenu === "evaluation" && "rotate-180"
                )}
              />
            </button>

            {openMenu === "evaluation" && (
              <div
                role="menu"
                className="absolute top-full left-1/2 mt-3 w-80 -translate-x-1/2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl"
              >
                {EVALUATION_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      className={cn(
                        "flex items-start gap-3 rounded-xl p-3 transition-colors",
                        active
                          ? "bg-[var(--primary-soft)]"
                          : "hover:bg-[var(--surface-muted)]"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          active
                            ? "bg-[var(--primary)] text-white"
                            : "bg-[var(--surface-muted)] text-[var(--primary)]"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            "block text-sm font-semibold",
                            active
                              ? "text-[var(--primary)]"
                              : "text-[var(--text)]"
                          )}
                        >
                          {item.label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
                          {item.description}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Playground Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((prev) =>
                  prev === "playground" ? null : "playground"
                )
              }
              aria-expanded={openMenu === "playground"}
              aria-haspopup="menu"
              className={cn(
                "inline-flex items-center gap-1.5 text-sm font-medium transition-colors cursor-pointer",
                isPlaygroundActive
                  ? "text-[var(--primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              Playground
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-150",
                  openMenu === "playground" && "rotate-180"
                )}
              />
            </button>

            {openMenu === "playground" && (
              <div
                role="menu"
                className="absolute top-full left-1/2 mt-3 w-80 -translate-x-1/2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl"
              >
                {PLAYGROUND_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      className={cn(
                        "flex items-start gap-3 rounded-xl p-3 transition-colors",
                        active
                          ? "bg-[var(--primary-soft)]"
                          : "hover:bg-[var(--surface-muted)]"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          active
                            ? "bg-[var(--primary)] text-white"
                            : "bg-[var(--surface-muted)] text-[var(--primary)]"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            "block text-sm font-semibold",
                            active
                              ? "text-[var(--primary)]"
                              : "text-[var(--text)]"
                          )}
                        >
                          {item.label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
                          {item.description}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user && user.role === "admin" ? (
            <Link
              href="/admin"
              className="hidden h-9 items-center gap-2 rounded-xl bg-[var(--primary)] px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[var(--primary-hover)] sm:inline-flex"
            >
              <LayoutDashboard className="h-4 w-4" />
              Dashboard Admin
            </Link>
          ) : user ? (
            <Link
              href="/profile"
              className="hidden h-9 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)] sm:inline-flex"
            >
              <UserCircle className="h-4 w-4 text-[var(--primary)]" />
              Profil
            </Link>
          ) : (
            <Link
              href="/login"
              className="hidden h-9 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)] sm:inline-flex"
            >
              <LogIn className="h-4 w-4 text-[var(--primary)]" />
              Masuk Admin
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-muted)] md:hidden cursor-pointer"
            aria-label={mobileOpen ? "Tutup menu" : "Buka menu"}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 md:hidden">
          <div className="space-y-1">
            <Link
              href="/"
              className={cn(
                "block rounded-xl px-3 py-2 text-sm font-medium",
                pathname === "/"
                  ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                  : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
              )}
            >
              Beranda
            </Link>

            <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Pencarian
            </p>
            {SEARCH_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium",
                    active
                      ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Evaluasi
            </p>
            {EVALUATION_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium",
                    active
                      ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Playground
            </p>
            {PLAYGROUND_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium",
                    active
                      ? "bg-[var(--primary-soft)] text-[var(--primary)]"
                      : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            <div className="my-2 border-t border-[var(--border)]" />
            {user && user.role === "admin" ? (
              <Link
                href="/admin"
                className="flex items-center gap-2 rounded-xl bg-[var(--primary)] px-3 py-2.5 text-sm font-medium text-white"
              >
                <LayoutDashboard className="h-4 w-4" />
                Dashboard Admin
              </Link>
            ) : user ? (
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm font-medium text-[var(--text)]"
              >
                <UserCircle className="h-4 w-4 text-[var(--primary)]" />
                Profil
              </Link>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm font-medium text-[var(--text)]"
              >
                <LogIn className="h-4 w-4 text-[var(--primary)]" />
                Masuk Admin
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
