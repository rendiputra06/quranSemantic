"use client";

import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

interface AnimNode {
  label: string;
  sub: string;
  caption: string;
}

function getStageNodes(
  step: number,
  opts: {
    dataMode: "example" | "real";
    activeModelLabel?: string;
    threshold?: number;
    mvsrScore?: number;
  }
): AnimNode[] {
  const mLabel = opts.activeModelLabel ?? "Model";
  const thr = (opts.threshold ?? 0.5).toFixed(2);
  const mvsr =
    opts.mvsrScore !== undefined ? opts.mvsrScore.toFixed(4) : "0.0000";

  switch (step) {
    case 1:
      return [
        {
          label: "Teks Korpus",
          sub: opts.dataMode === "example" ? "5 ayat mini" : "6.236 ayat",
          caption: "Sistem membaca seluruh kumpulan kalimat terjemahan ayat.",
        },
        {
          label: "Konteks / n-gram",
          sub: mLabel,
          caption:
            "Kata dipasangkan dengan tetangga lokal, dipecah sub-kata, atau dihitung ko-okurensi global.",
        },
        {
          label: "Pembobotan",
          sub: "PPMI / TF-IDF / Log",
          caption:
            "Hubungan yang kuat antar kata diberi skor lebih tinggi dibanding kemunculan kebetulan.",
        },
        {
          label: "Vektor Kata",
          sub: opts.dataMode === "example" ? "5 dimensi" : "padat (D-dim)",
          caption:
            "Setiap kata memiliki koordinat angka tetap untuk pencarian.",
        },
      ];
    case 2:
      return [
        {
          label: "Teks Mentah",
          sub: "Kueri & Ayat",
          caption: "Kalimat asli masih bercampur huruf kapital, tanda baca, dan kata sambung.",
        },
        {
          label: "Lowercase",
          sub: "huruf kecil",
          caption: "Semua huruf diseragamkan kecil agar 'Salat' dan 'salat' dianggap sama.",
        },
        {
          label: "Buang Stopword",
          sub: "saring noise",
          caption:
            "Kata umum seperti 'dan', 'yang', dan 'dengan' dihapus.",
        },
        {
          label: "Token Bermakna",
          sub: "siap diproses",
          caption:
            "Hanya kata inti yang diteruskan ke tahap pembentukan vektor angka.",
        },
      ];
    case 3:
      return [
        {
          label: "Vektor Kata",
          sub: "Lookup kamus",
          caption: "Tiap token bermakna diambil angka vektornya; kata asing ditandai OOV.",
        },
        {
          label: "Mean Pooling",
          sub: "rata-rata / N_valid",
          caption:
            "Seluruh vektor kata valid dirata-ratakan per kolom menjadi 1 vektor sementara.",
        },
        {
          label: "Hitung ||v||",
          sub: "panjang L2",
          caption:
            "Panjang vektor sementara dihitung memakai akar jumlah kuadrat tiap dimensinya.",
        },
        {
          label: "L2 Norm = 1.0",
          sub: "skala seragam",
          caption:
            "Setiap elemen dibagi ||v|| agar semua ayat punya panjang seragam 1.0000.",
        },
      ];
    case 4:
      return [
        {
          label: "Vektor q & v",
          sub: mLabel,
          caption: "Vektor kueri (q) dan vektor ayat (v) disejajarkan dimensi per dimensi.",
        },
        {
          label: "Kali qᵢ × vᵢ",
          sub: "per dimensi",
          caption: "Angka di posisi yang sama dikalikan satu per satu untuk tiap dimensi.",
        },
        {
          label: "Jumlahkan Σ",
          sub: "dot product",
          caption: "Semua hasil kali dijumlahkan untuk memperoleh nilai Dot Product.",
        },
        {
          label: "Skor Cosine",
          sub: "0.00 – 1.00",
          caption:
            "Dot Product dibagi (||q|| × ||v||) menghasilkan skor kemiripan sudut cos(θ).",
        },
      ];
    case 5:
      return [
        {
          label: "W2V · FT · GloVe",
          sub: "3 skor terpisah",
          caption: "Ketiga skor Cosine dari Tahap 4 dikumpulkan untuk ayat yang sama.",
        },
        {
          label: "Bobot wₘ",
          sub: "prioritas model",
          caption: "Setiap model dikalikan bobot sesuai kontribusi yang diinginkan.",
        },
        {
          label: "Cek Voting",
          sub: "syarat ≥ 0.25",
          caption: "Jika minimal 2 model memberi skor ≥ 0.25, bonus voting dapat ditambahkan.",
        },
        {
          label: "Skor MVSR",
          sub: mvsr,
          caption: `Hasil penggabungan menghasilkan satu skor akhir terpadu (${mvsr}).`,
        },
      ];
    case 6:
      return [
        {
          label: "Skor Kandidat",
          sub: "hasil MVSR",
          caption: "Daftar ayat kandidat datang membawa skor kemiripan akhir masing-masing.",
        },
        {
          label: "Gerbang θ",
          sub: `batas ${thr}`,
          caption: `Setiap skor dibandingkan langsung terhadap ambang batas θ = ${thr}.`,
        },
        {
          label: "≥ θ Lolos",
          sub: "Relevan",
          caption: `Ayat dengan skor ≥ ${thr} dinyatakan relevan dan tampil di hasil pencarian.`,
        },
        {
          label: "< θ Gugur",
          sub: "Diabaikan",
          caption: `Ayat dengan skor < ${thr} disaring keluar agar hasil tetap fokus.`,
        },
      ];
    default:
      return [
        {
          label: "Hasil vs Kunci",
          sub: "Ground Truth",
          caption: "Ayat yang lolos dibandingkan dengan daftar kunci jawaban yang benar.",
        },
        {
          label: "TP / FP / FN",
          sub: "Confusion Matrix",
          caption: "Setiap ayat dikelompokkan ke Benar (TP), Salah Masuk (FP), Terlewat (FN), atau TN.",
        },
        {
          label: "P & R",
          sub: "Precision & Recall",
          caption: "Hitung ketepatan hasil (Precision) dan kelengkapan temuan (Recall).",
        },
        {
          label: "F1-Score",
          sub: "keseimbangan",
          caption: "Gabungkan Precision dan Recall menjadi satu skor mutu akhir (F1-Score).",
        },
      ];
  }
}

