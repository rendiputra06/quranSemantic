"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import {
  formatSourceLabel,
  type LearnEvalMetrics,
} from "@/components/playground/learn/learnContent";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { DIM_LABELS_5D, type RankedExampleVerse } from "@/lib/learningExample5D";
import type {
  MultiViewAggregation,
  SemanticModelInfo,
  WorkedExampleResponse,
  WorkedModelTrace,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

interface SymbolRow {
  symbol: string;
  meaning: string;
  value: string;
}

interface DerivationLine {
  label: string;
  expr: string;
  highlight?: boolean;
}

interface StageDerivation {
  symbols: SymbolRow[];
  steps: Array<{ heading?: string; lines: DerivationLine[] }>;
}

interface FormulaDetailModalProps {
  open: boolean;
  onClose: () => void;
  activeStep: number;
  dataMode: "example" | "real";
  formulaTitle: string;
  formulaBody: string;
  activeData: WorkedExampleResponse | null;
  activeModelTrace: WorkedModelTrace | null;
  threshold: number;
  evalMetrics: LearnEvalMetrics;
  rankedCandidates: RankedExampleVerse[];
  mvsrComparison: Array<{
    id: MultiViewAggregation;
    label: string;
    note: string;
    score: number;
  }>;
  realModelsInfo: SemanticModelInfo[];
}

function SymbolTable({ rows }: { rows: SymbolRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
        1. Nilai Setiap Simbol (Kamus Variabel)
      </p>
      <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
        <table className="w-full text-left text-[11px]">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
            <tr>
              <th className="px-3 py-2">Simbol</th>
              <th className="px-3 py-2">Arti</th>
              <th className="px-3 py-2 text-right">Nilai Aktual</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {rows.map((r, i) => (
              <tr key={`${r.symbol}-${i}`}>
                <td className="whitespace-nowrap px-3 py-1.5 font-mono font-semibold text-[var(--primary)]">
                  {r.symbol}
                </td>
                <td className="px-3 py-1.5 text-[var(--text-muted)]">
                  {r.meaning}
                </td>
                <td className="max-w-[260px] break-all px-3 py-1.5 text-right font-mono font-semibold text-[var(--text)]">
                  {r.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DerivationSteps({
  groups,
}: {
  groups: Array<{ heading?: string; lines: DerivationLine[] }>;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
        2. Substitusi Bertahap (Simbol ke Angka)
      </p>
      <div className="space-y-2.5">
        {groups.map((g, gi) => (
          <div
            key={gi}
            className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3.5 font-mono text-[11px]"
          >
            {g.heading && (
              <p className="mb-1 font-sans text-xs font-bold text-[var(--text)]">
                {g.heading}
              </p>
            )}
            {g.lines.map((line, li) => (
              <div
                key={li}
                className={cn(
                  "flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-2",
                  line.highlight &&
                    "mt-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5"
                )}
              >
                <span className="w-32 shrink-0 font-sans text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  {line.label}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 break-all leading-relaxed",
                    line.highlight
                      ? "text-xs font-bold text-[var(--primary)]"
                      : "text-[var(--text)]"
                  )}
                >
                  {line.expr}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function buildStageDerivation(
  props: FormulaDetailModalProps
): StageDerivation {
  const {
    activeStep,
    dataMode,
    activeData,
    activeModelTrace,
    threshold,
    evalMetrics,
    rankedCandidates,
    realModelsInfo,
  } = props;

  if (activeStep === 1) {
    if (dataMode === "example") {
      return {
        symbols: [
          { symbol: "|D|", meaning: "Jumlah ayat dalam korpus latih", value: "5 ayat" },
          { symbol: "|V|", meaning: "Jumlah kata unik dalam kamus", value: "16 kata" },
          { symbol: "d", meaning: "Jumlah dimensi vektor per kata", value: "5 (Ibadah, Sedekah, Kesabaran, Waktu, Doa)" },
          { symbol: "OOV_glove", meaning: "Kata sengaja kosong pada GloVe", value: "wustha, khusyuk" },
        ],
        steps: [
          {
            heading: "Pembentukan Ruang Vektor Contoh",
            lines: [
              { label: "Bentuk simbol", expr: "Matriks Kamus M ∈ ℝ^(|V| × d) dari |D| ayat" },
              { label: "Ganti simbol", expr: "M ∈ ℝ^(16 × 5) dari 5 ayat contoh" },
              { label: "Sederhanakan", expr: "16 kata × 5 angka = 80 nilai koordinat per model" },
              { label: "Hasil akhir", expr: "3 kamus siap pakai (Word2Vec, FastText, GloVe)", highlight: true },
            ],
          },
        ],
      };
    }

    const baseModels = realModelsInfo.filter((m) => m.id !== "multiview");
    const activeInfo =
      baseModels.find((m) => m.id === activeModelTrace?.model_id) ?? baseModels[0];
    const dCount = activeInfo?.verse_count ?? 6236;
    const vCount = activeInfo?.vocab_size ?? 0;
    const dim = activeInfo?.dimension ?? 0;
    return {
      symbols: [
        { symbol: "Model", meaning: "Model embedding yang disorot", value: activeInfo?.name ?? "-" },
        { symbol: "|D|", meaning: "Jumlah ayat terindeks", value: dCount.toLocaleString("id-ID") },
        { symbol: "|V|", meaning: "Ukuran kosakata pada artefak", value: vCount.toLocaleString("id-ID") },
        { symbol: "d", meaning: "Dimensi vektor per kata dan ayat", value: `${dim}D` },
        { symbol: "Sumber", meaning: "Asal artefak model", value: formatSourceLabel(activeInfo?.source ?? "-") },
      ],
      steps: [
        {
          heading: "Ukuran Matriks Embedding Aktif",
          lines: [
            { label: "Bentuk simbol", expr: "Matriks Ayat E ∈ ℝ^(|D| × d), Kamus M ∈ ℝ^(|V| × d)" },
            { label: "Ganti simbol", expr: `E ∈ ℝ^(${dCount} × ${dim}), M ∈ ℝ^(${vCount} × ${dim})` },
            { label: "Sederhanakan", expr: `Total elemen E = ${(dCount * dim).toLocaleString("id-ID")} float32` },
            { label: "Hasil akhir", expr: `3 model aktif di server (sumber: ${formatSourceLabel(activeInfo?.source ?? "-")})`, highlight: true },
          ],
        },
      ],
    };
  }

  if (!activeData) return { symbols: [], steps: [] };

  if (activeStep === 2) {
    const qp = activeData.query_preprocessing;
    const vp = activeData.verse_preprocessing;
    const qTotal = qp.tokens_all.length;
    const qRem = qp.stopwords_removed.length;
    const qKeep = qp.filtered_tokens.length;
    const qPct = qTotal > 0 ? (qRem / qTotal) * 100 : 0;

    const vTotal = vp.tokens_all.length;
    const vRem = vp.stopwords_removed.length;
    const vKeep = vp.filtered_tokens.length;
    const vPct = vTotal > 0 ? (vRem / vTotal) * 100 : 0;

    return {
      symbols: [
        { symbol: "|T_awal(q)|", meaning: "Jumlah token awal kueri", value: String(qTotal) },
        { symbol: "|Stop(q)|", meaning: "Stopword dibuang dari kueri", value: `${qRem} (${qp.stopwords_removed.join(", ") || "-"})` },
        { symbol: "|T_bersih(q)|", meaning: "Token bermakna kueri tersisa", value: `${qKeep} ([${qp.filtered_tokens.join(", ")}])` },
        { symbol: "|T_awal(v)|", meaning: `Jumlah token awal QS. ${activeData.ref}`, value: String(vTotal) },
        { symbol: "|Stop(v)|", meaning: `Stopword dibuang dari QS. ${activeData.ref}`, value: `${vRem} (${vp.stopwords_removed.join(", ") || "-"})` },
        { symbol: "|T_bersih(v)|", meaning: "Token bermakna ayat tersisa", value: String(vKeep) },
      ],
      steps: [
        {
          heading: `Reduksi Noise Kueri ("${activeData.query}")`,
          lines: [
            { label: "Bentuk simbol", expr: "Noise(q) = (|Stop(q)| / |T_awal(q)|) × 100%" },
            { label: "Ganti simbol", expr: `= (${qRem} / ${qTotal}) × 100%` },
            { label: "Sederhanakan", expr: `= ${(qTotal > 0 ? qRem / qTotal : 0).toFixed(4)} × 100%` },
            { label: "Hasil akhir", expr: `= ${qPct.toFixed(1)}% dibuang, ${qKeep} token diteruskan`, highlight: true },
          ],
        },
        {
          heading: `Reduksi Noise Ayat (QS. ${activeData.ref})`,
          lines: [
            { label: "Bentuk simbol", expr: "Noise(v) = (|Stop(v)| / |T_awal(v)|) × 100%" },
            { label: "Ganti simbol", expr: `= (${vRem} / ${vTotal}) × 100%` },
            { label: "Sederhanakan", expr: `= ${(vTotal > 0 ? vRem / vTotal : 0).toFixed(4)} × 100%` },
            { label: "Hasil akhir", expr: `= ${vPct.toFixed(1)}% dibuang, ${vKeep} token diteruskan`, highlight: true },
          ],
        },
      ],
    };
  }

  if (activeStep === 3 && activeModelTrace && activeModelTrace.ready) {
    const validToks = activeModelTrace.verse_tokens.filter((t) => !t.is_oov);
    const nValid = activeModelTrace.verse_valid_token_count;
    const meanVals = activeModelTrace.verse_mean_preview;
    const rawMag = activeModelTrace.verse_raw_magnitude;
    const finalPreview = activeModelTrace.verse_vector?.values_preview ?? [];
    const hasMore = activeModelTrace.dimension > meanVals.length;
    const d1TokVals = validToks.map((t) => t.values_preview[0] ?? 0);
    const d1Sum = d1TokVals.reduce((a, b) => a + b, 0);
    const d1Mean = meanVals[0] ?? (nValid > 0 ? d1Sum / nValid : 0);
    const sqSumPreview = meanVals.reduce((a, v) => a + v * v, 0);
    const finalD1 = finalPreview[0] ?? (rawMag > 0 ? d1Mean / rawMag : 0);

    const symbols: SymbolRow[] = [
      { symbol: "N_valid", meaning: "Jumlah token ayat terdaftar di kamus", value: String(nValid) },
      { symbol: "N_oov", meaning: "Jumlah token ayat tidak terdaftar (OOV)", value: String(activeModelTrace.verse_oov_token_count) },
      ...validToks.slice(0, 6).map((t, idx) => ({
        symbol: `v_${idx + 1}[d1]`,
        meaning: `Nilai d1 token "${t.token}"`,
        value: (t.values_preview[0] ?? 0).toFixed(4),
      })),
      { symbol: "v_mean[d1]", meaning: "Rata-rata dimensi d1 sebelum normalisasi", value: d1Mean.toFixed(6) },
      { symbol: "||v_mean||", meaning: "Panjang L2 seluruh dimensi", value: rawMag.toFixed(6) },
    ];

    return {
      symbols,
      steps: [
        {
          heading: `A. Mean Pooling Dimensi d1${dataMode === "example" ? ` (${DIM_LABELS_5D[0]})` : ""}`,
          lines: [
            {
              label: "Bentuk simbol",
              expr: `v_mean[d1] = (${validToks.slice(0, 6).map((_, i) => `v_${i + 1}[d1]`).join(" + ")}${validToks.length > 6 ? " + ..." : ""}) / N_valid`,
            },
            {
              label: "Ganti simbol",
              expr: `= (${d1TokVals.slice(0, 6).map((v) => v.toFixed(4)).join(" + ")}${validToks.length > 6 ? " + ..." : ""}) / ${nValid}`,
            },
            {
              label: "Sederhanakan",
              expr: hasMore
                ? `= ${d1Sum.toFixed(4)} / ${nValid}`
                : `= ${d1Sum.toFixed(4)} / ${nValid}`,
            },
            {
              label: "Hasil akhir",
              expr: `v_mean[d1] = ${d1Mean.toFixed(6)}`,
              highlight: true,
            },
          ],
        },
        {
          heading: "B. Magnitudo L2 (Panjang Vektor Mentah)",
          lines: [
            {
              label: "Bentuk simbol",
              expr: `||v_mean|| = √(${meanVals.map((_, i) => `v_mean[d${i + 1}]²`).join(" + ")}${hasMore ? " + ..." : ""})`,
            },
            {
              label: "Ganti simbol",
              expr: `= √(${meanVals.map((v) => `(${v.toFixed(4)})²`).join(" + ")}${hasMore ? " + ..." : ""})`,
            },
            {
              label: "Sederhanakan",
              expr: `= √(${meanVals.map((v) => (v * v).toFixed(4)).join(" + ")}${hasMore ? " + ..." : ""}) = √(${hasMore ? `${sqSumPreview.toFixed(4)} + ...` : sqSumPreview.toFixed(6)})`,
            },
            {
              label: "Hasil akhir",
              expr: `||v_mean|| = ${rawMag.toFixed(6)}`,
              highlight: true,
            },
          ],
        },
        {
          heading: "C. Normalisasi L2 (Contoh Dimensi d1)",
          lines: [
            { label: "Bentuk simbol", expr: "v_final[d1] = v_mean[d1] / ||v_mean||" },
            { label: "Ganti simbol", expr: `= ${d1Mean.toFixed(6)} / ${rawMag.toFixed(6)}` },
            { label: "Sederhanakan", expr: `= ${rawMag > 0 ? (d1Mean / rawMag).toFixed(6) : "0.000000"}` },
            {
              label: "Hasil akhir",
              expr: `v_final[d1] = ${finalD1.toFixed(4)}  (||v_final|| = ${activeModelTrace.verse_vector?.magnitude.toFixed(4) ?? "-"})`,
              highlight: true,
            },
          ],
        },
      ],
    };
  }

  if (
    activeStep === 4 &&
    activeModelTrace &&
    activeModelTrace.cosine_similarity !== null
  ) {
    const dims = activeModelTrace.sample_dims;
    const shown = dims.slice(0, 5);
    const hasMore = activeModelTrace.dimension > shown.length;
    const dot = activeModelTrace.dot_product ?? 0;
    const qNorm = activeModelTrace.query_norm ?? 0;
    const vNorm = activeModelTrace.verse_norm ?? 0;
    const denom = qNorm * vNorm;
    const cos = activeModelTrace.cosine_similarity;
    const deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    const shownSum = shown.reduce((a, r) => a + r.product, 0);

    const symbols: SymbolRow[] = [
      { symbol: "d", meaning: `Dimensi vektor ${activeModelTrace.label}`, value: `${activeModelTrace.dimension}D` },
      ...shown.map((r) => ({
        symbol: `q_${r.dimension}, v_${r.dimension}`,
        meaning: `Pasangan nilai d${r.dimension}${dataMode === "example" ? ` (${DIM_LABELS_5D[r.dimension - 1]})` : ""}`,
        value: `${r.query_val.toFixed(4)} , ${r.verse_val.toFixed(4)}`,
      })),
      { symbol: "Σ (q_i · v_i)", meaning: "Total perkalian titik (Dot Product)", value: dot.toFixed(6) },
      { symbol: "||q||", meaning: "Panjang L2 vektor kueri", value: qNorm.toFixed(6) },
      { symbol: "||v||", meaning: "Panjang L2 vektor ayat", value: vNorm.toFixed(6) },
    ];

    return {
      symbols,
      steps: [
        {
          heading: `Substitusi Rumus Cosine (${activeModelTrace.label})`,
          lines: [
            {
              label: "Bentuk simbol",
              expr: `Cosine(q, v) = (${shown.map((r) => `q_${r.dimension}·v_${r.dimension}`).join(" + ")}${hasMore ? " + ..." : ""}) / (||q|| · ||v||)`,
            },
            {
              label: "Ganti simbol",
              expr: `= (${shown.map((r) => `(${r.query_val.toFixed(4)}×${r.verse_val.toFixed(4)})`).join(" + ")}${hasMore ? " + ..." : ""}) / (${qNorm.toFixed(4)} × ${vNorm.toFixed(4)})`,
            },
            {
              label: "Perkalian",
              expr: `= (${shown.map((r) => (r.product >= 0 ? r.product.toFixed(4) : `(${r.product.toFixed(4)})`)).join(" + ")}${hasMore ? " + ..." : ""}) / ${denom.toFixed(6)}`,
            },
            {
              label: "Sederhanakan",
              expr: `= ${hasMore ? `${dot.toFixed(6)} (5D awal = ${shownSum.toFixed(4)})` : dot.toFixed(6)} / ${denom.toFixed(6)}`,
            },
            {
              label: "Hasil akhir",
              expr: `= ${cos.toFixed(4)}   (sudut θ = arccos(${cos.toFixed(4)}) = ${deg.toFixed(1)}°)`,
              highlight: true,
            },
          ],
        },
      ],
    };
  }

  if (activeStep === 5) {
    const method = activeData.aggregation.method;
    const weights = activeData.aggregation.weights;
    const byId = Object.fromEntries(activeData.models.map((m) => [m.model_id, m]));
    const w1 = weights.word2vec ?? 1;
    const w2 = weights.fasttext ?? 1;
    const w3 = weights.glove ?? 1;
    const s1 = byId.word2vec?.cosine_similarity ?? 0;
    const s2 = byId.fasttext?.cosine_similarity ?? 0;
    const s3 = byId.glove?.cosine_similarity ?? 0;
    const bonus = activeData.aggregation.voting_applied
      ? activeData.aggregation.voting_bonus
      : 0;
    const strong = activeData.aggregation.strong_model_count;
    const finalScore = activeData.aggregation.final_score;

    const symbols: SymbolRow[] = [
      { symbol: "w_w2v, s_w2v", meaning: "Bobot dan skor Cosine Word2Vec", value: `${w1.toFixed(1)} , ${s1.toFixed(4)}` },
      { symbol: "w_ft, s_ft", meaning: "Bobot dan skor Cosine FastText", value: `${w2.toFixed(1)} , ${s2.toFixed(4)}` },
      { symbol: "w_gv, s_gv", meaning: "Bobot dan skor Cosine GloVe", value: `${w3.toFixed(1)} , ${s3.toFixed(4)}` },
      { symbol: "strong_count", meaning: "Jumlah model dengan skor ≥ 0.25", value: `${strong} dari 3 model` },
      { symbol: "bonus_voting", meaning: "Bonus jika strong_count ≥ 2", value: `+${bonus.toFixed(2)} (${activeData.aggregation.voting_applied ? "aktif" : "tidak aktif"})` },
    ];

    let lines: DerivationLine[];
    if (method === "rank_fusion") {
      const maxRank = dataMode === "example" ? 5 : 90;
      const r1 = byId.word2vec?.rank_in_corpus;
      const r2 = byId.fasttext?.rank_in_corpus;
      const r3 = byId.glove?.rank_in_corpus;
      const p1 = r1 && r1 <= maxRank ? maxRank - (r1 - 1) : 0;
      const p2 = r2 && r2 <= maxRank ? maxRank - (r2 - 1) : 0;
      const p3 = r3 && r3 <= maxRank ? maxRank - (r3 - 1) : 0;
      const sumW = w1 + w2 + w3;
      const num = w1 * p1 + w2 * p2 + w3 * p3;
      const denom = maxRank * Math.max(sumW, 1e-6);
      symbols.push({ symbol: "max_rank", meaning: "Batas peringkat Rank Fusion", value: String(maxRank) });
      symbols.push({ symbol: "r_w2v, r_ft, r_gv", meaning: "Peringkat ayat (0-based bila ≤ max_rank)", value: `${r1 ?? "-"}, ${r2 ?? "-"}, ${r3 ?? "-"}` });
      lines = [
        { label: "Bentuk simbol", expr: "Score = (w_w2v·(max-r_w2v) + w_ft·(max-r_ft) + w_gv·(max-r_gv)) / (max · (w_w2v+w_ft+w_gv))" },
        { label: "Ganti simbol", expr: `= (${w1.toFixed(1)}×${p1} + ${w2.toFixed(1)}×${p2} + ${w3.toFixed(1)}×${p3}) / (${maxRank} × (${w1.toFixed(1)}+${w2.toFixed(1)}+${w3.toFixed(1)}))` },
        { label: "Sederhanakan", expr: `= ${num.toFixed(2)} / ${denom.toFixed(2)}` },
        { label: "Hasil akhir", expr: `= ${finalScore.toFixed(4)}`, highlight: true },
      ];
    } else if (method === "concatenation") {
      const wNorm = Math.sqrt(w1 * w1 + w2 * w2 + w3 * w3);
      const activeCount = [byId.word2vec, byId.fasttext, byId.glove].filter((m) => m?.query_vector).length || 1;
      const kSqrt = Math.sqrt(activeCount);
      const num = w1 * s1 + w2 * s2 + w3 * s3;
      symbols.push({ symbol: "||w_aktif||", meaning: "Panjang L2 bobot model aktif", value: wNorm.toFixed(4) });
      symbols.push({ symbol: "k", meaning: "Jumlah model aktif (non-OOV)", value: String(activeCount) });
      lines = [
        { label: "Bentuk simbol", expr: "Score = (w_w2v·s_w2v + w_ft·s_ft + w_gv·s_gv) / (||w_aktif|| · √k)" },
        { label: "Ganti simbol", expr: `= (${w1.toFixed(1)}×${s1.toFixed(4)} + ${w2.toFixed(1)}×${s2.toFixed(4)} + ${w3.toFixed(1)}×${s3.toFixed(4)}) / (${wNorm.toFixed(4)} × √${activeCount})` },
        { label: "Sederhanakan", expr: `= ${num.toFixed(4)} / ${(wNorm * kSqrt).toFixed(4)}` },
        { label: "Hasil akhir", expr: `= ${finalScore.toFixed(4)}`, highlight: true },
      ];
    } else {
      const active = [
        { w: w1, s: s1 },
        { w: w2, s: s2 },
        { w: w3, s: s3 },
      ].filter((p) => p.s > 0);
      const num = active.reduce((a, p) => a + p.w * p.s, 0);
      const denom = active.reduce((a, p) => a + p.w, 0);
      const avg = denom > 1e-6 ? num / denom : 0;
      lines = [
        { label: "Bentuk simbol", expr: "Score = ((w_w2v·s_w2v + w_ft·s_ft + w_gv·s_gv) / (w_w2v+w_ft+w_gv)) + bonus_voting" },
        { label: "Ganti simbol", expr: `= ((${w1.toFixed(1)}×${s1.toFixed(4)} + ${w2.toFixed(1)}×${s2.toFixed(4)} + ${w3.toFixed(1)}×${s3.toFixed(4)}) / (${w1.toFixed(1)}+${w2.toFixed(1)}+${w3.toFixed(1)})) + ${bonus.toFixed(2)}` },
        { label: "Sederhanakan", expr: `= (${num.toFixed(4)} / ${denom.toFixed(1)}) + ${bonus.toFixed(2)} = ${avg.toFixed(4)} + ${bonus.toFixed(2)}` },
        { label: "Hasil akhir", expr: `= min(${(avg + bonus).toFixed(4)}, 1.0000) = ${finalScore.toFixed(4)}`, highlight: true },
      ];
    }

    return {
      symbols,
      steps: [{ heading: `Substitusi Metode ${method}`, lines }],
    };
  }

  if (activeStep === 6) {
    const score = activeData.aggregation.final_score;
    const isRel = score >= threshold;
    const passed = rankedCandidates.filter((r) => r.similarity >= threshold);
    const failed = rankedCandidates.filter((r) => r.similarity < threshold);
    return {
      symbols: [
        { symbol: "Skor_akhir", meaning: `Skor MVSR ayat sampel QS. ${activeData.ref}`, value: score.toFixed(4) },
        { symbol: "θ", meaning: "Threshold (ambang batas keputusan)", value: threshold.toFixed(2) },
        { symbol: "N_kandidat", meaning: "Total ayat kandidat dievaluasi", value: String(rankedCandidates.length) },
        { symbol: "N_lolos", meaning: "Jumlah ayat dengan skor ≥ θ", value: String(passed.length) },
        { symbol: "N_gugur", meaning: "Jumlah ayat dengan skor < θ", value: String(failed.length) },
      ],
      steps: [
        {
          heading: `Keputusan Ayat Sampel QS. ${activeData.ref}`,
          lines: [
            { label: "Bentuk simbol", expr: "Relevan(q, v) = 1 jika Skor_akhir ≥ θ , selainnya 0" },
            { label: "Ganti simbol", expr: `Cek: ${score.toFixed(4)} ${isRel ? "≥" : "<"} ${threshold.toFixed(2)}` },
            { label: "Hasil akhir", expr: isRel ? "Relevan = 1 (LOLOS sebagai hasil pencarian)" : "Relevan = 0 (GUGUR / disaring keluar)", highlight: true },
          ],
        },
      ],
    };
  }

  // Step 7: Evaluation
  const { tp, fp, fn, tn, precision, recall, f1 } = evalMetrics;
  const pDen = tp + fp;
  const rDen = tp + fn;
  const f1Num = 2 * (precision * recall);
  const f1Den = precision + recall;

  return {
    symbols: [
      { symbol: "TP", meaning: "True Positive (lolos dan ada di kunci jawaban)", value: String(tp) },
      { symbol: "FP", meaning: "False Positive (lolos tetapi bukan kunci)", value: String(fp) },
      { symbol: "FN", meaning: "False Negative (kunci tetapi gugur/terlewat)", value: String(fn) },
      { symbol: "TN", meaning: "True Negative (bukan kunci dan gugur)", value: String(tn) },
      { symbol: "θ", meaning: "Threshold yang menghasilkan TP/FP/FN/TN", value: threshold.toFixed(2) },
    ],
    steps: [
      {
        heading: "A. Precision (Ketepatan Hasil)",
        lines: [
          { label: "Bentuk simbol", expr: "Precision = TP / (TP + FP)" },
          { label: "Ganti simbol", expr: `= ${tp} / (${tp} + ${fp})` },
          { label: "Sederhanakan", expr: `= ${tp} / ${pDen}` },
          { label: "Hasil akhir", expr: `= ${precision.toFixed(4)}`, highlight: true },
        ],
      },
      {
        heading: "B. Recall (Kelengkapan Temuan)",
        lines: [
          { label: "Bentuk simbol", expr: "Recall = TP / (TP + FN)" },
          { label: "Ganti simbol", expr: `= ${tp} / (${tp} + ${fn})` },
          { label: "Sederhanakan", expr: `= ${tp} / ${rDen}` },
          { label: "Hasil akhir", expr: `= ${recall.toFixed(4)}`, highlight: true },
        ],
      },
      {
        heading: "C. F1-Score (Keseimbangan Precision dan Recall)",
        lines: [
          { label: "Bentuk simbol", expr: "F1 = 2 × (Precision × Recall) / (Precision + Recall)" },
          { label: "Ganti simbol", expr: `= 2 × (${precision.toFixed(4)} × ${recall.toFixed(4)}) / (${precision.toFixed(4)} + ${recall.toFixed(4)})` },
          { label: "Sederhanakan", expr: `= ${f1Num.toFixed(4)} / ${f1Den.toFixed(4)}` },
          { label: "Hasil akhir", expr: `= ${f1.toFixed(4)}`, highlight: true },
        ],
      },
    ],
  };
}

function buildCopyText(
  props: FormulaDetailModalProps,
  derivation: StageDerivation
): string {
  const lines = [
    `Hitungan Lengkap Tahap ${props.activeStep}: ${props.formulaTitle}`,
    `Mode: ${props.dataMode === "example" ? "Contoh 5D" : "Data Asli"}`,
    `Rumus Umum: ${props.formulaBody}`,
    "",
    "1. Nilai Setiap Simbol:",
    ...derivation.symbols.map((s) => `- ${s.symbol} (${s.meaning}) = ${s.value}`),
    "",
    "2. Substitusi Bertahap:",
  ];

  for (const g of derivation.steps) {
    if (g.heading) lines.push(g.heading);
    for (const l of g.lines) {
      lines.push(`  ${l.label}: ${l.expr}`);
    }
  }
  return lines.join("\n");
}

export function FormulaDetailModal(props: FormulaDetailModalProps) {
  const {
    open,
    onClose,
    activeStep,
    dataMode,
    formulaTitle,
    formulaBody,
    activeData,
    activeModelTrace,
    threshold,
    evalMetrics,
    rankedCandidates,
    mvsrComparison,
    realModelsInfo,
  } = props;
  const [copied, setCopied] = useState(false);

  const derivation = buildStageDerivation(props);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildCopyText(props, derivation));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  }

  const passedList = rankedCandidates.filter((r) => r.similarity >= threshold);
  const failedList = rankedCandidates.filter((r) => r.similarity < threshold);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Hitungan Lengkap Tahap ${activeStep}`}
      description={`${formulaTitle} (${
        dataMode === "example" ? "Mode Contoh 5D" : "Mode Data Asli"
      })`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5 text-xs">
        {/* General Formula */}
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-slate-950 p-3.5 font-mono">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Rumus Umum
            </p>
            <p className="mt-1 break-words leading-relaxed text-emerald-300">
              {formulaBody}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopy}
            className="shrink-0 border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Tersalin
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Salin Rincian
              </>
            )}
          </Button>
        </div>

        {/* 1. Symbol dictionary */}
        <SymbolTable rows={derivation.symbols} />

        {/* 2. Step-by-step symbolic-to-numeric substitution */}
        <DerivationSteps groups={derivation.steps} />

        {/* 3. Supporting tables / lists */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            3. Tabel dan Daftar Pendukung
          </p>

          {activeStep === 1 ? (
            dataMode === "example" ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3.5 text-[var(--text-muted)]">
                Pada GloVe contoh, kata{" "}
                <code className="font-mono text-red-600 dark:text-red-400">
                  wustha
                </code>{" "}
                dan{" "}
                <code className="font-mono text-red-600 dark:text-red-400">
                  khusyuk
                </code>{" "}
                sengaja dikosongkan agar perilaku OOV pada GloVe bisa
                dibandingkan dengan FastText.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2">Model</th>
                      <th className="px-3 py-2">Sumber</th>
                      <th className="px-3 py-2 text-right">Dimensi</th>
                      <th className="px-3 py-2 text-right">Kosakata</th>
                      <th className="px-3 py-2 text-right">Ayat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {realModelsInfo
                      .filter((m) => m.id !== "multiview")
                      .map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2 font-sans font-semibold text-[var(--text)]">
                            {m.name}
                          </td>
                          <td className="px-3 py-2">
                            {formatSourceLabel(m.source ?? "-")}
                          </td>
                          <td className="px-3 py-2 text-right">{m.dimension}D</td>
                          <td className="px-3 py-2 text-right">
                            {m.vocab_size.toLocaleString("id-ID")}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {m.verse_count.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )
          ) : !activeData ? (
            <p className="text-[var(--text-muted)]">
              Belum ada data aktif untuk ditampilkan.
            </p>
          ) : activeStep === 2 ? (
            <div className="grid gap-3 sm:grid-cols-2 font-mono text-[11px]">
              <div className="space-y-1 rounded-xl border border-[var(--border)] p-3">
                <p className="font-sans text-xs font-bold text-[var(--text)]">
                  Token Kueri
                </p>
                <p className="text-[var(--text-muted)]">
                  Awal: [{activeData.query_preprocessing.tokens_all.join(", ")}]
                </p>
                <p className="text-amber-700 dark:text-amber-400">
                  Dibuang: [{activeData.query_preprocessing.stopwords_removed.join(", ") || "-"}]
                </p>
                <p className="font-semibold text-[var(--primary)]">
                  Bersih: [{activeData.query_preprocessing.filtered_tokens.join(", ")}]
                </p>
              </div>
              <div className="space-y-1 rounded-xl border border-[var(--border)] p-3">
                <p className="font-sans text-xs font-bold text-[var(--text)]">
                  Token QS. {activeData.ref}
                </p>
                <p className="text-[var(--text-muted)]">
                  Awal: [{activeData.verse_preprocessing.tokens_all.join(", ")}]
                </p>
                <p className="text-amber-700 dark:text-amber-400">
                  Dibuang: [{activeData.verse_preprocessing.stopwords_removed.join(", ") || "-"}]
                </p>
                <p className="font-semibold text-[var(--primary)]">
                  Bersih: [{activeData.verse_preprocessing.filtered_tokens.join(", ")}]
                </p>
              </div>
            </div>
          ) : activeStep === 3 && activeModelTrace && activeModelTrace.ready ? (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Dimensi</th>
                    <th className="px-3 py-2 text-right">v_mean[i]</th>
                    <th className="px-3 py-2 text-right">v_mean[i]²</th>
                    <th className="px-3 py-2 text-right">
                      v_final[i] (÷ {activeModelTrace.verse_raw_magnitude.toFixed(4)})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {activeModelTrace.verse_mean_preview.map((mv, idx) => {
                    const normVal =
                      activeModelTrace.verse_vector?.values_preview[idx] ??
                      (activeModelTrace.verse_raw_magnitude > 0
                        ? mv / activeModelTrace.verse_raw_magnitude
                        : 0);
                    return (
                      <tr key={idx}>
                        <td className="px-3 py-1.5 font-semibold text-[var(--text)]">
                          d{idx + 1}
                          {dataMode === "example" && ` (${DIM_LABELS_5D[idx]})`}
                        </td>
                        <td className="px-3 py-1.5 text-right">{mv.toFixed(6)}</td>
                        <td className="px-3 py-1.5 text-right">{(mv * mv).toFixed(6)}</td>
                        <td className="px-3 py-1.5 text-right font-semibold text-[var(--primary)]">
                          {normVal.toFixed(6)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : activeStep === 4 && activeModelTrace && activeModelTrace.cosine_similarity !== null ? (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Dimensi</th>
                    <th className="px-3 py-2 text-right">q_i</th>
                    <th className="px-3 py-2 text-right">v_i</th>
                    <th className="px-3 py-2 text-right">q_i × v_i</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {activeModelTrace.sample_dims.map((row) => (
                    <tr key={row.dimension}>
                      <td className="px-3 py-1.5 font-semibold text-[var(--text)]">
                        d{row.dimension}
                        {dataMode === "example" && ` (${DIM_LABELS_5D[row.dimension - 1]})`}
                      </td>
                      <td className="px-3 py-1.5 text-right">{row.query_val.toFixed(6)}</td>
                      <td className="px-3 py-1.5 text-right">{row.verse_val.toFixed(6)}</td>
                      <td
                        className={cn(
                          "px-3 py-1.5 text-right font-semibold",
                          row.product >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        )}
                      >
                        {row.product >= 0 ? "+" : ""}
                        {row.product.toFixed(6)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeStep === 5 ? (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Strategi</th>
                    <th className="px-3 py-2">Catatan</th>
                    <th className="px-3 py-2 text-right">Skor Akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {mvsrComparison.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        row.id === activeData.aggregation.method
                          ? "bg-[var(--primary-soft)]/35"
                          : ""
                      }
                    >
                      <td className="px-3 py-2 font-semibold">{row.label}</td>
                      <td className="px-3 py-2 text-[var(--text-muted)]">{row.note}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[var(--primary)]">
                        {row.score.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeStep === 6 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Lolos ({passedList.length} ayat ≥ {threshold.toFixed(2)})
                </p>
                <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {passedList.map((r) => `${r.ref} (${r.similarity.toFixed(4)})`).join(", ") || "-"}
                </p>
              </div>
              <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3">
                <p className="font-semibold text-red-600 dark:text-red-400">
                  Gugur ({failedList.length} ayat &lt; {threshold.toFixed(2)})
                </p>
                <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {failedList.map((r) => `${r.ref} (${r.similarity.toFixed(4)})`).join(", ") || "-"}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 font-mono text-[11px]">
              <div className="rounded-lg border border-emerald-500/30 p-2.5">
                <p className="font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                  TP ({evalMetrics.tp})
                </p>
                <p className="mt-1 text-[var(--text-muted)]">
                  {evalMetrics.tpList.join(", ") || "-"}
                </p>
              </div>
              <div className="rounded-lg border border-amber-500/30 p-2.5">
                <p className="font-sans font-semibold text-amber-700 dark:text-amber-400">
                  FP ({evalMetrics.fp})
                </p>
                <p className="mt-1 text-[var(--text-muted)]">
                  {evalMetrics.fpList.join(", ") || "-"}
                </p>
              </div>
              <div className="rounded-lg border border-red-500/30 p-2.5">
                <p className="font-sans font-semibold text-red-600 dark:text-red-400">
                  FN ({evalMetrics.fn})
                </p>
                <p className="mt-1 text-[var(--text-muted)]">
                  {evalMetrics.fnList.join(", ") || "-"}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border)] p-2.5">
                <p className="font-sans font-semibold text-[var(--text-muted)]">
                  TN ({evalMetrics.tn})
                </p>
                <p className="mt-1 text-[var(--text-muted)]">
                  {evalMetrics.tnList.join(", ") || "-"}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
