"use client";

import { useCallback, useEffect, useState } from "react";
import { RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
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
  suffix = "",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  suffix?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--text)]">{label}</span>
        <span className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 font-semibold text-[var(--primary)]">
          {`${value.toFixed(2)}${suffix}`}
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
      threshold_ensemble: data.threshold_ensemble,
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
      max_regex_length: data.max_regex_length,
      max_regex_scan_seconds: data.max_regex_scan_seconds,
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
      toast("Pengaturan pencarian berhasil disimpan & diterapkan.", "success");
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
      toast("Pengaturan dikembalikan ke nilai default pabrik.", "success");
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
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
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

      {/* Card 1: Semantic Defaults */}
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Default Pencarian Semantik
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Dipakai langsung sebagai nilai awal di halaman publik{" "}
                <code>/search/semantic</code>.
              </p>
            </div>
          </div>
          {dirty && <Badge variant="amber">Belum disimpan</Badge>}
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="default-semantic-model"
                className="mb-1.5 block text-xs font-medium text-[var(--text)]"
              >
                Model Semantik Default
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
                <option value="word2vec">Word2Vec (PPMI-SVD)</option>
                <option value="fasttext">FastText (Subword 3-5gram)</option>
                <option value="glove">GloVe (Co-occurrence SVD)</option>
                <option value="ensemble">Ensemble (3 Model)</option>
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
                <span>
                  Aktifkan <strong>Threshold Adaptif (P75)</strong> secara
                  default
                </span>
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
              label="Threshold Ensemble"
              value={form.threshold_ensemble}
              min={0.1}
              max={0.9}
              step={0.05}
              onChange={(v) => updateField("threshold_ensemble", v)}
            />
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Combination Defaults */}
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Default Kombinasi Model
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Mengatur bobot, voting bonus, dan filter irisan default di{" "}
              <code>/search/combination</code>.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="combo-default"
                className="mb-1.5 block text-xs font-medium text-[var(--text)]"
              >
                Kombinasi Model Default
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
                <option value="ensemble3">Ensemble (3 Model)</option>
              </Select>
            </div>
            <SliderField
              label="Voting Bonus (≥2 model)"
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
              <span>Default irisan 2 model (intersection)</span>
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
              <span>Default filter voting Ensemble (≥2 model)</span>
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Card 3: Lexical & Security Limits */}
      <Card>
        <CardHeader>
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Default Leksikal &amp; Batas Keamanan
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Diterapkan langsung di sisi backend untuk mencegah beban berlebih
              dan serangan ReDoS.
            </p>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="default-page-size"
                className="mb-1 block text-xs font-medium text-[var(--text)]"
              >
                Hasil Default / Halaman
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
                Rentang 5–50 (≤ maks.)
              </p>
            </div>
            <div>
              <label
                htmlFor="max-page-size"
                className="mb-1 block text-xs font-medium text-[var(--text)]"
              >
                Batas Maks. / Halaman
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
                Hard limit server 10–50
              </p>
            </div>
            <div>
              <label
                htmlFor="max-regex-length"
                className="mb-1 block text-xs font-medium text-[var(--text)]"
              >
                Maks. Panjang Regex
              </label>
              <Input
                id="max-regex-length"
                type="number"
                min={20}
                max={120}
                value={form.max_regex_length}
                onChange={(e) =>
                  updateField("max_regex_length", Number(e.target.value))
                }
              />
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Karakter (20–120)
              </p>
            </div>
            <div>
              <label
                htmlFor="max-regex-timeout"
                className="mb-1 block text-xs font-medium text-[var(--text)]"
              >
                Timeout Scan Regex (detik)
              </label>
              <Input
                id="max-regex-timeout"
                type="number"
                step={0.1}
                min={0.2}
                max={3.0}
                value={form.max_regex_scan_seconds}
                onChange={(e) =>
                  updateField("max_regex_scan_seconds", Number(e.target.value))
                }
              />
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Batas aman 0.2–3.0s
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4">
        <p className="text-xs text-[var(--text-muted)]">
          Terakhir diperbarui: <strong>{formatDateTime(updatedAt)}</strong>
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw className="h-4 w-4" />
            Reset ke Default
          </Button>
          <Button type="submit" size="sm" disabled={saving || !dirty}>
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
          </Button>
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset Pengaturan Pencarian?"
        description="Seluruh threshold, bobot, dan batas keamanan akan dikembalikan ke nilai default pabrik."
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
            {saving ? "Mereset..." : "Ya, Reset Default"}
          </Button>
        </div>
      </Modal>
    </form>
  );
}

