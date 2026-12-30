"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, UserCheck, UserX } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import type { UserPublic } from "@/lib/types/api";
import { formatDateTime } from "@/lib/utils";

export default function AdminUsersPage() {
  const { toast } = useToast();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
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
      toast(`Pengguna "${form.username}" berhasil ditambahkan.`, "success");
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

  async function handleToggleActive(target: UserPublic) {
    try {
      await apiFetch<UserPublic>(`/admin/users/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !target.is_active }),
      });
      toast(
        `Status "${target.username}" diperbarui menjadi ${!target.is_active ? "Aktif" : "Nonaktif"}.`,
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
        `Role "${target.username}" diubah menjadi ${nextRole.toUpperCase()}.`,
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
      toast(`Pengguna "${deleteTarget.username}" berhasil dihapus.`, "success");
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

      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Daftar Pengguna Sistem
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Kelola hak akses admin/user dan status aktif akun.
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Tambah Pengguna
          </Button>
        </CardHeader>

        {loading ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/60 text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-5 py-3 font-medium">Pengguna</th>
                  <th className="px-5 py-3 font-medium">Email</th>
                  <th className="px-5 py-3 font-medium">Role</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Login Terakhir</th>
                  <th className="px-5 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-[var(--surface-muted)]/30">
                      <td className="px-5 py-3">
                        <p className="font-medium text-[var(--text)]">
                          {u.username}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-normal text-[var(--primary)]">
                              (Anda)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {u.full_name || "-"}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-xs text-[var(--text-muted)]">
                        {u.email}
                      </td>
                      <td className="px-5 py-3">
                        <Badge
                          variant={u.role === "admin" ? "emerald" : "slate"}
                        >
                          {u.role}
                        </Badge>
                      </td>
                      <td className="px-5 py-3">
                        <Badge variant={u.is_active ? "teal" : "red"}>
                          {u.is_active ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-xs text-[var(--text-muted)]">
                        {formatDateTime(u.last_login_at)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1.5">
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
                          >
                            {u.role === "admin" ? "Jadikan User" : "Jadikan Admin"}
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
                          >
                            {u.is_active ? (
                              <UserX className="h-4 w-4 text-amber-600" />
                            ) : (
                              <UserCheck className="h-4 w-4 text-emerald-600" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isSelf}
                            onClick={() => setDeleteTarget(u)}
                            title="Hapus pengguna"
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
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
      </Card>

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setFormError(null);
        }}
        title="Tambah Pengguna Baru"
        description="Password wajib minimal 10 karakter dan di-hash dengan Argon2id."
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
              Nama Lengkap
            </label>
            <Input
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Nama lengkap pengguna"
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
              Password (min. 10 karakter)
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
              {submitting ? "Menyimpan..." : "Simpan Pengguna"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Konfirmasi Hapus Pengguna"
        description="Tindakan ini permanen dan akan dicatat di audit keamanan."
        maxWidthClass="max-w-md"
      >
        <p className="text-sm text-[var(--text)]">
          Yakin ingin menghapus akun{" "}
          <strong>{deleteTarget?.username}</strong> ({deleteTarget?.email})?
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
            {submitting ? "Menghapus..." : "Hapus Permanen"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

