"use client";

import { useMemo, useState } from "react";
import { FileSpreadsheet, FileText, Loader2, Upload } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  RelevantVersesImportResponse,
  XlsxParseResponse,
  XlsxSheetPreview,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

const REF_EXTRACT_RE = /\b(?:qs\.?\s*)?(\d{1,3})\s*:\s*(\d{1,3})\b/gi;

interface ImportVersesModalProps {
  open: boolean;
  onClose: () => void;
  queryId: number | null;
  queryText: string;
  onImported: () => void;
}

export function ImportVersesModal({
  open,
  onClose,
  queryId,
  queryText,
  onImported,
}: ImportVersesModalProps) {
  const { toast } = useToast();
  const [mode, setMode] = useState<"xlsx" | "text">("xlsx");
  const [uploading, setUploading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sheets, setSheets] = useState<XlsxSheetPreview[]>([]);
  const [selectedSheet, setSelectedSheet] = useState("");
  const [rawText, setRawText] = useState("");

  function resetAll() {
    setError(null);
    setSheets([]);
    setSelectedSheet("");
    setRawText("");
  }

  function handleClose() {
    resetAll();
    onClose();
  }

  const currentSheet = useMemo(
    () => sheets.find((s) => s.name === selectedSheet) || null,
    [sheets, selectedSheet]
  );

  const textParsed = useMemo(() => {
    const found: string[] = [];
    const seen = new Set<string>();
    let duplicates = 0;
    for (const match of rawText.matchAll(REF_EXTRACT_RE)) {
      const s = Number(match[1]);
      const v = Number(match[2]);
      if (s < 1 || s > 114 || v < 1 || v > 286) continue;
      const ref = `${s}:${v}`;
      if (seen.has(ref)) duplicates += 1;
      else {
        seen.add(ref);
        found.push(ref);
      }
    }
    found.sort((a, b) => {
      const [sa, va] = a.split(":").map(Number);
      const [sb, vb] = b.split(":").map(Number);
      return sa !== sb ? sa - sb : va - vb;
    });
    return { verses: found, duplicates };
  }, [rawText]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSheets([]);
    setSelectedSheet("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<XlsxParseResponse>("/evaluation/parse-xlsx", {
        method: "POST",
        body: fd,
      });
      setSheets(res.data.sheets);
      if (res.data.sheets.length > 0) {
        setSelectedSheet(res.data.sheets[0].name);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal memproses file Excel."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleImport() {
    if (!queryId) return;
    const refs = mode === "xlsx" ? currentSheet?.verses || [] : textParsed.verses;
    if (refs.length === 0) {
      setError("Tidak ada referensi ayat valid untuk diimport.");
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const res = await apiFetch<RelevantVersesImportResponse>(
        `/evaluation/queries/${queryId}/relevant-verses/import`,
        {
          method: "POST",
          body: JSON.stringify({ refs }),
        }
      );
      const st = res.data;
      toast(
        `Import selesai: ${st.inserted} ayat baru, ${st.duplicates} duplikat, ${st.not_found_in_quran} tidak ditemukan.`,
        "success"
      );
      handleClose();
      onImported();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Gagal mengimport ayat relevan."
      );
    } finally {
      setImporting(false);
    }
  }

  const previewVerses =
    mode === "xlsx" ? currentSheet?.verses || [] : textParsed.verses;
  const previewDuplicates =
    mode === "xlsx" ? currentSheet?.duplicates || 0 : textParsed.duplicates;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={`Import Ayat Relevan — "${queryText}"`}
      description="Dukung format Qs.2:255 maupun 2:255 dari file Excel (.xlsx) aman atau teks langsung."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("xlsx");
              setError(null);
            }}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
              mode === "xlsx"
                ? "bg-[var(--primary)] text-white"
                : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            )}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Upload Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("text");
              setError(null);
            }}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
              mode === "text"
                ? "bg-[var(--primary)] text-white"
                : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
            )}
          >
            <FileText className="h-4 w-4" />
            Tempel Teks / CSV
          </button>
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        {mode === "xlsx" ? (
          <div className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg)]/60 p-6 text-center transition-colors hover:border-[var(--primary)]">
              {uploading ? (
                <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
              ) : (
                <Upload className="h-6 w-6 text-[var(--primary)]" />
              )}
              <span className="text-xs font-medium text-[var(--text)]">
                {uploading
                  ? "Memparsing file .xlsx secara aman..."
                  : "Pilih file Excel (.xlsx, maks. 2 MB)"}
              </span>
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={handleFileChange}
              />
            </label>

            {sheets.length > 0 && (
              <div>
                <label
                  htmlFor="eval-xlsx-sheet"
                  className="mb-1 block text-xs font-medium text-[var(--text)]"
                >
                  Pilih Sheet
                </label>
                <select
                  id="eval-xlsx-sheet"
                  value={selectedSheet}
                  onChange={(e) => setSelectedSheet(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
                >
                  {sheets.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.verses.length} ayat unik)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <div>
            <label
              htmlFor="eval-paste-refs"
              className="mb-1 block text-xs font-medium text-[var(--text)]"
            >
              Tempel daftar referensi ayat (dipisah koma, spasi, atau baris baru)
            </label>
            <textarea
              id="eval-paste-refs"
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={"Qs.2:153, Qs.3:200\n8:46\n103:3"}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
        )}

        {previewVerses.length > 0 && (
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 p-3">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
              <span>
                Ayat unik: <strong className="text-[var(--text)]">{previewVerses.length}</strong>
              </span>
              {previewDuplicates > 0 && (
                <span>
                  Duplikat diabaikan:{" "}
                  <strong className="text-amber-600 dark:text-amber-400">
                    {previewDuplicates}
                  </strong>
                </span>
              )}
              {mode === "xlsx" && currentSheet && (
                <span>Sel diperiksa: {currentSheet.total_cells}</span>
              )}
            </div>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pt-1">
              {previewVerses.slice(0, 80).map((ref) => (
                <span
                  key={ref}
                  className="rounded-md bg-[var(--primary-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--primary)]"
                >
                  {ref}
                </span>
              ))}
              {previewVerses.length > 80 && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  +{previewVerses.length - 80} lainnya
                </span>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
          <Button type="button" variant="outline" onClick={handleClose}>
            Batal
          </Button>
          <Button
            type="button"
            disabled={importing || previewVerses.length === 0}
            onClick={handleImport}
          >
            {importing && <Loader2 className="h-4 w-4 animate-spin" />}
            Import {previewVerses.length} Ayat
          </Button>
        </div>
      </div>
    </Modal>
  );
}

