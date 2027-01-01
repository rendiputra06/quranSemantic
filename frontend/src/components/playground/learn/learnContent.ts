import type {
  BaseModelType,
  WorkedExampleResponse,
} from "@/lib/types/api";

export const REAL_PRESETS = [
  {
    label: "Salat (2:238)",
    query: "salat",
    surah: 2,
    verse: 238,
    groundTruth: "2:238, 2:43, 2:45, 17:78, 20:14",
  },
  {
    label: "Zakat (23:4)",
    query: "zakat",
    surah: 23,
    verse: 4,
    groundTruth: "23:4, 2:43, 9:11, 24:56, 27:3",
  },
  {
    label: "Haji (2:197)",
    query: "haji",
    surah: 2,
    verse: 197,
    groundTruth: "2:197, 2:196, 3:97, 22:27",
  },
  {
    label: "Sabar (2:153)",
    query: "kesabaran menghadapi cobaan",
    surah: 2,
    verse: 153,
    groundTruth: "2:153, 2:155, 3:200, 16:42, 94:5",
  },
];

export const TRAINING_BRIDGE: Record<
  BaseModelType,
  Array<{ step: string; detail: string }>
> = {
  word2vec: [
    {
      step: "1. Kumpulkan pasangan kata tetangga",
      detail:
        "Dari tiap ayat, sistem memasangkan kata target dengan kata di kiri dan kanannya dalam jendela konteks lokal.",
    },
    {
      step: "2. Hitung kekuatan asosiasi (PPMI)",
      detail:
        "Pasangan yang sering muncul bersama dibanding kebetulan mendapat skor positif tinggi (seperti 'salat' dengan 'rukuk').",
    },
    {
      step: "3. Kompresi matriks (SVD)",
      detail:
        "Matriks kata dan konteks diperkecil menjadi vektor padat (5D di mode contoh, atau dimensi artefak asli) sehingga tiap kata punya koordinat.",
    },
  ],
  fasttext: [
    {
      step: "1. Pecah kata jadi potongan huruf (n-gram)",
      detail:
        "Contohnya 'salat' dipecah menjadi <sa, sal, ala, lat, at>. Kata berimbuhan tetap berbagi potongan huruf yang sama.",
    },
    {
      step: "2. Beri bobot tiap potongan (TF-IDF + SVD)",
      detail:
        "Setiap n-gram mendapat vektor angka dari frekuensi dan sebarannya di seluruh korpus.",
    },
    {
      step: "3. Jumlahkan untuk kata baru (OOV)",
      detail:
        "Saat bertemu kata yang belum ada di kamus, FastText merangkai vektor dari potongan hurufnya sehingga tidak langsung gugur.",
    },
  ],
  glove: [
    {
      step: "1. Bangun matriks ko-okurensi global",
      detail:
        "Sistem menghitung seberapa sering tiap pasangan kata muncul bersama di seluruh korpus terjemahan Al-Qur'an.",
    },
    {
      step: "2. Terapkan logaritma dan peluruhan jarak",
      detail:
        "Frekuensi yang terlalu besar diredam agar tidak mendominasi. Pasangan yang jaraknya dekat mendapat bobot lebih tinggi.",
    },
    {
      step: "3. Faktorisasi ke ruang vektor",
      detail:
        "Matriks global difaktorisasi menjadi vektor kata. Kata yang absen saat pelatihan akan tercatat sebagai OOV.",
    },
  ],
};

export const STAGE_META: Record<
  number,
  {
    title: string;
    conceptTag?: string;
    plainExplanation: string;
    formulaTitle: string;
    formulaBody: string;
  }
