"use client";

import { useCallback, useEffect, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { apiFetch, ApiError } from "@/lib/api";
import type {
  ComboType,
  PublicSearchDefaults,
  SearchSettings,
  SemanticModelType,
} from "@/lib/types/api";
import { formatDateTime } from "@/lib/utils";

function SliderField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--text-muted)]">{label}</span>
        <span className="font-mono font-semibold text-[var(--text)]">
          {value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-full cursor-pointer accent-emerald-600"
      />
    </div>
  );
}

export default function AdminSearchSettingsPage() {
  const { toast } = useToast();
  const [form, setForm] = useState<PublicSearchDefaults | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyServerSettings = useCallback((data: SearchSettings) => {
    setForm({
      default_semantic_model: data.default_semantic_model,
      threshold_word2vec: data.threshold_word2vec,
      threshold_fasttext: data.threshold_fasttext,
      threshold_glove: data.threshold_glove,
      threshold_multiview: data.threshold_multiview,
      use_adaptive_threshold: data.use_adaptive_threshold,
      combo_default: data.combo_default,
      combo_weight_w2v: data.combo_weight_w2v,
      combo_weight_ft: data.combo_weight_ft,
      combo_weight_glove: data.combo_weight_glove,
      combo_voting_bonus: data.combo_voting_bonus,
      combo_require_both: data.combo_require_both,
      combo_use_voting_filter: data.combo_use_voting_filter,
      default_page_size: data.default_page_size,
      max_page_size: data.max_page_size,
    });
    setUpdatedAt(data.updated_at);
    setDirty(false);
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<SearchSettings>("/admin/search-settings");
      applyServerSettings(res.data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal memuat pengaturan pencarian."
      );
    } finally {
      setLoading(false);
    }
  }, [applyServerSettings]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  function updateField<K extends keyof PublicSearchDefaults>(
    key: K,
    value: PublicSearchDefaults[K]
  ) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    if (form.default_page_size > form.max_page_size) {
      setError("Hasil default per halaman tidak boleh melebihi batas maksimal.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<SearchSettings>("/admin/search-settings", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      applyServerSettings(res.data);
      toast("Pengaturan pencarian disimpan.", "success");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Gagal menyimpan pengaturan pencarian."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<SearchSettings>(
        "/admin/search-settings/reset",
        { method: "POST" }
      );
      applyServerSettings(res.data);
      setResetOpen(false);
      toast("Pengaturan dikembalikan ke nilai default.", "success");
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal mereset pengaturan.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading || !form) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-52 w-full rounded-xl" />
        <Skeleton className="h-52 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {error && (
        <Alert variant="error" title="Validasi gagal">
          {error}
        </Alert>
      )}

      {/* Semantic Defaults */}
      <section className="space-y-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Default pencarian semantik
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Nilai awal untuk halaman /search/semantic.
            </p>
          </div>
          {dirty && (
            <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
              Ada perubahan belum disimpan
            </span>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="default-semantic-model"
              className="mb-1.5 block text-xs font-medium text-[var(--text)]"
            >
              Model semantik default
            </label>
            <Select
              id="default-semantic-model"
              value={form.default_semantic_model}
              onChange={(e) =>
                updateField(
                  "default_semantic_model",
                  e.target.value as SemanticModelType
                )
              }
            >
              <option value="word2vec">Word2Vec</option>
              <option value="fasttext">FastText</option>
              <option value="glove">GloVe</option>
              <option value="multiview">Multi-View (3 Model)</option>
            </Select>
          </div>

          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2.5 text-sm text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.use_adaptive_threshold}
                onChange={(e) =>
                  updateField("use_adaptive_threshold", e.target.checked)
                }
                className="h-4 w-4 rounded accent-emerald-600"
              />
              <span>Aktifkan threshold adaptif (P75) secara default</span>
            </label>
          </div>
        </div>

        <div className="grid gap-5 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
          <SliderField
            label="Threshold Word2Vec"
            value={form.threshold_word2vec}
            min={0.1}
            max={0.9}
            step={0.05}
            onChange={(v) => updateField("threshold_word2vec", v)}
          />
          <SliderField
            label="Threshold FastText"
            value={form.threshold_fasttext}
            min={0.1}
            max={0.9}
            step={0.05}
            onChange={(v) => updateField("threshold_fasttext", v)}
          />
          <SliderField
            label="Threshold GloVe"
            value={form.threshold_glove}
            min={0.1}
            max={0.9}
            step={0.05}
            onChange={(v) => updateField("threshold_glove", v)}
          />
          <SliderField
            label="Threshold Multi-View"
            value={form.threshold_multiview}
            min={0.1}
            max={0.9}
            step={0.05}
            onChange={(v) => updateField("threshold_multiview", v)}
          />
        </div>
      </section>

      {/* Combination Defaults */}
      <section className="space-y-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Default kombinasi model
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Bobot, bonus voting, dan filter irisan awal untuk /search/combination.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="combo-default"
              className="mb-1.5 block text-xs font-medium text-[var(--text)]"
            >
              Kombinasi default
            </label>
            <Select
              id="combo-default"
              value={form.combo_default}
              onChange={(e) =>
                updateField("combo_default", e.target.value as ComboType)
              }
            >
              <option value="w2v_ft">Word2Vec + FastText</option>
              <option value="w2v_glove">Word2Vec + GloVe</option>
              <option value="ft_glove">FastText + GloVe</option>
              <option value="multiview3">Multi-View (3 Model)</option>
            </Select>
          </div>
          <SliderField
            label="Voting bonus (≥ 2 model)"
            value={form.combo_voting_bonus}
            min={0}
            max={0.3}
            step={0.01}
            onChange={(v) => updateField("combo_voting_bonus", v)}
          />
        </div>

        <div className="grid gap-5 border-t border-[var(--border)] pt-4 sm:grid-cols-3">
          <SliderField
            label="Bobot Word2Vec"
            value={form.combo_weight_w2v}
            min={0}
            max={3}
            step={0.1}
            onChange={(v) => updateField("combo_weight_w2v", v)}
          />
          <SliderField
            label="Bobot FastText"
            value={form.combo_weight_ft}
            min={0}
            max={3}
            step={0.1}
            onChange={(v) => updateField("combo_weight_ft", v)}
          />
          <SliderField
            label="Bobot GloVe"
            value={form.combo_weight_glove}
            min={0}
            max={3}
            step={0.1}
            onChange={(v) => updateField("combo_weight_glove", v)}
          />
        </div>

        <div className="flex flex-wrap gap-6 border-t border-[var(--border)] pt-4 text-sm text-[var(--text)]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.combo_require_both}
              onChange={(e) =>
                updateField("combo_require_both", e.target.checked)
              }
              className="h-4 w-4 rounded accent-emerald-600"
            />
            <span>Hanya irisan kedua model</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.combo_use_voting_filter}
              onChange={(e) =>
                updateField("combo_use_voting_filter", e.target.checked)
              }
              className="h-4 w-4 rounded accent-emerald-600"
            />
            <span>Filter voting Multi-View (≥ 2 model)</span>
          </label>
        </div>
      </section>

      {/* Pagination Limits */}
      <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Batas paginasi
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Diterapkan di backend pada setiap permintaan pencarian.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="default-page-size"
              className="mb-1 block text-xs font-medium text-[var(--text)]"
            >
              Hasil default per halaman
            </label>
            <Input
              id="default-page-size"
              type="number"
              min={5}
              max={50}
              value={form.default_page_size}
              onChange={(e) =>
                updateField("default_page_size", Number(e.target.value))
              }
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Rentang 5 sampai 50 (tidak melebihi batas maksimal)
            </p>
          </div>
          <div>
            <label
              htmlFor="max-page-size"
              className="mb-1 block text-xs font-medium text-[var(--text)]"
            >
              Batas maksimal per halaman
            </label>
            <Input
              id="max-page-size"
              type="number"
              min={10}
              max={50}
              value={form.max_page_size}
              onChange={(e) =>
                updateField("max_page_size", Number(e.target.value))
              }
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Batas server 10 sampai 50
            </p>
          </div>
        </div>
      </section>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5">
        <p className="text-xs text-[var(--text-muted)]">
          Terakhir diubah:{" "}
          <span className="font-medium text-[var(--text)]">
            {formatDateTime(updatedAt)}
          </span>
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset default
          </Button>
          <Button type="submit" size="sm" disabled={saving || !dirty}>
            <Save className="h-3.5 w-3.5" />
            {saving ? "Menyimpan..." : "Simpan pengaturan"}
          </Button>
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset pengaturan pencarian?"
        description="Semua threshold, bobot, dan batas paginasi akan dikembalikan ke nilai awal."
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setResetOpen(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={saving}
            onClick={handleReset}
          >
            {saving ? "Mereset..." : "Reset default"}
          </Button>
        </div>
      </Modal>
    </form>
  );
}
