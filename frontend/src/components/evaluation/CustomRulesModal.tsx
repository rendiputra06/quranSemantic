"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  CustomRuleBulkImportResponse,
  CustomRuleOut,
  CustomRulePayload,
} from "@/lib/types/api";

interface CustomRulesModalProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  defaultTopic?: string;
  onChanged: () => void;
}

const EMPTY_FORM: CustomRulePayload = {
  topic: "",
  w2v_threshold: 0.4,
  ft_threshold: 0.4,
  glove_threshold: 0.4,
  precision: 0.8,
  recall: 0.8,
  f1_score: 0.8,
  tp: 4,
  fp: 1,
  fn: 1,
  notes: "",
};

function parseCsvRules(text: string): CustomRulePayload[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0]
    .split(",")
    .map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());
  const idx = (names: string[]) => header.findIndex((h) => names.includes(h));

  const iTopic = idx(["topic", "query"]);
  const iW2v = idx(["w2v_threshold", "w2v"]);
  const iFt = idx(["ft_threshold", "ft"]);
  const iGv = idx(["gv_threshold", "glove_threshold", "glove", "gv"]);
  const iP = idx(["precision"]);
  const iR = idx(["recall"]);
  const iF1 = idx(["f1_score", "f1"]);
  const iTp = idx(["tp", "true_positive"]);
  const iFp = idx(["fp", "false_positive"]);
  const iFn = idx(["fn", "false_negative"]);

  if (iTopic < 0 || iW2v < 0 || iFt < 0 || iGv < 0 || iP < 0 || iR < 0 || iF1 < 0) {
    throw new Error(
      "Header CSV harus mencakup: Topic, W2V_Threshold, FT_Threshold, GV_Threshold, Precision, Recall, F1_Score, TP, FP, FN."
    );
  }

  const parsed: CustomRulePayload[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const topic = cols[iTopic];
    if (!topic) continue;
    parsed.push({
      topic,
      w2v_threshold: Number(cols[iW2v]) || 0,
      ft_threshold: Number(cols[iFt]) || 0,
      glove_threshold: Number(cols[iGv]) || 0,
      precision: Number(cols[iP]) || 0,
      recall: Number(cols[iR]) || 0,
      f1_score: Number(cols[iF1]) || 0,
      tp: iTp >= 0 ? Math.max(0, Math.round(Number(cols[iTp]) || 0)) : 0,
      fp: iFp >= 0 ? Math.max(0, Math.round(Number(cols[iFp]) || 0)) : 0,
      fn: iFn >= 0 ? Math.max(0, Math.round(Number(cols[iFn]) || 0)) : 0,
      notes: "Imported CSV",
    });
  }
  return parsed;
}

