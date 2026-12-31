"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import type { UserPublic } from "@/lib/types/api";

const pageTitles: Record<string, string> = {
  "/admin": "Ringkasan",
  "/admin/search-settings": "Pengaturan Pencarian",
  "/admin/models": "Manajemen Model",
  "/admin/stopwords": "Manajemen Stopwords",
  "/admin/evaluation-dataset": "Dataset Evaluasi & Benchmark",
  "/admin/analytics": "Analitik & Cakupan Kosakata",
  "/admin/users": "Manajemen Pengguna",
  "/admin/audit": "Audit Keamanan",
  "/admin/profile": "Profil Saya",
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const initialPathRef = useRef(pathname);
  const { toast } = useToast();

  const [user, setUser] = useState<UserPublic | null>(null);
  const [checking, setChecking] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Verify admin session once on mount so tab switches stay instant
  useEffect(() => {
    let active = true;
    apiFetch<UserPublic>("/auth/me")
      .then((res) => {
        if (!active) return;
        if (res.data.role !== "admin") {
          router.replace("/login");
          return;
        }
        setUser(res.data);
      })
      .catch(() => {
        if (!active) return;
        const startPath = initialPathRef.current;
        const nextPath = startPath.startsWith("/admin") ? startPath : "/admin";
        router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    const onProfileUpdated = (event: Event) => {
      const updated = (event as CustomEvent<UserPublic>).detail;
      if (updated) setUser(updated);
    };
    window.addEventListener("profile-updated", onProfileUpdated);
    return () => {
      window.removeEventListener("profile-updated", onProfileUpdated);
    };
  }, []);

  async function handleLogout() {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
      toast("Keluar dari sesi admin.", "success");
    } catch {
      // Tetap arahkan ke login walau sesi sudah kedaluwarsa
    }
    router.replace("/login");
  }

  if (checking || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <div className="w-full max-w-md space-y-4">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  const title = pageTitles[pathname] || "Panel Admin";

  return (
    <div className="flex min-h-screen bg-[var(--bg)]">
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] lg:hidden cursor-pointer"
              aria-label="Buka menu admin"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-semibold text-[var(--text)] sm:text-lg">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/admin/profile"
              className="hidden items-baseline gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-[var(--surface-muted)] md:flex"
            >
              <span className="text-sm font-medium text-[var(--text)]">
                {user.full_name || user.username}
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                admin
              </span>
            </Link>
            <ThemeToggle />
            <Link
              href="/"
              className="hidden text-xs font-medium text-[var(--text-muted)] hover:text-[var(--primary)] sm:inline"
            >
              Lihat situs
            </Link>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="h-9"
            >
              <LogOut className="h-3.5 w-3.5 text-red-500" />
              <span className="hidden sm:inline">Keluar</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
