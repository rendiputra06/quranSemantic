"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch } from "@/lib/api";
import type { UserPublic } from "@/lib/types/api";

export default function PublicProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<UserPublic>("/auth/me")
      .then((res) => {
        if (active) setUser(res.data);
      })
      .catch(() => {
        if (active) router.replace("/login?next=/profile");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-[var(--text)]">
          Profil Akun
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Kelola identitas akun dan keamanan password Anda.
        </p>
      </div>

      {loading || !user ? (
        <div className="space-y-6">
          <Skeleton className="h-24 w-full rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-2">
            <Skeleton className="h-80 rounded-xl" />
            <Skeleton className="h-80 rounded-xl" />
          </div>
        </div>
      ) : (
        <ProfileEditor user={user} onUserUpdated={setUser} />
      )}
    </div>
  );
}

