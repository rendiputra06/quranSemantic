"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2, UserCheck, UserX } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import type { UpdateUserPayload, UserPublic } from "@/lib/types/api";
import { formatDateTime } from "@/lib/utils";

export default function AdminUsersPage() {
  const { toast } = useToast();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserPublic | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserPublic | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    username: "",
    full_name: "",
    email: "",
    role: "user" as "admin" | "user",
    password: "",
  });

  const [editForm, setEditForm] = useState({
    full_name: "",
    password: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, meRes] = await Promise.all([
        apiFetch<UserPublic[]>("/admin/users"),
        apiFetch<UserPublic>("/auth/me"),
      ]);
      setUsers(usersRes.data);
      setCurrentUser(meRes.data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memuat daftar pengguna."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      await apiFetch<UserPublic>("/admin/users", {
        method: "POST",
        body: JSON.stringify(form),
      });
      toast(`Pengguna "${form.username}" ditambahkan.`, "success");
      setCreateOpen(false);
      setForm({
        username: "",
        full_name: "",
        email: "",
        role: "user",
        password: "",
      });
      await loadData();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Gagal menambahkan pengguna."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(target: UserPublic) {
    setEditTarget(target);
    setEditForm({ full_name: target.full_name || "", password: "" });
    setFormError(null);
  }

  async function handleEditSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    if (editForm.password && editForm.password.length < 10) {
      setFormError("Password baru minimal 10 karakter.");
      return;
    }

    const payload: UpdateUserPayload = {
      full_name: editForm.full_name.trim(),
    };
    if (editForm.password.length >= 10) {
      payload.password = editForm.password;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await apiFetch<UserPublic>(`/admin/users/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      toast(`Akun "${editTarget.username}" diperbarui.`, "success");
      setEditTarget(null);
      await loadData();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Gagal memperbarui pengguna."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(target: UserPublic) {
    try {
      await apiFetch<UserPublic>(`/admin/users/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !target.is_active }),
      });
      toast(
        `Status "${target.username}" diubah ke ${!target.is_active ? "aktif" : "nonaktif"}.`,
        "success"
      );
      await loadData();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal mengubah status akun.",
        "error"
      );
    }
  }

  async function handleToggleRole(target: UserPublic) {
    const nextRole = target.role === "admin" ? "user" : "admin";
    try {
      await apiFetch<UserPublic>(`/admin/users/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole }),
      });
      toast(
        `Role "${target.username}" diubah menjadi ${nextRole}.`,
        "success"
      );
      await loadData();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal mengubah role akun.",
        "error"
      );
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await apiFetch(`/admin/users/${deleteTarget.id}`, {
        method: "DELETE",
      });
      toast(`Pengguna "${deleteTarget.username}" dihapus.`, "success");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menghapus pengguna.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && <Alert variant="error">{error}</Alert>}

      <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Daftar pengguna
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Kelola role, status aktif, nama lengkap, dan reset password.
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Tambah pengguna
          </Button>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Pengguna</th>
                  <th className="px-4 py-2.5 font-semibold">Email</th>
                  <th className="px-4 py-2.5 font-semibold">Role</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Login terakhir</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-[var(--surface-muted)]/40"
                    >
                      <td className="px-5 py-3">
                        <p className="text-sm font-medium text-[var(--text)]">
                          {u.username}
                          {isSelf && (
                            <span className="ml-1.5 font-mono text-[11px] font-normal text-[var(--primary)]">
                              (anda)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {u.full_name || "-"}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-muted)]">
                        {u.email}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[var(--text)]">
                        {u.role}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
                          <span
                            className={
                              u.is_active
                                ? "h-2 w-2 rounded-full bg-emerald-500"
                                : "h-2 w-2 rounded-full bg-red-500"
                            }
                          />
                          {u.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-muted)]">
                        {formatDateTime(u.last_login_at)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(u)}
                            title="Ubah nama atau reset password"
                            aria-label={`Edit pengguna ${u.username}`}
                          >
                            <Pencil className="h-3.5 w-3.5 text-[var(--primary)]" />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSelf}
                            onClick={() => handleToggleRole(u)}
                            title={
                              isSelf
                                ? "Tidak dapat mengubah role sendiri"
                                : "Ganti role"
                            }
                            className="h-7 px-2 text-[11px]"
                          >
                            {u.role === "admin" ? "Ke user" : "Ke admin"}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isSelf}
                            onClick={() => handleToggleActive(u)}
                            title={
                              u.is_active ? "Nonaktifkan akun" : "Aktifkan akun"
                            }
                            aria-label={
                              u.is_active
                                ? `Nonaktifkan ${u.username}`
                                : `Aktifkan ${u.username}`
                            }
                          >
                            {u.is_active ? (
                              <UserX className="h-3.5 w-3.5 text-amber-600" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isSelf}
                            onClick={() => setDeleteTarget(u)}
                            title="Hapus pengguna"
                            aria-label={`Hapus ${u.username}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setFormError(null);
        }}
        title="Tambah pengguna"
        description="Password minimal 10 karakter."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && <Alert variant="error">{formError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text)]">
                Username
              </label>
              <Input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="mis. peneliti01"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text)]">
                Role
              </label>
              <Select
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as "admin" | "user" })
                }
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text)]">
              Nama lengkap
            </label>
            <Input
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Nama lengkap"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text)]">
              Email
            </label>
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="email@domain.com"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text)]">
              Password
            </label>
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              minLength={10}
              placeholder="Minimal 10 karakter"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit / Reset Password Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          setEditTarget(null);
          setFormError(null);
        }}
        title={`Edit pengguna: ${editTarget?.username || ""}`}
        description="Kosongkan password jika tidak ingin menggantinya."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEditSave} className="space-y-4">
          {formError && <Alert variant="error">{formError}</Alert>}
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text)]">
              Nama lengkap
            </label>
            <Input
              value={editForm.full_name}
              onChange={(e) =>
                setEditForm({ ...editForm, full_name: e.target.value })
              }
              placeholder="Nama lengkap"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text)]">
              Password baru (opsional, min. 10 karakter)
            </label>
            <Input
              type="password"
              value={editForm.password}
              onChange={(e) =>
                setEditForm({ ...editForm, password: e.target.value })
              }
              placeholder="Biarkan kosong jika tetap"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditTarget(null)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Menyimpan..." : "Simpan perubahan"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus pengguna?"
        description="Tindakan ini permanen dan dicatat pada log audit."
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-[var(--text)]">
          Hapus akun <span className="font-semibold">{deleteTarget?.username}</span> (
          {deleteTarget?.email})?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDeleteTarget(null)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={submitting}
            onClick={handleDelete}
          >
            {submitting ? "Menghapus..." : "Hapus permanen"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