> = {
  1: {
    title: "Tahap 1: Pelatihan Model (Training Embedding)",
    plainExplanation:
      "Saat pelatihan, sistem membaca korpus ayat lalu memberi koordinat angka (vektor) untuk setiap kata. Kata yang sering muncul pada konteks kalimat yang mirip ditempatkan berdekatan di ruang vektor.",
    formulaTitle: "Prinsip Objektif 3 Model",
    formulaBody:
      "Word2Vec (PPMI-SVD): PMI(w,c) = log(P(w,c) / (P(w)·P(c)))  |  FastText: v_kata = Σ v_ngram(w)  |  GloVe: min Σ f(X_ij)(w_iᵀ w̃_j + b_i + b̃_j - log X_ij)²",
  },
  2: {
    title: "Tahap 2: Preprocessing Teks",
    plainExplanation:
      "Teks kueri dan ayat diubah ke huruf kecil, tanda baca dihapus, lalu kata sambung umum seperti 'dan', 'yang', atau 'dengan' dibuang agar vektor hanya dibentuk dari kata bermakna.",
    formulaTitle: "Transformasi Teks",
    formulaBody:
      "T_bersih = { tok ∈ tokenize(lowercase(teks)) | tok ∉ Stopwords_ID }",
  },
  3: {
    title: "Tahap 3: Pembentukan Vektor (Mean Pooling → L2 Norm)",
    plainExplanation:
      "Tiap token valid diambil vektornya, lalu nilainya dirata-ratakan per kolom (Mean Pooling) menjadi satu vektor ayat atau kueri. Panjang vektor kemudian dinormalisasi menjadi 1 (L2 Normalization) agar perbandingan antar ayat setara.",
    formulaTitle: "Mean Pooling & L2 Normalization",
    formulaBody:
      "v_mean = (1 / N_valid) × Σ v_kata_i   →   ||v_mean|| = √(Σ v_mean[j]²)   →   v_final = v_mean / ||v_mean||",
  },
  4: {
    title: "Tahap 4: Cosine Similarity (Kemiripan per Model)",
    conceptTag: "Konsep 1 dari 3",
    plainExplanation:
      "Cosine Similarity mengukur seberapa searah vektor kueri dan vektor ayat pada rentang 0 (tidak searah) sampai 1 (searah penuh). Perhitungan dijalankan terpisah untuk Word2Vec, FastText, dan GloVe.",
    formulaTitle: "Rumus Cosine Similarity",
    formulaBody:
      "Cosine(q, v) = (Σ_{i=1}^{d} q_i · v_i) / (||q|| · ||v||)   dengan   ||q|| = √(Σ q_i²) dan ||v|| = √(Σ v_i²)",
  },
  5: {
    title: "Tahap 5: MVSR Aggregation (Penggabungan 3 Model)",
    conceptTag: "Konsep 2 dari 3",
    plainExplanation:
      "Tahap ini menggabungkan skor atau peringkat dari Word2Vec, FastText, dan GloVe hasil Tahap 4 menjadi satu skor akhir menggunakan bobot model dan aturan voting.",
    formulaTitle: "3 Strategi Penggabungan MVSR",
    formulaBody:
      "Score Fusion: (Σ w_m·s_m)/(Σ w_m) + bonus_voting  |  Rank Fusion: Σ w_m·(max_rank - r_m)/(max_rank·Σ w_m)  |  Concatenation: (Σ w_m·s_m)/(||w_aktif||·√k)",
  },
  6: {
    title: "Tahap 6: Threshold (Ambang Batas Relevansi)",
    conceptTag: "Konsep 3 dari 3",
    plainExplanation:
      "Threshold adalah batas lulus dalam format desimal dua angka (contoh: 0.35). Ayat dengan skor akhir ≥ threshold dinyatakan lolos (relevan), sedangkan yang di bawahnya gugur.",
    formulaTitle: "Aturan Keputusan Relevansi",
    formulaBody:
      "Relevan(q, v) = 1 (Lolos) jika Skor_akhir ≥ θ ,   dan 0 (Gugur) jika Skor_akhir < θ",
  },
  7: {
    title: "Tahap 7: Evaluasi Akhir (Precision, Recall, F1-Score)",
    plainExplanation:
      "Ayat yang lolos threshold dibandingkan dengan kunci jawaban (Ground Truth) untuk menghitung TP (benar ditemukan), FP (salah masuk), FN (terlewat), dan TN (benar diabaikan), lalu diringkas menjadi Precision, Recall, dan F1-Score.",
    formulaTitle: "Rumus Standar Evaluasi IR",
    formulaBody:
      "Precision = TP / (TP + FP)   |   Recall = TP / (TP + FN)   |   F1-Score = 2 × (Precision × Recall) / (Precision + Recall)",
  },
};

