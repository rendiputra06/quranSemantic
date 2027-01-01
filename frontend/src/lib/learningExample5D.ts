import type {
  BaseModelType,
  MultiViewAggregation,
  PreprocessingTrace,
  TopDimContribution,
  VectorSummary,
  WorkedDimRow,
  WorkedExampleResponse,
  WorkedModelTrace,
  WorkedTokenVector,
} from "@/lib/types/api";

export const DIM_LABELS_5D = [
  "Ibadah",
  "Sedekah",
  "Kesabaran",
  "Waktu",
  "Doa",
] as const;

export interface ExampleVerse5D {
  id: number;
  ref: string;
  surah_number: number;
  verse_number: number;
  surah_name_latin: string;
  surah_name_arabic: string;
  arabic_text: string;
  translation_id: string;
}

export const EXAMPLE_VERSES_5D: ExampleVerse5D[] = [
  {
    id: 1,
    ref: "2:238",
    surah_number: 2,
    verse_number: 238,
    surah_name_latin: "Al-Baqarah",
    surah_name_arabic: "البقرة",
    arabic_text:
      "حَافِظُوا عَلَى الصَّلَوَاتِ وَالصَّلَاةِ الْوُسْطَىٰ وَقُومُوا لِلَّهِ قَانِتِينَ",
    translation_id:
      "Peliharalah semua salat dan salat wustha. Dan laksanakanlah salat karena Allah dengan khusyuk.",
  },
  {
    id: 2,
    ref: "2:43",
    surah_number: 2,
    verse_number: 43,
    surah_name_latin: "Al-Baqarah",
    surah_name_arabic: "البقرة",
    arabic_text: "وَأَقِيمُوا الصَّلَاةَ وَآتُوا الزَّكَاةَ وَارْكَعُوا مَعَ الرَّاكِعِينَ",
    translation_id:
      "Dan laksanakanlah salat, tunaikanlah zakat, dan rukuklah beserta orang yang rukuk.",
  },
  {
    id: 3,
    ref: "2:45",
    surah_number: 2,
    verse_number: 45,
    surah_name_latin: "Al-Baqarah",
    surah_name_arabic: "البقرة",
    arabic_text:
      "وَاسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ ۚ وَإِنَّهَا لَكَبِيرَةٌ إِلَّا عَلَى الْخَاشِعِينَ",
    translation_id:
      "Dan mohonlah pertolongan kepada Allah dengan sabar dan salat. Sungguh itu berat kecuali bagi orang yang khusyuk.",
  },
  {
    id: 4,
    ref: "23:4",
    surah_number: 23,
    verse_number: 4,
    surah_name_latin: "Al-Mu'minun",
    surah_name_arabic: "المؤمنون",
    arabic_text: "وَالَّذِينَ هُمْ لِلزَّكَاةِ فَاعِلُونَ",
    translation_id: "Dan orang yang menunaikan zakat.",
  },
  {
    id: 5,
    ref: "2:153",
    surah_number: 2,
    verse_number: 153,
    surah_name_latin: "Al-Baqarah",
    surah_name_arabic: "البقرة",
    arabic_text:
      "يَا أَيُّهَا الَّذِينَ آمَنُوا اسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ ۚ إِنَّ اللَّهَ مَعَ الصَّابِرِينَ",
    translation_id:
      "Wahai orang yang beriman, mohonlah pertolongan kepada Allah dengan sabar dan salat. Sungguh Allah beserta orang yang sabar.",
  },
];

export const EXAMPLE_PRESETS_5D = [
  {
    label: "Salat",
    query: "salat",
    defaultRef: "2:238",
    groundTruth: ["2:238", "2:43", "2:45"],
  },
  {
    label: "Zakat",
    query: "zakat",
    defaultRef: "23:4",
    groundTruth: ["23:4", "2:43"],
  },
  {
    label: "Sabar & Salat",
    query: "sabar salat",
    defaultRef: "2:45",
    groundTruth: ["2:45", "2:153", "2:238"],
  },
];

const ID_STOPWORDS = new Set([
  "dan",
  "yang",
  "dengan",
  "karena",
  "semua",
  "orang",
  "beserta",
  "bagi",
  "kepada",
  "itu",
  "sungguh",
  "kecuali",
  "hai",
  "wahai",
  "di",
  "ke",
  "dari",
  "pada",
  "untuk",
  "adalah",
  "dalam",
]);

const MODEL_LABELS: Record<BaseModelType, string> = {
  word2vec: "Word2Vec",
  fasttext: "FastText",
  glove: "GloVe",
};

