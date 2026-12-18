export type AppScreen = 'overview' | 'form' | 'report' | 'methodology';

export type StemOptSelection = '' | 'yes' | 'no';

export interface TriageInput {
  programEndDate: string; // YYYY-MM-DD
  optStartDate: string; // YYYY-MM-DD
  stemOptElected: StemOptSelection;
  asOfDate: string; // optional YYYY-MM-DD
  nicheKeywords: string[];
  checkLiveJobBoards: boolean;
}

export interface Gate1ValidationError {
  field: 'programEndDate' | 'optStartDate' | 'stemOptElected' | 'asOfDate' | 'nicheKeywords';
  code: string;
  message: string;
}

// Matches engine/opt_sponsorship_triage.py's classify_location() return
// values exactly -- 'us', not 'confirmed_us'.
export type WorksiteClassification = 'us' | 'ambiguous' | 'non_us' | 'unknown';

export type TimelineRiskTier = 'safe' | 'compressed' | 'cap-subject-mismatch';

// Mirrors engine/opt_stem_timeline.py's compute_tier() return dict exactly.
export interface TimelineDetail {
  as_of: string;
  program_end: string;
  opt_start: string;
  opt_end: string;
  stem_opt_elected: boolean;
  authorization_end: string;
  usable_registration_windows: number[];
  tier: TimelineRiskTier;
}

// Mirrors engine/opt_sponsorship_triage.py's soc_codes_reported entries.
export interface SocCodeRow {
  onet_soc_code: string;
  title: string;
  cognitive_pivot_score: string;
  annual_median_wage: string;
}

// Mirrors dol_lca_row_for_api() -- the real DOL/ETA FY2025 aggregate has no
// wage field at all (see data/dol_lca_fy2025-audit.md).
export interface DolLcaFy2025Row {
  total_filings: number | null;
  certified_count: number | null;
  denied_count: number | null;
  withdrawn_count: number | null;
  other_status_count: number | null;
  top_soc_code: string;
  top_soc_title: string;
  top_worksite_states: string;
}

// Mirrors table1_row_for_api() -- one cumulative approval count per
// company, one semicolon-joined matched-title string, no per-title
// approval/SOC split.
export interface Table1Row {
  company_name: string;
  industry: string;
  website: string;
  city: string;
  state: string;
  latest_funding_stage: string;
  latest_funding_date: string;
  total_approvals: number | null;
  total_denials: number | null;
  approval_rate: string;
  median_salary_offered: string;
  matched_title: string;
  engineering_keyword_match: 'yes' | 'no';
  dol_lca_fy2025: DolLcaFy2025Row | null;
}

// Mirrors table2_row_for_api() -- niche-keyword-matched companies with no
// recorded H-1B sponsorship history (Gate 2 fail, Gate 3 pass).
export interface Table2Row {
  company_name: string;
  industry: string;
  latest_funding_stage: string;
  latest_funding_date: string;
  median_salary_offered: string;
}

// Mirrors funding_flag_row_for_api().
export interface FundingFlagRow {
  company_name: string;
  latest_funding_stage: string;
  total_approvals: number | null;
}

// Mirrors check_company_liveness()'s per-posting niche_matches entries.
export interface LivenessNicheMatch {
  title: string;
  location: string;
  location_class: WorksiteClassification;
  job_id: string;
  source_url: string;
  department: string;
  date_posted: string;
}

// Mirrors check_company_liveness()'s return dict exactly.
export interface LivenessResult {
  company_name: string;
  ats_platform: string | null;
  detection_status: string;
  open_job_count: number;
  ats_url: string;
  niche_matches: LivenessNicheMatch[];
  niche_match_count: number;
  confirmed_us: boolean;
}

export interface GateJson {
  gate_name: string;
  status: string;
  rows_passed?: number;
  rows_matched?: number;
  codes?: string[];
  tier?: TimelineRiskTier;
  companies_checked?: number;
  niche_matching_companies?: number;
  confirmed_us_companies?: number;
}

export interface DolLcaCrossReferenceSummary {
  checked: boolean;
  table1_matched_count: number;
  table1_total: number;
  source_audit: string;
}

// Mirrors build_report_json()'s return dict exactly -- this is the real
// engine's own JSON, not a frontend-invented reshaping of it.
export interface TriageReportJson {
  run_id: string;
  generated_at: string;
  student_timeline: {
    program_end: string;
    opt_start: string;
    stem_opt_elected: boolean;
  };
  niche_keywords: string[];
  total_rows_scanned: number;
  sponsor_evidence_count: number;
  sponsor_match_count: number;
  no_sponsor_history_count: number;
  funding_stage_implausibility_flag_count: number;
  gates: GateJson[];
  soc_codes_reported: SocCodeRow[];
  timeline_risk_tier: TimelineRiskTier;
  timeline_detail: TimelineDetail;
  liveness_check: LivenessResult[] | string;
  dol_lca_fy2025_cross_reference: DolLcaCrossReferenceSummary | string;
  table1: Table1Row[];
  table2: Table2Row[];
  funding_flagged: FundingFlagRow[];
}

// What the frontend actually renders: the real API response, plus the
// input that produced it. Gate 6 (liveness_check) starts as the string
// the API returns when --check-liveness-equivalent wasn't requested, and
// is overlaid with a real LivenessResult[] once the user runs it from the
// report screen.
export interface TriageReport {
  json: TriageReportJson;
  inputs: TriageInput;
}

export interface ApiErrorBody {
  error: string;
  detail?: string;
}