export function parseRefs(raw: string): Set<string> {
  return new Set(
    raw
      .split(/[,;\s]+/)
      .map((s) => s.trim().replace(/^qs\.?\s*/i, ""))
      .filter((s) => /^\d+:\d+$/.test(s))
  );
}

export function formatSourceLabel(source: string): string {
  if (source === "pretrained") return "Pretrained";
  if (source === "controlled") return "Terkontrol";
  if (source === "corpus_svd") return "Korpus SVD";
  if (source === "contoh_5d") return "Contoh 5D";
  if (source === "unavailable") return "Belum siap";
  return source;
}

export interface LearnEvalMetrics {
  gtCount: number;
  passed: Array<{ ref: string }>;
  tpList: string[];
  fpList: string[];
  fnList: string[];
  tnList: string[];
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  f1: number;
}

export function buildVivaTraceMarkdown(params: {
  dataMode: "example" | "real";
  activeData: WorkedExampleResponse;
  threshold: number;
  evalMetrics: LearnEvalMetrics;
}): string {
  const { dataMode, activeData, threshold, evalMetrics } = params;
  const modeLabel =
    dataMode === "example" ? "Mode Contoh (5 Dimensi)" : "Mode Data Asli (Live)";
  const lines = [
    `# Trace Numerik QuranSemantic (${modeLabel})`,
    ``,
    `- **Kueri**: \`${activeData.query}\``,
    `- **Ayat target**: QS. ${activeData.surah_name_latin} (${activeData.ref})`,
    `- **Metode MVSR**: \`${activeData.aggregation.method}\``,
    `- **Threshold**: \`${threshold.toFixed(2)}\``,
    ``,
    `## Cosine Similarity (Tahap 4)`,
    ...activeData.models.map(
      (m) =>
        `- **${m.label} (${m.dimension}D)**: dot=${m.dot_product?.toFixed(6) ?? "-"}, ||q||=${m.query_norm?.toFixed(4) ?? "-"}, ||v||=${m.verse_norm?.toFixed(4) ?? "-"}, cosine=**${m.cosine_similarity?.toFixed(4) ?? "OOV"}**`
    ),
    ``,
    `## MVSR Aggregation (Tahap 5)`,
    `- Rumus: \`${activeData.aggregation.formula_label}\``,
    `- Substitusi: \`${activeData.aggregation.formula_substituted}\``,
    ``,
    `## Keputusan Threshold (Tahap 6)`,
    `- \`${activeData.aggregation.final_score.toFixed(4)} ${activeData.aggregation.final_score >= threshold ? "≥" : "<"} ${threshold.toFixed(2)}\` → **${activeData.aggregation.final_score >= threshold ? "Relevan (Lolos)" : "Tidak Relevan (Gugur)"}**`,
    ``,
    `## Evaluasi Akhir (Tahap 7)`,
    `- TP=${evalMetrics.tp}, FP=${evalMetrics.fp}, FN=${evalMetrics.fn}, TN=${evalMetrics.tn}`,
    `- Precision = ${evalMetrics.tp}/(${evalMetrics.tp}+${evalMetrics.fp}) = **${evalMetrics.precision.toFixed(4)}**`,
    `- Recall = ${evalMetrics.tp}/(${evalMetrics.tp}+${evalMetrics.fn}) = **${evalMetrics.recall.toFixed(4)}**`,
    `- F1-Score = **${evalMetrics.f1.toFixed(4)}**`,
  ];
  return lines.join("\n");
}