// Raw 5D vectors: [Ibadah, Sedekah, Kesabaran, Waktu, Doa]
// Deliberately omit "wustha" and "khusyuk" from GloVe so learners can observe real OOV behavior.
const RAW_VOCAB_5D: Record<BaseModelType, Record<string, number[]>> = {
  word2vec: {
    salat: [0.95, 0.20, 0.25, 0.85, 0.60],
    zakat: [0.35, 0.96, 0.15, 0.20, 0.25],
    sabar: [0.25, 0.10, 0.96, 0.30, 0.70],
    allah: [0.75, 0.35, 0.45, 0.35, 0.90],
    peliharalah: [0.60, 0.10, 0.40, 0.75, 0.30],
    wustha: [0.85, 0.05, 0.15, 0.90, 0.40],
    laksanakanlah: [0.80, 0.30, 0.25, 0.55, 0.45],
    khusyuk: [0.80, 0.05, 0.65, 0.25, 0.85],
    tunaikanlah: [0.35, 0.88, 0.20, 0.20, 0.20],
    menunaikan: [0.30, 0.90, 0.15, 0.20, 0.25],
    rukuklah: [0.90, 0.10, 0.25, 0.50, 0.65],
    rukuk: [0.92, 0.10, 0.20, 0.55, 0.60],
    mohonlah: [0.45, 0.15, 0.55, 0.20, 0.95],
    pertolongan: [0.30, 0.20, 0.65, 0.15, 0.90],
    berat: [0.20, 0.10, 0.85, 0.35, 0.25],
    beriman: [0.70, 0.40, 0.60, 0.25, 0.80],
  },
  fasttext: {
    salat: [0.92, 0.25, 0.30, 0.80, 0.55],
    zakat: [0.30, 0.94, 0.18, 0.22, 0.28],
    sabar: [0.28, 0.12, 0.94, 0.25, 0.65],
    allah: [0.78, 0.30, 0.40, 0.30, 0.88],
    peliharalah: [0.58, 0.15, 0.42, 0.72, 0.35],
    wustha: [0.82, 0.08, 0.18, 0.88, 0.42],
    laksanakanlah: [0.78, 0.32, 0.28, 0.50, 0.42],
    khusyuk: [0.76, 0.08, 0.68, 0.28, 0.82],
    tunaikanlah: [0.32, 0.86, 0.22, 0.18, 0.22],
    menunaikan: [0.32, 0.88, 0.18, 0.18, 0.24],
    rukuklah: [0.88, 0.12, 0.22, 0.48, 0.62],
    rukuk: [0.89, 0.12, 0.20, 0.50, 0.60],
    mohonlah: [0.48, 0.18, 0.52, 0.18, 0.92],
    pertolongan: [0.35, 0.22, 0.62, 0.18, 0.88],
    berat: [0.22, 0.12, 0.82, 0.32, 0.28],
    beriman: [0.68, 0.42, 0.58, 0.28, 0.78],
  },
  glove: {
    salat: [0.90, 0.32, 0.28, 0.78, 0.50],
    zakat: [0.40, 0.92, 0.20, 0.25, 0.22],
    sabar: [0.22, 0.15, 0.95, 0.28, 0.72],
    allah: [0.72, 0.38, 0.48, 0.32, 0.86],
    peliharalah: [0.55, 0.12, 0.38, 0.70, 0.28],
    // wustha intentionally OOV in GloVe
    laksanakanlah: [0.76, 0.36, 0.22, 0.58, 0.40],
    // khusyuk intentionally OOV in GloVe
    tunaikanlah: [0.38, 0.85, 0.18, 0.22, 0.20],
    menunaikan: [0.36, 0.87, 0.16, 0.20, 0.22],
    rukuklah: [0.86, 0.14, 0.24, 0.52, 0.58],
    rukuk: [0.88, 0.14, 0.22, 0.54, 0.56],
    mohonlah: [0.42, 0.16, 0.58, 0.22, 0.91],
    pertolongan: [0.32, 0.18, 0.68, 0.18, 0.87],
    berat: [0.18, 0.08, 0.80, 0.30, 0.22],
    beriman: [0.66, 0.44, 0.56, 0.26, 0.76],
  },
};

function roundTo(val: number, digits: number): number {
  const factor = Math.pow(10, digits);
  return Math.round(val * factor) / factor;
}

function l2Norm(vec: number[]): number {
  return Math.sqrt(vec.reduce((acc, x) => acc + x * x, 0));
}