export function StageAnimationBanner({
  step,
  dataMode,
  activeModelLabel,
  threshold,
  mvsrScore,
}: {
  step: number;
  dataMode: "example" | "real";
  activeModelLabel?: string;
  threshold?: number;
  mvsrScore?: number;
}) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    setFrame(0);
  }, [step]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setFrame((prev) => (prev + 1) % 4);
    }, 1500);
    return () => window.clearInterval(id);
  }, [playing, step]);

  const nodes = getStageNodes(step, {
    dataMode,
    activeModelLabel,
    threshold,
    mvsrScore,
  });
  const activeCaption = nodes[frame]?.caption ?? "";

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
          <span
            className={cn(
              "inline-block h-2 w-2 rounded-full bg-emerald-500",
              playing ? "animate-pulse" : "opacity-40"
            )}
          />
          Animasi Alur Tahap {step}
        </div>
        <button
          type="button"
          onClick={() => setPlaying((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text)] cursor-pointer"
        >
          {playing ? (
            <>
              <Pause className="h-3 w-3" />
              Jeda
            </>
          ) : (
            <>
              <Play className="h-3 w-3" />
              Putar
            </>
          )}
        </button>
      </div>

      <div className="flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center sm:gap-1">
        {nodes.map((node, idx) => {
          const isLit = frame === idx;
          const isPassed = idx < frame;
          return (
            <div
              key={`${step}-${node.label}`}
              className="flex flex-1 flex-col items-center sm:flex-row"
            >
              <button
                type="button"
                onClick={() => setFrame(idx)}
                className={cn(
                  "w-full flex-1 rounded-lg border px-2.5 py-2 text-center transition-all duration-300 cursor-pointer",
                  isLit
                    ? "scale-[1.03] border-[var(--primary)] bg-[var(--primary-soft)]/80 shadow-sm ring-1 ring-[var(--primary)]/30"
                    : isPassed
                      ? "border-emerald-500/40 bg-[var(--surface)]"
                      : "border-[var(--border)] bg-[var(--surface)] opacity-70"
                )}
              >
                <p
                  className={cn(
                    "truncate text-[11px] font-bold",
                    isLit ? "text-[var(--primary)]" : "text-[var(--text)]"
                  )}
                >
                  {idx + 1}. {node.label}
                </p>
                <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                  {node.sub}
                </p>
              </button>

              {idx < nodes.length - 1 && (
                <>
                  {/* Horizontal arrow (desktop) */}
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    aria-hidden="true"
                    className={cn(
                      "hidden shrink-0 transition-colors sm:block",
                      frame === idx
                        ? "animate-pulse text-[var(--primary)]"
                        : isPassed
                          ? "text-emerald-500/80"
                          : "text-[var(--border)]"
                    )}
                  >
                    <line
                      x1="1"
                      y1="9"
                      x2="13"
                      y2="9"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <polygon points="11,5 17,9 11,13" fill="currentColor" />
                  </svg>
                  {/* Vertical arrow (mobile) */}
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    aria-hidden="true"
                    className={cn(
                      "my-0.5 shrink-0 sm:hidden",
                      frame === idx
                        ? "animate-pulse text-[var(--primary)]"
                        : isPassed
                          ? "text-emerald-500/80"
                          : "text-[var(--border)]"
                    )}
                  >
                    <line
                      x1="7"
                      y1="0"
                      x2="7"
                      y2="9"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <polygon points="4,8 10,8 7,13" fill="currentColor" />
                  </svg>
                </>
              )}
            </div>
          );
        })}
      </div>

      <p className="rounded-md bg-[var(--surface)] px-3 py-1.5 text-[11px] leading-snug text-[var(--text-muted)]">
        <span className="font-mono font-semibold text-[var(--primary)]">
          [{frame + 1}/4]
        </span>{" "}
        {activeCaption}
      </p>
    </div>
  );
}
