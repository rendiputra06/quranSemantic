"use client";

import { useEffect, useState } from "react";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { Alert } from "@/components/ui/Alert";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import type { UserPublic } from "@/lib/types/api";

export default function AdminProfilePage() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<UserPublic>("/auth/me")
      .then((res) => {
        if (active) setUser(res.data);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Gagal memuat data profil akun."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-xl" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-80 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !user) {
    return (
      <Alert variant="error" title="Gagal memuat profil">
        {error || "Data profil tidak tersedia."}
      </Alert>
    );
  }

  return <ProfileEditor user={user} onUserUpdated={setUser} />;
}