function normalizeL2(vec: number[]): number[] {
  const n = l2Norm(vec);
  if (n <= 1e-12) return vec.map(() => 0);
  return vec.map((x) => x / n);
}

function tracePreprocessing5D(text: string): PreprocessingTrace {
  const lowercased = text.toLowerCase();
  const tokensAll = lowercased
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const stopwordsRemoved: string[] = [];
  const filteredTokens: string[] = [];
  for (const tok of tokensAll) {
    if (ID_STOPWORDS.has(tok)) {
      stopwordsRemoved.push(tok);
    } else {
      filteredTokens.push(tok);
    }
  }
  return {
    raw: text,
    lowercased,
    tokens_all: tokensAll,
    filtered_tokens: filteredTokens,
    stopwords_removed: stopwordsRemoved,
  };
}

function lookupTokenVec(modelId: BaseModelType, token: string): {
  vec: number[] | null;
  viaSubword: boolean;
} {
  const table = RAW_VOCAB_5D[modelId];
  if (table[token]) {
    return { vec: [...table[token]], viaSubword: false };
  }
  // FastText simple subword fallback: average known words sharing any 3-gram
  if (modelId === "fasttext" && token.length >= 3) {
    const qNgrams = new Set(extractCharNgrams(token, 3, 4));
    const matches: number[][] = [];
    for (const [vocabWord, vec] of Object.entries(table)) {
      const vNgrams = extractCharNgrams(vocabWord, 3, 4);
      if (vNgrams.some((g) => qNgrams.has(g))) {
        matches.push(vec);
      }
    }
    if (matches.length > 0) {
      const mean = [0, 0, 0, 0, 0];
      for (const m of matches) {
        for (let i = 0; i < 5; i += 1) mean[i] += m[i];
      }
      return {
        vec: mean.map((x) => x / matches.length),
        viaSubword: true,
      };
    }
  }
  return { vec: null, viaSubword: false };
}

function meanPool(vecs: number[][]): number[] {
  const sum = [0, 0, 0, 0, 0];
  for (const v of vecs) {
    for (let i = 0; i < 5; i += 1) {
      sum[i] += v[i];
    }
  }
  return sum.map((x) => x / vecs.length);
}

function toVectorSummary5D(vec: number[]): VectorSummary {
  const rounded = vec.map((x) => roundTo(x, 6));
  return {
    dimensions: 5,
    magnitude: roundTo(l2Norm(vec), 6),
    values_preview: rounded.slice(0, 5),
    values_full: rounded,
  };
}

export function extractCharNgrams(
  word: string,
  minN = 3,
  maxN = 4
): string[] {
  const padded = `<${word.toLowerCase()}>`;
  const grams: string[] = [];
  for (let n = minN; n <= maxN; n += 1) {
    for (let i = 0; i <= padded.length - n; i += 1) {
      grams.push(padded.slice(i, i + n));
    }
  }
  return Array.from(new Set(grams));
}

export function buildWord2VecContextPairs(
  tokens: string[],
  windowSize = 2
): Array<{ target: string; context: string }> {
  const pairs: Array<{ target: string; context: string }> = [];
  for (let i = 0; i < tokens.length; i += 1) {
    for (let j = Math.max(0, i - windowSize); j <= Math.min(tokens.length - 1, i + windowSize); j += 1) {
      if (i === j) continue;
      pairs.push({ target: tokens[i], context: tokens[j] });
    }
  }
  return pairs;
}

export function buildGloveCooccurrence(verses: ExampleVerse5D[] = EXAMPLE_VERSES_5D): {
  words: string[];
  matrix: number[][];
} {
  const words = ["salat", "zakat", "sabar", "allah", "khusyuk", "rukuk"];
  const n = words.length;
  const matrix = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));
  for (const v of verses) {
    const toks = new Set(tracePreprocessing5D(v.translation_id).filtered_tokens);
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        if (i !== j && toks.has(words[i]) && toks.has(words[j])) {
          matrix[i][j] += 1;
        }
      }
    }
  }
  return { words, matrix };
}

export function getExampleVocabTable(
  modelId: BaseModelType
): Array<{ word: string; vector: number[] | null }> {
  const allWords = Object.keys(RAW_VOCAB_5D.word2vec);
  return allWords.map((word) => ({
    word,
    vector: RAW_VOCAB_5D[modelId][word] ?? null,
  }));
}

