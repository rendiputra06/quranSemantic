export type SemanticModelType = "word2vec" | "fasttext" | "glove" | "multiview";
export type ComboType = "w2v_ft" | "w2v_glove" | "ft_glove" | "multiview3";

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string | null;
}

export interface ApiErrorPayload {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Array<{ field: string; message: string }>;
  };
}

export interface UserPublic {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: "admin" | "user";
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface LoginResponse {
  user: UserPublic;
  csrf_token: string;
}

export interface SurahSummary {
  surah_number: number;
  name_arabic: string;
  name_latin: string;
  meaning_id: string;
  total_ayah: number;
}

export interface VerseNeighbor {
  surah_number: number;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
}

export interface VerseDetail {
  id: number;
  surah_number: number;
  surah_name_arabic: string;
  surah_name_latin: string;
  surah_meaning_id: string;
  total_ayah: number;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  tafsir_kemenag: string | null;
  previous_verse: VerseNeighbor | null;
  next_verse: VerseNeighbor | null;
}

export interface SemanticModelInfo {
  id: SemanticModelType;
  name: string;
  description: string;
  source?: string;
  source_file?: string | null;
  ready: boolean;
  dimension: number;
  vocab_size: number;
  verse_count: number;
  file_size_bytes?: number;
  built_at: string | null;
}

export interface PublicSearchDefaults {
  default_semantic_model: SemanticModelType;
  threshold_word2vec: number;
  threshold_fasttext: number;
  threshold_glove: number;
  threshold_multiview: number;
  use_adaptive_threshold: boolean;
  combo_default: ComboType;
  combo_weight_w2v: number;
  combo_weight_ft: number;
  combo_weight_glove: number;
  combo_voting_bonus: number;
  combo_require_both: boolean;
  combo_use_voting_filter: boolean;
  default_page_size: number;
  max_page_size: number;
}

export interface SearchSettings extends PublicSearchDefaults {
  updated_at: string;
  updated_by_id: number | null;
}

export type ModelBuildTarget = "all" | "word2vec" | "fasttext" | "glove";
export type ModelBuildSource = "auto" | "pretrained" | "controlled" | "corpus";

export interface ModelBuildJobStatus {
  status: "idle" | "running" | "succeeded" | "failed";
  target: string | null;
  source?: string | null;
  step: string;
  progress_percent: number;
  started_at: string | null;
  finished_at: string | null;
  built_models: string[];
  error: string | null;
  requested_by: string | null;
}

export interface PretrainedSourceInfo {
  model_id: string;
  subdir: string;
  text_vector_file: string | null;
  text_vector_size_bytes: number;
  text_vector_mtime?: string | null;
  legacy_model_file: string | null;
  legacy_model_size_bytes: number;
  pretrained_ready: boolean;
  controlled_file?: string | null;
  controlled_size_bytes?: number;
  controlled_mtime?: string | null;
  controlled_ready?: boolean;
  auto_will_use: "pretrained" | "corpus_svd";
  active_source: string;
  active_source_file: string | null;
}

export interface TrainingCorpusFileInfo {
  filename: string;
  size_bytes: number;
}

export interface ControlledManifestOut {
  trained_at: string | null;
  dimension: number;
  window: number;
  min_count: number;
  epochs: number;
  glove_epochs: number;
  seed: number;
  stopwords_count: number;
  keep_orang: boolean;
  total_sentences: number;
  total_tokens: number;
  vocab_size: number;
  corpus_sources: Array<{ name: string; sentences: number; tokens: number }>;
  models: Record<string, { file?: string; vocab_size?: number; dimension?: number; duration_sec?: number; size_bytes?: number }>;
}

export interface ModelsOverviewResponse {
  semantic_models: SemanticModelInfo[];
  build_job: ModelBuildJobStatus;
  pretrained_sources?: PretrainedSourceInfo[];
  controlled_manifest?: ControlledManifestOut | null;
  training_corpus_files?: TrainingCorpusFileInfo[];
  stopwords_updated_at?: string | null;
}

export interface TestBenchTopHit {
  ref: string;
  surah_number: number;
  verse_number: number;
  surah_name_latin: string;
  score: number | null;
}

export interface TestBenchEngineResult {
  engine_id: string;
  engine_name: string;
  ready: boolean;
  total_hits: number;
  duration_ms: number;
  threshold_used: number | null;
  matched_tokens?: string[];
  oov_tokens?: string[];
  top_hits: TestBenchTopHit[];
  error: string | null;
}

export interface TestBenchResponse {
  query: string;
  engines: TestBenchEngineResult[];
}

export type BaseModelType = "word2vec" | "fasttext" | "glove";
export type MultiViewAggregation =
  | "score_fusion"
  | "rank_fusion"
  | "concatenation";

export interface PreprocessingTrace {
  raw: string;
  lowercased: string;
  tokens_all: string[];
  filtered_tokens: string[];
  stopwords_removed: string[];
}

export interface VectorSummary {
  dimensions: number;
  magnitude: number;
  values_preview: number[];
  values_full: number[];
}

export interface PcaPoint {
  label: string;
  x: number;
  y: number;
  type: "query" | "verse";
  similarity: number | null;
  surah_number: number | null;
  verse_number: number | null;
}

export interface PlaygroundResultItem {
  id: number;
  ref: string;
  surah_number: number;
  surah_name_latin: string;
  surah_name_arabic: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  similarity: number;
  individual_scores: IndividualScores | null;
  model_count: number;
}

export interface PlaygroundSimulateResponse {
  query: string;
  model: SemanticModelType;
  aggregation_method: MultiViewAggregation | null;
  duration_ms: number;
  preprocessing: PreprocessingTrace;
  matched_tokens: string[];
  oov_tokens: string[];
  query_vector: VectorSummary;
  sub_vectors: Record<string, VectorSummary | null> | null;
  pca_points: PcaPoint[];
  results: PlaygroundResultItem[];
}

export interface NeighborItem {
  word: string;
  similarity: number;
}

export interface NeighborsResponse {
  word: string;
  model: SemanticModelType;
  neighbors: NeighborItem[];
}

export interface IndexingArtifactPreview {
  artifact_file: string;
  dtype: string;
  bytes_per_verse: number;
  source: string;
  storage_format: string;
}

export interface IndexingVerseItem {
  id: number;
  ref: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  preprocessing: PreprocessingTrace;
  matched_tokens: string[];
  oov_tokens: string[];
  vector: VectorSummary;
  artifact: IndexingArtifactPreview;
}

export interface IndexingSimulateResponse {
  surah_number: number;
  surah_name_latin: string;
  surah_name_arabic: string;
  total_ayah: number;
  offset: number;
  limit: number;
  model: BaseModelType;
  dimension: number;
  items: IndexingVerseItem[];
}

export interface VectorExplorerItem {
  id: number;
  ref: string;
  surah_number: number;
  surah_name_latin: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  vector_preview: number[];
  dimension: number;
  similarity: number | null;
}

export interface VectorExplorerResponse {
  model: SemanticModelType;
  dimension: number;
  page: number;
  page_size: number;
  total_verses: number;
  total_pages: number;
  match_word: string | null;
  word_vector: VectorSummary | null;
  items: VectorExplorerItem[];
}

export interface TokenVectorDetail {
  token: string;
  is_oov: boolean;
  preview: number[];
}

export interface TopDimContribution {
  dimension: number;
  query_val: number;
  verse_val: number;
  product: number;
}

export interface VectorDetailResponse {
  id: number;
  ref: string;
  surah_number: number;
  surah_name_latin: string;
  surah_name_arabic: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  model: SemanticModelType;
  preprocessing: PreprocessingTrace;
  token_details: TokenVectorDetail[];
  verse_vector: VectorSummary;
  match_word: string | null;
  word_vector: VectorSummary | null;
  cosine_similarity: number | null;
  element_wise_product: number[] | null;
  top_contributions: TopDimContribution[];
}

export interface WorkedTokenVector {
  token: string;
  is_oov: boolean;
  values_preview: number[];
}

export interface WorkedDimRow {
  dimension: number;
  query_val: number;
  verse_val: number;
  product: number;
}

export interface WorkedModelTrace {
  model_id: BaseModelType;
  label: string;
  source: string;
  dimension: number;
  ready: boolean;
  query_tokens: WorkedTokenVector[];
  verse_tokens: WorkedTokenVector[];
  verse_valid_token_count: number;
  verse_oov_token_count: number;
  verse_mean_preview: number[];
  verse_raw_magnitude: number;
  query_vector: VectorSummary | null;
  verse_vector: VectorSummary | null;
  dot_product: number | null;
  query_norm: number | null;
  verse_norm: number | null;
  raw_cosine: number | null;
  cosine_similarity: number | null;
  rank_in_corpus: number | null;
  passes_threshold: boolean;
  sample_dims: WorkedDimRow[];
  top_contributions: TopDimContribution[];
}

export interface WorkedAggregationTrace {
  method: MultiViewAggregation;
  weights: Record<string, number>;
  voting_bonus: number;
  strong_model_count: number;
  voting_applied: boolean;
  formula_label: string;
  formula_substituted: string;
  final_score: number;
  threshold: number;
  is_relevant: boolean;
}

export interface WorkedExampleResponse {
  query: string;
  query_preprocessing: PreprocessingTrace;
  verse_id: number;
  ref: string;
  surah_number: number;
  surah_name_latin: string;
  surah_name_arabic: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  verse_preprocessing: PreprocessingTrace;
  models: WorkedModelTrace[];
  aggregation: WorkedAggregationTrace;
}

export interface IndividualScores {
  word2vec: number | null;
  fasttext: number | null;
  glove: number | null;
}

export interface SemanticSearchRequest {
  query: string;
  model: SemanticModelType;
  threshold: number | null;
  surah_number?: number | null;
  page: number;
  page_size: number;
}

export interface SemanticSearchHit {
  id: number;
  surah_number: number;
  surah_name_arabic: string;
  surah_name_latin: string;
  surah_meaning_id: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  similarity: number;
  individual_scores: IndividualScores | null;
  model_count: number;
}

export interface SemanticSearchResponse {
  query: string;
  model: SemanticModelType;
  effective_threshold: number;
  adaptive_threshold: boolean;
  surah_filter: number | null;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  duration_ms: number;
  tokens: string[];
  oov_tokens: string[];
  items: SemanticSearchHit[];
}

export interface CombinationSearchRequest {
  query: string;
  combo: ComboType;
  threshold: number | null;
  require_both: boolean;
  use_voting_filter: boolean;
  voting_bonus: number;
  weight_a: number;
  weight_b: number;
  w2v_weight: number;
  ft_weight: number;
  glove_weight: number;
  surah_number?: number | null;
  page: number;
  page_size: number;
}

export interface ModelComboSummary {
  model_id: string;
  model_name: string;
  total_hits: number;
  avg_score: number;
  top_refs: string[];
}

export interface CombinationSearchResponse {
  query: string;
  combo: ComboType;
  combo_label: string;
  effective_threshold: number;
  adaptive_threshold: boolean;
  surah_filter: number | null;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  overlap_count: number;
  duration_ms: number;
  tokens: string[];
  model_summaries: ModelComboSummary[];
  items: SemanticSearchHit[];
}

export interface RecentSearchItem {
  id: number;
  query: string;
  mode: string;
  surah_filter: number | null;
  result_count: number;
  duration_ms: number;
  created_at: string;
}

export interface AuditLogItem {
  id: number;
  actor_id: number | null;
  actor_username: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details_json: string | null;
  ip_address: string;
  created_at: string;
}

export interface DashboardStats {
  surah_count: number;
  verse_count: number;
  user_count: number;
  active_user_count: number;
  total_searches: number;
  semantic_models: SemanticModelInfo[];
  recent_searches: RecentSearchItem[];
  recent_audit_logs: AuditLogItem[];
}

export interface AuditLogPage {
  items: AuditLogItem[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface CreateUserPayload {
  username: string;
  email: string;
  full_name: string;
  role: "admin" | "user";
  password: string;
}

export interface UpdateUserPayload {
  full_name?: string;
  role?: "admin" | "user";
  is_active?: boolean;
  password?: string;
}

// --- Evaluation V1 ---

export type EvalMethodType = "word2vec" | "fasttext" | "glove" | "multiview";

export interface EvaluationQueryOut {
  id: number;
  text: string;
  created_at: string;
  relevant_count: number;
  last_evaluated_at: string | null;
}

export interface RelevantVerseItem {
  id: number;
  verse_ref: string;
  surah_number: number | null;
  surah_name_latin: string | null;
  verse_number: number | null;
  arabic_text: string | null;
  translation_id: string | null;
}

export interface RelevantVersesPageOut {
  query_id: number;
  total: number;
  offset: number;
  limit: number;
  refs: string[];
  items: RelevantVerseItem[];
}

export interface RelevantVersesImportResponse {
  existing_before: number;
  inserted: number;
  duplicates: number;
  invalid_format: number;
  not_found_in_quran: number;
  total_after: number;
}

export interface XlsxSheetPreview {
  name: string;
  verses: string[];
  duplicates: number;
  total_cells: number;
  valid_format: number;
}

export interface XlsxParseResponse {
  filename: string;
  sheets: XlsxSheetPreview[];
}

export interface VerseBatchItem {
  verse_ref: string;
  surah_number: number;
  surah_name_arabic: string;
  surah_name_latin: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
}

export interface EvaluationMethodResult {
  method: string;
  label: string;
  error: string | null;
  threshold_used: number | null;
  result_limit: number | null;
  true_positive: number;
  false_positive: number;
  false_negative: number;
  precision: number;
  recall: number;
  f1: number;
  exec_time_ms: number;
  total_relevant: number;
  total_found: number;
  tp_verses: string[];
  fp_verses: string[];
  fn_verses: string[];
  found_verses: string[];
  expanded_queries: string[] | null;
}

export interface EvaluationRunSummary {
  best_method: string | null;
  best_label: string | null;
  best_f1: number | null;
  avg_precision: number | null;
  avg_recall: number | null;
  avg_f1: number | null;
  methods_succeeded: number;
  methods_failed: number;
}

export interface EvaluationRunResponse {
  query_id: number;
  query_text: string;
  total_relevant: number;
  saved: boolean;
  summary: EvaluationRunSummary;
  results: EvaluationMethodResult[];
}

export interface SavedEvaluationResultOut {
  id: number;
  method: string;
  label: string;
  threshold_used: number | null;
  result_limit: number | null;
  true_positive: number;
  false_positive: number;
  false_negative: number;
  precision: number;
  recall: number;
  f1: number;
  exec_time_ms: number;
  total_relevant: number;
  total_found: number;
  evaluated_at: string;
}

export interface EvaluationLogOut {
  id: number;
  method: string;
  old_f1: number | null;
  new_f1: number;
  changed_at: string;
}

// --- Evaluation V2 (Multi-View) / V3 (Terpadu) / V4 (Lab Batch) ---

export type MultiViewMethodMode = "weighted" | "voting" | "meta" | "all";
export type SweepModelType = "word2vec" | "fasttext" | "glove" | "multiview";

export interface MultiViewConfigIn {
  method: MultiViewMethodMode;
  w2v_weight: number;
  ft_weight: number;
  glove_weight: number;
  w2v_threshold: number;
  ft_threshold: number;
  glove_threshold: number;
  voting_bonus: number;
  use_voting_filter: boolean;
}

export interface EvaluationAdvancedMethodResult extends EvaluationMethodResult {
  accuracy: number;
  is_custom_override: boolean;
  multiview_strategy: string | null;
}

export interface MultiViewAnalysisOut {
  best_precision_label: string;
  best_precision: number;
  best_recall_label: string;
  best_recall: number;
  best_f1_label: string;
  best_f1: number;
  fastest_label: string;
  fastest_ms: number;
}

export interface EvaluationAdvancedRunResponse {
  query_id: number;
  query_text: string;
  total_relevant: number;
  saved: boolean;
  is_overridden: boolean;
  summary: EvaluationRunSummary;
  multiview_analysis: MultiViewAnalysisOut | null;
  results: EvaluationAdvancedMethodResult[];
}

export interface ThresholdSweepPoint {
  threshold: number;
  true_positive: number;
  false_positive: number;
  false_negative: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  total_found: number;
}

export interface ThresholdSweepResponse {
  query_id: number;
  query_text: string;
  model: SweepModelType;
  total_relevant: number;
  exec_time_ms: number;
  error: string | null;
  points: ThresholdSweepPoint[];
}

export interface CustomRuleOut {
  id: number;
  topic: string;
  w2v_threshold: number;
  ft_threshold: number;
  glove_threshold: number;
  precision: number;
  recall: number;
  f1_score: number;
  tp: number;
  fp: number;
  fn: number;
  notes: string | null;
  updated_at: string;
}

export interface CustomRulePayload {
  topic: string;
  w2v_threshold: number;
  ft_threshold: number;
  glove_threshold: number;
  precision: number;
  recall: number;
  f1_score: number;
  tp: number;
  fp: number;
  fn: number;
  notes?: string | null;
}

export interface CustomRuleBulkImportResponse {
  inserted: number;
  updated: number;
  total: number;
}

// --- Model Inspector Comparison ---

export interface ModelInspectRequest {
  word: string;
  model_left: SemanticModelType;
  model_right: SemanticModelType;
  top_k?: number;
  top_verses?: number;
}

export interface ViewSegment {
  model_id: string;
  label: string;
  start_dim: number;
  end_dim: number;
  dimension: number;
  found: boolean;
}

export interface VectorStats {
  dimension: number;
  l2_norm: number;
  min_val: number;
  max_val: number;
  mean_val: number;
  std_val: number;
  positive_count: number;
  negative_count: number;
  near_zero_count: number;
}

export interface InspectorSimilarWord {
  word: string;
  similarity: number;
  source_models: string[];
}

export interface InspectorVerseHit {
  id: number;
  ref: string;
  surah_number: number;
  surah_name_latin: string;
  verse_number: number;
  translation_id: string;
  similarity: number;
}

export type ModelMatchType = "exact" | "subword" | "phrase" | "multiview" | "oov";

export interface ModelInspectSide {
  model_id: SemanticModelType;
  model_name: string;
  source: string;
  vocab_size: number;
  ready: boolean;
  found: boolean;
  match_type: ModelMatchType;
  oov_reason: string | null;
  matched_tokens: string[];
  oov_tokens: string[];
  active_views: string[];
  oov_views: string[];
  view_segments: ViewSegment[];
  vector: VectorSummary | null;
  stats: VectorStats | null;
  similar_words: InspectorSimilarWord[];
  top_verses: InspectorVerseHit[];
}

export interface SharedNeighborItem {
  word: string;
  similarity_left: number;
  similarity_right: number;
  rank_left: number;
  rank_right: number;
  score_diff: number;
}

export interface ModelComparisonSummary {
  shared_similar_words: SharedNeighborItem[];
  left_only_words: string[];
  right_only_words: string[];
  neighbor_jaccard: number;
  neighbor_overlap_count: number;
  neighbor_union_count: number;
  shared_verse_refs: string[];
  verse_jaccard: number;
  same_dimension: boolean;
  dimension_left: number;
  dimension_right: number;
}

export interface ModelInspectResponse {
  word: string;
  normalized_tokens: string[];
  duration_ms: number;
  left: ModelInspectSide;
  right: ModelInspectSide;
  comparison: ModelComparisonSummary;
}

// --- Admin Research: Evaluation Dataset & Benchmark Report ---

export interface AdminEvalMethodScore {
  method: string;
  label: string;
  precision: number;
  recall: number;
  f1: number;
  true_positive: number;
  false_positive: number;
  false_negative: number;
  threshold_used: number | null;
  exec_time_ms: number;
  evaluated_at: string | null;
}

export interface AdminEvalDatasetItem {
  id: number;
  text: string;
  relevant_count: number;
  relevant_refs: string[];
  last_evaluated_at: string | null;
  latest_scores: Record<string, AdminEvalMethodScore>;
  best_method: string | null;
  best_f1: number | null;
}

export interface AdminEvalDatasetOverview {
  total_queries: number;
  total_relevant_verses: number;
  total_custom_rules: number;
  queries: AdminEvalDatasetItem[];
}

export interface BenchmarkMethodAggregate {
  method: string;
  label: string;
  queries_evaluated: number;
  avg_precision: number;
  avg_recall: number;
  avg_f1: number;
  avg_exec_time_ms: number;
  total_tp: number;
  total_fp: number;
  total_fn: number;
  best_query_count: number;
}

export interface BenchmarkReportResponse {
  generated_at: string;
  settings_snapshot: SearchSettings;
  models_snapshot: SemanticModelInfo[];
  query_count: number;
  evaluated_query_count: number;
  method_aggregates: BenchmarkMethodAggregate[];
  per_query: AdminEvalDatasetItem[];
}

// --- Admin Research: Search Analytics & OOV Coverage ---

export interface TopQueryStat {
  query: string;
  count: number;
  avg_results: number;
  avg_duration_ms: number;
  zero_hit_count: number;
  last_searched_at: string | null;
}

export interface ModeBreakdownStat {
  mode: string;
  count: number;
  avg_results: number;
  avg_duration_ms: number;
  zero_hit_count: number;
}

export interface OovTokenCount {
  token: string;
  count: number;
}

export interface ModelCoverageStat {
  model_id: string;
  model_name: string;
  source: string;
  ready: boolean;
  dimension: number;
  vocab_size: number;
  corpus_token_coverage: number;
  corpus_unique_coverage: number;
  covered_unique_tokens: number;
  total_unique_tokens: number;
  top_corpus_oov: OovTokenCount[];
  top_query_oov: OovTokenCount[];
}

export interface AdminAnalyticsResponse {
  total_searches: number;
  unique_queries: number;
  zero_hit_searches: number;
  avg_duration_ms: number;
  top_queries: TopQueryStat[];
  zero_hit_queries: TopQueryStat[];
  mode_breakdown: ModeBreakdownStat[];
  corpus_total_tokens: number;
  corpus_unique_tokens: number;
  model_coverage: ModelCoverageStat[];
}

// --- Admin Research: Stopwords Management & Tokenization Preview ---

export interface StopwordsConfigOut {
  words: string[];
  total_count: number;
  default_count: number;
  added_from_default: string[];
  removed_from_default: string[];
  keep_orang: boolean;
  updated_at: string;
  updated_by_id: number | null;
}

export interface TokenModelStatus {
  token: string;
  word2vec: boolean;
  fasttext: boolean;
  glove: boolean;
}

export interface TokenizePreviewResponse {
  raw_tokens: string[];
  removed_stopwords: string[];
  final_tokens: string[];
  token_coverage: TokenModelStatus[];
}

