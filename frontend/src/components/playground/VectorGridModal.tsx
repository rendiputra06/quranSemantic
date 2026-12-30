"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { exportResultsAsJson } from "@/lib/export";
import type { VectorSummary } from "@/lib/types/api";

interface VectorGridModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  vector: VectorSummary | null;
  filename?: string;
}

export function VectorGridModal({
  open,
  onClose,
  title,
  subtitle,
  vector,
  filename = "vector.json",
}: VectorGridModalProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  if (!vector) return null;

  async function handleCopy() {
    if (!vector) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(vector.values_full));
      setCopied(true);
      toast("Vektor penuh berhasil disalin (JSON).", "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Gagal menyalin vektor.", "error");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={
        subtitle ||
        `${vector.dimensions} dimensi · L2 magnitude ${vector.magnitude.toFixed(4)}`
      }
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>
            Menampilkan seluruh <strong className="text-[var(--text)]">{vector.dimensions}</strong>{" "}
            dimensi numerik (<code>float32</code>, L2-normalized)
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin JSON
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                exportResultsAsJson(filename, {
                  title,
                  dimensions: vector.dimensions,
                  magnitude: vector.magnitude,
                  vector: vector.values_full,
                })
              }
            >
              <Download className="h-3.5 w-3.5" />
              Unduh JSON
            </Button>
          </div>
        </div>

        <div className="grid max-h-[55vh] grid-cols-3 gap-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3 sm:grid-cols-5 md:grid-cols-6">
          {vector.values_full.map((val, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-center font-mono"
            >
              <span className="block text-[10px] text-slate-500">d{idx + 1}</span>
              <span
                className={
                  val >= 0
                    ? "block text-[11px] font-medium text-emerald-400"
                    : "block text-[11px] font-medium text-amber-400"
                }
              >
                {val.toFixed(4)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