export interface RankedExampleVerse {
  ref: string;
  surah_number: number;
  verse_number: number;
  surah_name_latin: string;
  translation_id: string;
  similarity: number;
  word2vec: number;
  fasttext: number;
  glove: number;
}

export function computeExample5D(params: {
  query: string;
  verseRef: string;
  aggregationMethod: MultiViewAggregation;
  modelWeights: { word2vec: number; fasttext: number; glove: number };
  votingBonus: number;
  threshold: number;
}): {
  trace: WorkedExampleResponse;
  rankedVerses: RankedExampleVerse[];
} {
  const targetVerse =
    EXAMPLE_VERSES_5D.find((v) => v.ref === params.verseRef) ??
    EXAMPLE_VERSES_5D[0];
  const queryPrep = tracePreprocessing5D(params.query.trim() || "salat");
  const versePrep = tracePreprocessing5D(targetVerse.translation_id);
  const modelIds: BaseModelType[] = ["word2vec", "fasttext", "glove"];
  const wMap = params.modelWeights;

  // Precompute normalized verse vectors & cosine scores for all 5 verses per model
  const allVerseScores: Record<BaseModelType, Record<string, number>> = {
    word2vec: {},
    fasttext: {},
    glove: {},
  };
  const allVerseRanks: Record<BaseModelType, Record<string, number>> = {
    word2vec: {},
    fasttext: {},
    glove: {},
  };
  const queryNormByModel: Partial<Record<BaseModelType, number[]>> = {};

  for (const mid of modelIds) {
    const qVecs = queryPrep.filtered_tokens
      .map((t) => lookupTokenVec(mid, t).vec)
      .filter((v): v is number[] => v !== null);
    const qNormVec = qVecs.length > 0 ? normalizeL2(meanPool(qVecs)) : null;
    if (qNormVec) {
      queryNormByModel[mid] = qNormVec;
    }

    const scored: Array<{ ref: string; score: number }> = [];
    for (const v of EXAMPLE_VERSES_5D) {
      const vPrep = tracePreprocessing5D(v.translation_id);
      const vVecs = vPrep.filtered_tokens
        .map((t) => lookupTokenVec(mid, t).vec)
        .filter((x): x is number[] => x !== null);
      if (!qNormVec || vVecs.length === 0) {
        allVerseScores[mid][v.ref] = 0;
        scored.push({ ref: v.ref, score: 0 });
        continue;
      }
      const vNormVec = normalizeL2(meanPool(vVecs));
      const dot = qNormVec.reduce((acc, qx, i) => acc + qx * vNormVec[i], 0);
      const clipped = roundTo(Math.max(0, Math.min(1, dot)), 4);
      allVerseScores[mid][v.ref] = clipped;
      scored.push({ ref: v.ref, score: clipped });
    }

    scored.sort((a, b) => b.score - a.score);
    for (let i = 0; i < scored.length; i += 1) {
      const higherCount = scored.filter((s) => s.score > scored[i].score).length;
      allVerseRanks[mid][scored[i].ref] = higherCount + 1;
    }
  }

  // Build detailed WorkedModelTrace for the target verse
  const modelTraces: WorkedModelTrace[] = modelIds.map((mid) => {
    const qTokens: WorkedTokenVector[] = queryPrep.filtered_tokens.map((tok) => {
      const res = lookupTokenVec(mid, tok);
      return {
        token: tok,
        is_oov: res.vec === null,
        values_preview: res.vec ? res.vec.map((x) => roundTo(x, 4)) : [],
      };
    });

    const vTokens: WorkedTokenVector[] = [];
    const validVerseVecs: number[][] = [];
    let oovCount = 0;
    for (const tok of versePrep.filtered_tokens) {
      const res = lookupTokenVec(mid, tok);
      if (!res.vec) {
        oovCount += 1;
        vTokens.push({ token: tok, is_oov: true, values_preview: [] });
      } else {
        validVerseVecs.push(res.vec);
        vTokens.push({
          token: tok,
          is_oov: false,
          values_preview: res.vec.map((x) => roundTo(x, 4)),
        });
      }
    }

    const vMean = validVerseVecs.length > 0 ? meanPool(validVerseVecs) : [];
    const vRawMag = vMean.length > 0 ? roundTo(l2Norm(vMean), 6) : 0;
    const vNormVec = vMean.length > 0 ? normalizeL2(vMean) : null;
    const qNormVec = queryNormByModel[mid] ?? null;

    let dotVal: number | null = null;
    let qNorm: number | null = null;
    let vNorm: number | null = null;
    let rawCos: number | null = null;
    let cosSim: number | null = null;
    let sampleDims: WorkedDimRow[] = [];
    let topContribs: TopDimContribution[] = [];

    if (qNormVec && vNormVec) {
      const products = qNormVec.map((qx, i) => qx * vNormVec[i]);
      const dotRaw = products.reduce((a, b) => a + b, 0);
      const qnRaw = l2Norm(qNormVec);
      const vnRaw = l2Norm(vNormVec);
      const rawC = dotRaw / Math.max(qnRaw * vnRaw, 1e-12);
      const clipC = Math.max(0, Math.min(1, rawC));

      dotVal = roundTo(dotRaw, 6);
      qNorm = roundTo(qnRaw, 6);
      vNorm = roundTo(vnRaw, 6);
      rawCos = roundTo(rawC, 6);
      cosSim = roundTo(clipC, 4);

      sampleDims = products.map((prod, idx) => ({
        dimension: idx + 1,
        query_val: roundTo(qNormVec[idx], 5),
        verse_val: roundTo(vNormVec[idx], 5),
        product: roundTo(prod, 6),
      }));

      topContribs = [...sampleDims]
        .sort((a, b) => Math.abs(b.product) - Math.abs(a.product))
        .slice(0, 5);
    }

    return {
      model_id: mid,
      label: MODEL_LABELS[mid],
      source: "contoh_5d",
      dimension: 5,
      ready: true,
      query_tokens: qTokens,
      verse_tokens: vTokens,
      verse_valid_token_count: validVerseVecs.length,
      verse_oov_token_count: oovCount,
      verse_mean_preview: vMean.map((x) => roundTo(x, 4)),
      verse_raw_magnitude: vRawMag,
      query_vector: qNormVec ? toVectorSummary5D(qNormVec) : null,
      verse_vector: vNormVec ? toVectorSummary5D(vNormVec) : null,
      dot_product: dotVal,
      query_norm: qNorm,
      verse_norm: vNorm,
      raw_cosine: rawCos,
      cosine_similarity: cosSim,
      rank_in_corpus: allVerseRanks[mid][targetVerse.ref] ?? null,
      passes_threshold: cosSim !== null && cosSim >= params.threshold,
      sample_dims: sampleDims,
      top_contributions: topContribs,
    };
  });

  // Helper to compute aggregation score for any verse ref
  const computeAggForRef = (ref: string) => {
    const scores = {
      word2vec: allVerseScores.word2vec[ref] ?? 0,
      fasttext: allVerseScores.fasttext[ref] ?? 0,
      glove: allVerseScores.glove[ref] ?? 0,
    };
    const strongCount = modelIds.filter((mid) => scores[mid] >= 0.25).length;
    const sumW = modelIds.reduce((a, mid) => a + wMap[mid], 0);

    if (params.aggregationMethod === "rank_fusion") {
      const maxRank = EXAMPLE_VERSES_5D.length;
      const denom = maxRank * Math.max(sumW, 1e-6);
      const terms: string[] = [];
      let total = 0;
      for (const mid of modelIds) {
        const r0 = (allVerseRanks[mid][ref] ?? maxRank) - 1;
        total += wMap[mid] * (maxRank - r0);
        terms.push(`${wMap[mid].toFixed(1)}×(${maxRank}-${r0})`);
      }
      const finalScore = roundTo(Math.min(total / denom, 1), 4);
      return {
        finalScore,
        strongCount,
        votingApplied: false,
        formulaLabel: "Score = Σ w_m · (max_rank - rank_m) / (max_rank · Σ w_m)",
        formulaSub: `(${terms.join(" + ")}) / (${maxRank} × ${sumW.toFixed(1)}) = ${finalScore.toFixed(4)}`,
      };
    }

    if (params.aggregationMethod === "concatenation") {
      const nonOov = modelIds.filter((mid) => Boolean(queryNormByModel[mid]));
      const weighted = nonOov.filter((mid) => wMap[mid] > 1e-12);
      const active = weighted.length > 0 ? weighted : nonOov;
      const activeW = weighted.length > 0 ? active.map((m) => wMap[m]) : active.map(() => 1);
      if (active.length === 0) {
        return {
          finalScore: 0,
          strongCount: 0,
          votingApplied: false,
          formulaLabel: "Score = (Σ w_m · s_m) / (||w_aktif|| · √k)",
          formulaSub: "Tidak ada model aktif = 0.0000",
        };
      }
      const wNorm = Math.sqrt(activeW.reduce((a, w) => a + w * w, 0));
      const normFactor = Math.max(wNorm * Math.sqrt(active.length), 1e-6);
      const num = active.reduce((a, mid, i) => a + activeW[i] * scores[mid], 0);
      const finalScore = roundTo(Math.min(num / normFactor, 1), 4);
      const terms = active.map((mid, i) => `${activeW[i].toFixed(1)}×${scores[mid].toFixed(4)}`);
      return {
        finalScore,
        strongCount,
        votingApplied: false,
        formulaLabel: "Score = (Σ w_m · s_m) / (||w_aktif|| · √k)",
        formulaSub: `(${terms.join(" + ")}) / (${wNorm.toFixed(4)} × √${active.length}) = ${finalScore.toFixed(4)}`,
      };
    }

    // score_fusion
    const activePairs = modelIds
      .filter((mid) => scores[mid] > 0)
      .map((mid) => ({ mid, s: scores[mid], w: wMap[mid] }));
    if (activePairs.length === 0) {
      return {
        finalScore: 0,
        strongCount: 0,
        votingApplied: false,
        formulaLabel:
          "Score = (Σ w_m · sim_m) / (Σ w_m) + voting_bonus (jika ≥ 2 model ≥ 0.25)",
        formulaSub: "Tidak ada skor positif = 0.0000",
      };
    }
    const denom = activePairs.reduce((a, p) => a + p.w, 0);
    const avg =
      denom > 1e-6
        ? activePairs.reduce((a, p) => a + p.s * p.w, 0) / denom
        : activePairs.reduce((a, p) => a + p.s, 0) / activePairs.length;
    const numStr =
      denom > 1e-6
        ? activePairs.map((p) => `${p.w.toFixed(1)}×${p.s.toFixed(4)}`).join(" + ")
        : activePairs.map((p) => p.s.toFixed(4)).join(" + ");
    const denomStr = denom > 1e-6 ? denom.toFixed(1) : String(activePairs.length);
    const votingApplied = strongCount >= 2;
    const bonus = votingApplied ? params.votingBonus : 0;
    const finalScore = roundTo(Math.min(avg + bonus, 1), 4);
    return {
      finalScore,
      strongCount,
      votingApplied,
      formulaLabel:
        "Score = (Σ w_m · sim_m) / (Σ w_m) + voting_bonus (jika ≥ 2 model ≥ 0.25)",
      formulaSub: `(${numStr}) / ${denomStr} = ${avg.toFixed(4)}${
        votingApplied
          ? ` + ${params.votingBonus.toFixed(2)} (voting ${strongCount} model) = ${finalScore.toFixed(4)}`
          : ` + 0.00 (voting < 2 model) = ${finalScore.toFixed(4)}`
      }`,
    };
  };

  const targetAgg = computeAggForRef(targetVerse.ref);

  const rankedVerses: RankedExampleVerse[] = EXAMPLE_VERSES_5D.map((v) => ({
    ref: v.ref,
    surah_number: v.surah_number,
    verse_number: v.verse_number,
    surah_name_latin: v.surah_name_latin,
    translation_id: v.translation_id,
    similarity: computeAggForRef(v.ref).finalScore,
    word2vec: allVerseScores.word2vec[v.ref] ?? 0,
    fasttext: allVerseScores.fasttext[v.ref] ?? 0,
    glove: allVerseScores.glove[v.ref] ?? 0,
  })).sort((a, b) => b.similarity - a.similarity);

  return {
    trace: {
      query: params.query.trim() || "salat",
      query_preprocessing: queryPrep,
      verse_id: targetVerse.id,
      ref: targetVerse.ref,
      surah_number: targetVerse.surah_number,
      surah_name_latin: targetVerse.surah_name_latin,
      surah_name_arabic: targetVerse.surah_name_arabic,
      verse_number: targetVerse.verse_number,
      arabic_text: targetVerse.arabic_text,
      translation_id: targetVerse.translation_id,
      verse_preprocessing: versePrep,
      models: modelTraces,
      aggregation: {
        method: params.aggregationMethod,
        weights: { ...wMap },
        voting_bonus: params.votingBonus,
        strong_model_count: targetAgg.strongCount,
        voting_applied: targetAgg.votingApplied,
        formula_label: targetAgg.formulaLabel,
        formula_substituted: targetAgg.formulaSub,
        final_score: targetAgg.finalScore,
        threshold: params.threshold,
        is_relevant: targetAgg.finalScore >= params.threshold,
      },
    },
    rankedVerses,
  };
}