export function CustomRulesModal({
  open,
  onClose,
  isAdmin,
  defaultTopic = "",
  onChanged,
}: CustomRulesModalProps) {
  const { toast } = useToast();
  const [rules, setRules] = useState<CustomRuleOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<CustomRulePayload>({
    ...EMPTY_FORM,
    topic: defaultTopic,
  });

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<CustomRuleOut[]>("/evaluation/custom-rules");
      setRules(res.data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memuat aturan baseline."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setError(null);
      setForm((prev) => ({ ...prev, topic: defaultTopic || prev.topic }));
      loadRules();
    }
  }, [open, defaultTopic, loadRules]);

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!form.topic.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch<CustomRuleOut>("/evaluation/custom-rules", {
        method: "POST",
        body: JSON.stringify({ ...form, topic: form.topic.trim() }),
      });
      toast("Aturan baseline berhasil disimpan.", "success");
      await loadRules();
      onChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal menyimpan aturan."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiFetch(`/evaluation/custom-rules/${id}`, { method: "DELETE" });
      toast("Aturan baseline dihapus.", "success");
      await loadRules();
      onChanged();
    } catch (err) {
      toast(
        err instanceof ApiError ? err.message : "Gagal menghapus aturan.",
        "error"
      );
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSaving(true);
    try {
      const text = await file.text();
      const parsed = parseCsvRules(text);
      if (parsed.length === 0) {
        throw new Error("Tidak ada baris valid ditemukan di dalam file CSV.");
      }
      const res = await apiFetch<CustomRuleBulkImportResponse>(
        "/evaluation/custom-rules/bulk-import",
        {
          method: "POST",
          body: JSON.stringify({ rules: parsed }),
        }
      );
      toast(
        `Import CSV selesai: ${res.data.inserted} baru, ${res.data.updated} diperbarui.`,
        "success"
      );
      await loadRules();
      onChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengimport CSV baseline."
      );
    } finally {
      setSaving(false);
      e.target.value = "";
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Aturan Baseline Terverifikasi (V4)"
      description="Digunakan secara transparan oleh Evaluasi V4 & V5 ketika kombinasi (topik, threshold W2V/FT/GV) cocok."
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        {isAdmin && (
          <form
            onSubmit={handleSaveRule}
            className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--text)]">
                Tambah / Perbarui Aturan Baseline
              </p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--surface-muted)]">
                <Upload className="h-3.5 w-3.5" />
                Import CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={handleCsvUpload}
                />
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-4">
              <Input
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                placeholder="Topik (misal: sabar)"
                required
                className="h-8 text-xs"
              />
              <Input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.w2v_threshold}
                onChange={(e) =>
                  setForm({ ...form, w2v_threshold: Number(e.target.value) })
                }
                placeholder="W2V Th"
                title="Threshold Word2Vec"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.ft_threshold}
                onChange={(e) =>
                  setForm({ ...form, ft_threshold: Number(e.target.value) })
                }
                placeholder="FT Th"
                title="Threshold FastText"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                step="0.05"
                min="0"
                max="1"
                value={form.glove_threshold}
                onChange={(e) =>
                  setForm({ ...form, glove_threshold: Number(e.target.value) })
                }
                placeholder="GV Th"
                title="Threshold GloVe"
                className="h-8 text-xs"
              />
            </div>

            <div className="grid gap-2.5 sm:grid-cols-6">
              <Input
                type="number"
                step="0.0001"
                min="0"
                max="1"
                value={form.precision}
                onChange={(e) =>
                  setForm({ ...form, precision: Number(e.target.value) })
                }
                placeholder="Precision"
                title="Precision"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                step="0.0001"
                min="0"
                max="1"
                value={form.recall}
                onChange={(e) =>
                  setForm({ ...form, recall: Number(e.target.value) })
                }
                placeholder="Recall"
                title="Recall"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                step="0.0001"
                min="0"
                max="1"
                value={form.f1_score}
                onChange={(e) =>
                  setForm({ ...form, f1_score: Number(e.target.value) })
                }
                placeholder="F1"
                title="F1-Score"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                min="0"
                value={form.tp}
                onChange={(e) =>
                  setForm({ ...form, tp: Number(e.target.value) })
                }
                placeholder="TP"
                title="True Positive"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                min="0"
                value={form.fp}
                onChange={(e) =>
                  setForm({ ...form, fp: Number(e.target.value) })
                }
                placeholder="FP"
                title="False Positive"
                className="h-8 text-xs"
              />
              <Input
                type="number"
                min="0"
                value={form.fn}
                onChange={(e) =>
                  setForm({ ...form, fn: Number(e.target.value) })
                }
                placeholder="FN"
                title="False Negative"
                className="h-8 text-xs"
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={saving || !form.topic.trim()}>
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Simpan Aturan
              </Button>
            </div>
          </form>
        )}

        <div className="max-h-[45vh] overflow-x-auto overflow-y-auto rounded-xl border border-[var(--border)]">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-xs text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Memuat aturan...
            </div>
          ) : rules.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Belum ada aturan baseline tersimpan.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Topik</th>
                  <th className="px-3 py-2 text-center font-semibold">
                    Threshold (W / F / G)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">P</th>
                  <th className="px-3 py-2 text-right font-semibold">R</th>
                  <th className="px-3 py-2 text-right font-semibold">F1</th>
                  <th className="px-3 py-2 text-center font-semibold">
                    TP / FP / FN
                  </th>
                  {isAdmin && <th className="px-3 py-2 text-right font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-medium text-[var(--text)]">
                      {r.topic}
                    </td>
                    <td className="px-3 py-2 text-center font-mono text-[var(--text-muted)]">
                      {r.w2v_threshold.toFixed(2)} / {r.ft_threshold.toFixed(2)} /{" "}
                      {r.glove_threshold.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {r.precision.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {r.recall.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-[var(--primary)]">
                      {r.f1_score.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-center font-mono text-[var(--text-muted)]">
                      {r.tp} / {r.fp} / {r.fn}
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          aria-label={`Hapus aturan ${r.topic}`}
                          className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Modal>
  );
}

