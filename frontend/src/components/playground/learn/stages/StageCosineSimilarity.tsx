"use client";

import { CosineAngleSvg } from "@/components/playground/CosineAngleSvg";
import { SubStepBlock } from "@/components/playground/learn/SubStepBlock";
import { DIM_LABELS_5D } from "@/lib/learningExample5D";
import type {
  BaseModelType,
  WorkedExampleResponse,
  WorkedModelTrace,
} from "@/lib/types/api";
import { cn } from "@/lib/utils";

export function StageCosineSimilarity({
  dataMode,
  activeData,
  activeModelTab,
  onSelectModelTab,
  activeModelTrace,
  dimView,
  onSelectDimView,
}: {
  dataMode: "example" | "real";
  activeData: WorkedExampleResponse;
  activeModelTab: BaseModelType;
  onSelectModelTab: (model: BaseModelType) => void;
  activeModelTrace: WorkedModelTrace | null;
  dimView: "first10" | "top8";
  onSelectDimView: (view: "first10" | "top8") => void;
}) {
  return (
    <div className="flex flex-col">
      <SubStepBlock
        code="4.1"
        title="Perbandingan Skor 3 Model secara Terpisah"
        description="Setiap model menghitung kemiripan di ruang vektornya sendiri. Klik salah satu kartu untuk memeriksa detail sudut dan perkaliannya."
        isLast={
          !activeModelTrace || activeModelTrace.cosine_similarity === null
        }
      >
        <div className="grid gap-3 md:grid-cols-3">
          {activeData.models.map((m) => (
            <button
              key={m.model_id}
              type="button"
              onClick={() => onSelectModelTab(m.model_id)}
              className={cn(
                "rounded-xl border p-3.5 text-left transition-colors cursor-pointer",
                activeModelTab === m.model_id
                  ? "border-[var(--primary)] bg-[var(--primary-soft)]/35"
                  : "border-[var(--border)] hover:bg-[var(--surface-muted)]/60"
              )}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text)]">
                  {m.label}
                </span>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  {m.rank_in_corpus ? `#${m.rank_in_corpus}` : "OOV"}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-3xl font-extrabold text-[var(--primary)]">
                {m.cosine_similarity !== null
                  ? m.cosine_similarity.toFixed(4)
                  : "OOV"}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">
                dot {m.dot_product?.toFixed(4) ?? "-"} / (
                {m.query_norm?.toFixed(2) ?? "-"}×
                {m.verse_norm?.toFixed(2) ?? "-"})
              </p>
            </button>
          ))}
        </div>
      </SubStepBlock>

      {activeModelTrace && activeModelTrace.cosine_similarity !== null && (
        <>
          <SubStepBlock
            code="4.2"
            title={`Visualisasi Sudut Geometris (${activeModelTrace.label})`}
            description="Sudut yang makin kecil antara vektor kueri dan vektor ayat menghasilkan nilai Cosine mendekati 1.0000."
          >
            <CosineAngleSvg
              cosine={activeModelTrace.cosine_similarity}
              modelLabel={activeModelTrace.label}
              verseRef={activeData.ref}
            />
          </SubStepBlock>

          <SubStepBlock
            code="4.3"
            title={`Perkalian per Dimensi (${activeModelTrace.label}, ${activeModelTrace.dimension}D)`}
            description="Setiap elemen q_i dikalikan v_i pada posisi yang sama, lalu seluruh hasilnya dijumlahkan untuk memperoleh Dot Product."
            isLast
          >
            <div className="space-y-2">
              {dataMode === "real" && (
                <div className="flex justify-end">
                  <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onSelectDimView("first10")}
                      className={cn(
                        "rounded-md px-2 py-0.5 font-medium cursor-pointer",
                        dimView === "first10"
                          ? "bg-[var(--surface)] text-[var(--primary)]"
                          : "text-[var(--text-muted)]"
                      )}
                    >
                      d1–d10
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectDimView("top8")}
                      className={cn(
                        "rounded-md px-2 py-0.5 font-medium cursor-pointer",
                        dimView === "top8"
                          ? "bg-[var(--surface)] text-[var(--primary)]"
                          : "text-[var(--text-muted)]"
                      )}
                    >
                      Top-8
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2">Dimensi</th>
                      <th className="px-3 py-2 text-right">q_i (Kueri)</th>
                      <th className="px-3 py-2 text-right">v_i (Ayat)</th>
                      <th className="px-3 py-2 text-right">q_i × v_i</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {(dataMode === "example" || dimView === "first10"
                      ? activeModelTrace.sample_dims
                      : activeModelTrace.top_contributions
                    ).map((row) => (
                      <tr key={row.dimension}>
                        <td className="px-3 py-1.5 font-semibold text-[var(--text)]">
                          d{row.dimension}
                          {dataMode === "example" &&
                            ` (${DIM_LABELS_5D[row.dimension - 1]})`}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          {row.query_val.toFixed(5)}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          {row.verse_val.toFixed(5)}
                        </td>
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
                  <tfoot className="border-t border-[var(--border)] bg-[var(--surface-muted)]/60">
                    <tr>
                      <td
                        colSpan={3}
                        className="px-3 py-2 font-sans text-xs font-semibold text-[var(--text)]"
                      >
                        Hasil akhir Cosine (total {activeModelTrace.dimension}D)
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-[var(--primary)]">
                        {activeModelTrace.dot_product?.toFixed(6)} / (
                        {activeModelTrace.query_norm?.toFixed(4)}×
                        {activeModelTrace.verse_norm?.toFixed(4)}) ={" "}
                        {activeModelTrace.cosine_similarity.toFixed(4)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3 py-2 font-mono text-[11px] text-[var(--text-muted)]">
                <span className="font-sans font-semibold text-[var(--text)]">
                  Penjumlahan Dot Product:
                </span>{" "}
                {activeModelTrace.sample_dims
                  .slice(0, 5)
                  .map((d) =>
                    d.product >= 0
                      ? `+${d.product.toFixed(4)}`
                      : d.product.toFixed(4)
                  )
                  .join(" ")}{" "}
                {activeModelTrace.dimension > 5 ? "+ ... " : ""}=
                <span className="ml-1 font-bold text-[var(--primary)]">
                  {activeModelTrace.dot_product?.toFixed(6)}
                </span>
              </div>
            </div>
          </SubStepBlock>
        </>
      )}
    </div>
  );
}
