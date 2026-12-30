export type SearchMode = "all_words" | "any_word" | "exact_phrase" | "regex";
export type SemanticModelType = "word2vec" | "fasttext" | "glove" | "ensemble";
export type ComboType = "w2v_ft" | "w2v_glove" | "ft_glove" | "ensemble3";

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

export interface LexicalSearchRequest {
  query: string;
  mode: SearchMode;
  surah_number?: number | null;
  page: number;
  page_size: number;
}

export interface LexicalSearchHit {
  id: number;
  surah_number: number;
  surah_name_arabic: string;
  surah_name_latin: string;
  surah_meaning_id: string;
  verse_number: number;
  arabic_text: string;
  translation_id: string;
  match_mode: SearchMode;
}

export interface LexicalSearchResponse {
  query: string;
  mode: SearchMode;
  surah_filter: number | null;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  duration_ms: number;
  matched_terms: string[];
  regex_pattern: string | null;
  items: LexicalSearchHit[];
}

export interface SemanticModelInfo {
  id: SemanticModelType;
  name: string;
  description: string;
  source?: string;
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
  threshold_ensemble: number;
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
  max_regex_length: number;
  max_regex_scan_seconds: number;
}

export interface SearchSettings extends PublicSearchDefaults {
  updated_at: string;
  updated_by_id: number | null;
}

export type ModelBuildTarget = "all" | "word2vec" | "fasttext" | "glove";

export interface ModelBuildJobStatus {
  status: "idle" | "running" | "succeeded" | "failed";
  target: string | null;
  step: string;
  progress_percent: number;
  started_at: string | null;
  finished_at: string | null;
  built_models: string[];
  error: string | null;
  requested_by: string | null;
}

export interface ModelsOverviewResponse {
  fts_status: FtsStatus;
  semantic_models: SemanticModelInfo[];
  build_job: ModelBuildJobStatus;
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
  top_hits: TestBenchTopHit[];
  error: string | null;
}

export interface TestBenchResponse {
  query: string;
  engines: TestBenchEngineResult[];
}

export type BaseModelType = "word2vec" | "fasttext" | "glove";
export type EnsembleAggregation =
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
  aggregation_method: EnsembleAggregation | null;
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

export interface FtsStatus {
  total_verses: number;
  indexed_verses: number;
  total_surahs: number;
  healthy: boolean;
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
  fts_status: FtsStatus;
  semantic_models: SemanticModelInfo[];
  recent_searches: RecentSearchItem[];
  recent_audit_logs: AuditLogItem[];
}

export interface RebuildIndexResponse {
  indexed_verses: number;
  total_verses: number;
  duration_ms: number;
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

export type EvalMethodType =
  | "lexical"
  | "word2vec"
  | "fasttext"
  | "glove"
  | "ensemble"
  | "ontology_word2vec"
  | "ontology_fasttext"
  | "ontology_glove"
  | "ontology_ensemble";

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

// --- Evaluation V3 / V4 / V5 ---

export type EnsembleMethodMode = "weighted" | "voting" | "meta" | "all";
export type AdvancedEvalMethodType =
  | "lexical"
  | "word2vec"
  | "fasttext"
  | "glove"
  | "ensemble";
export type SweepModelType = "word2vec" | "fasttext" | "glove" | "ensemble";

export interface EnsembleConfigIn {
  method: EnsembleMethodMode;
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
  ensemble_strategy: string | null;
}

export interface EnsembleAnalysisOut {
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
  ensemble_analysis: EnsembleAnalysisOut | null;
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

