"use client";

import { useMemo, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import type { LoginResponse, UserPublic } from "@/lib/types/api";
import { formatDateTime } from "@/lib/utils";

interface ProfileEditorProps {
  user: UserPublic;
  onUserUpdated?: (user: UserPublic) => void;
}

export function ProfileEditor({ user, onUserUpdated }: ProfileEditorProps) {
  const { toast } = useToast();

  // Profile form state
  const [baseline, setBaseline] = useState<UserPublic>(user);
  const [fullName, setFullName] = useState(user.full_name || "");
  const [email, setEmail] = useState(user.email || "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const profileDirty = useMemo(
    () =>
      fullName.trim() !== (baseline.full_name || "").trim() ||
      email.trim().toLowerCase() !== (baseline.email || "").trim().toLowerCase(),
    [fullName, email, baseline]
  );

  const pwMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) {
      setProfileError("Email wajib diisi.");
      return;
    }

    setProfileSaving(true);
    try {
      const res = await apiFetch<UserPublic>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: cleanedEmail,
        }),
      });
      setBaseline(res.data);
      setFullName(res.data.full_name || "");
      setEmail(res.data.email || "");
      onUserUpdated?.(res.data);
      window.dispatchEvent(
        new CustomEvent("profile-updated", { detail: res.data })
      );
      toast("Profil berhasil diperbarui.", "success");
    } catch (err) {
      setProfileError(
        err instanceof ApiError ? err.message : "Gagal memperbarui profil."
      );
    } finally {
      setProfileSaving(false);
    }
  }

  function handleDiscardProfile() {
    setFullName(baseline.full_name || "");
    setEmail(baseline.email || "");
    setProfileError(null);
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);

    if (!currentPassword) {
      setPwError("Password saat ini wajib diisi.");
      return;
    }
    if (newPassword.length < 10) {
      setPwError("Password baru minimal 10 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("Konfirmasi password baru tidak cocok.");
      return;
    }
    if (newPassword === currentPassword) {
      setPwError("Password baru tidak boleh sama dengan password saat ini.");
      return;
    }

    setPwSaving(true);
    try {
      await apiFetch<LoginResponse>("/auth/me/password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast("Password berhasil diubah.", "success");
    } catch (err) {
      setPwError(
        err instanceof ApiError ? err.message : "Gagal mengubah password."
      );
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Divided identity strip */}
      <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Username</p>
          <p className="mt-1 font-mono text-sm font-semibold text-[var(--text)]">
            {baseline.username}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Peran</p>
          <p className="mt-1 font-mono text-sm font-semibold text-[var(--primary)]">
            {baseline.role}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Terdaftar</p>
          <p className="mt-1 text-xs font-medium text-[var(--text)]">
            {formatDateTime(baseline.created_at)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-[var(--text-muted)]">Login terakhir</p>
          <p className="mt-1 text-xs font-medium text-[var(--text)]">
            {baseline.last_login_at
              ? formatDateTime(baseline.last_login_at)
              : "-"}
          </p>
        </div>
      </div>

      {/* Two-column editor */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile Info */}
        <section className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Informasi profil
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Perbarui nama tampilan dan alamat email akun Anda.
            </p>
          </div>

          <form
            onSubmit={handleSaveProfile}
            className="flex flex-1 flex-col justify-between"
          >
            <div className="space-y-4 p-5">
              {profileError && <Alert variant="error">{profileError}</Alert>}

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-username"
                  className="text-xs font-medium text-[var(--text)]"
                >
                  Username
                </label>
                <Input
                  id="profile-username"
                  value={baseline.username}
                  disabled
                  className="font-mono text-xs opacity-70"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-fullname"
                  className="text-xs font-medium text-[var(--text)]"
                >
                  Nama lengkap
                </label>
                <Input
                  id="profile-fullname"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={120}
                  placeholder="Nama lengkap Anda"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-email"
                  className="text-xs font-medium text-[var(--text)]"
                >
                  Email
                </label>
                <Input
                  id="profile-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={255}
                  placeholder="nama@domain.com"
                  required
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)]/40 px-5 py-3">
              {profileDirty && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDiscardProfile}
                >
                  Batalkan
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={!profileDirty || profileSaving}
              >
                {profileSaving && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Simpan profil
              </Button>
            </div>
          </form>
        </section>

        {/* Change Password */}
        <section className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Ubah password
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Minimal 10 karakter dan berbeda dari password saat ini.
            </p>
          </div>

          <form
            onSubmit={handleChangePassword}
            className="flex flex-1 flex-col justify-between"
          >
            <div className="space-y-4 p-5">
              {pwError && <Alert variant="error">{pwError}</Alert>}

              <div className="space-y-1.5">
                <label
                  htmlFor="pw-current"
                  className="text-xs font-medium text-[var(--text)]"
                >
                  Password saat ini
                </label>
                <div className="relative">
                  <Input
                    id="pw-current"
                    type={showCurrent ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((prev) => !prev)}
                    aria-label={
                      showCurrent ? "Sembunyikan password" : "Lihat password"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showCurrent ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pw-new"
                  className="text-xs font-medium text-[var(--text)]"
                >
                  Password baru
                </label>
                <div className="relative">
                  <Input
                    id="pw-new"
                    type={showNew ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={10}
                    maxLength={128}
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    aria-label={
                      showNew ? "Sembunyikan password" : "Lihat password"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showNew ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Gunakan kombinasi huruf besar, kecil, angka, atau simbol.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pw-confirm"
                  className="text-xs font-medium text-[var(--text)]"
                >
                  Konfirmasi password baru
                </label>
                <div className="relative">
                  <Input
                    id="pw-confirm"
                    type={showConfirm ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={10}
                    maxLength={128}
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={
                      showConfirm ? "Sembunyikan password" : "Lihat password"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {pwMismatch && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    Konfirmasi password belum sama.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-[var(--border)] bg-[var(--surface-muted)]/40 px-5 py-3">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={
                  pwSaving ||
                  !currentPassword ||
                  newPassword.length < 10 ||
                  pwMismatch
                }
              >
                {pwSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Ubah password
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}

