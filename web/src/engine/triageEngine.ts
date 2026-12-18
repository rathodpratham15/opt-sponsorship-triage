import { getTodayIsoDate } from '../lib/today';
import type {
  Gate1ValidationError,
  LivenessResult,
  Table1Row,
  TimelineDetail,
  TimelineRiskTier,
  TriageInput,
} from '../types/triage';

function parseIsoDate(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

function normalizeKeyword(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Gate 1 — Timeline-input & keyword hard-stop validator.
 * Never substitutes silent defaults for required inputs.
 */
export function validateGate1(input: TriageInput): Gate1ValidationError[] {
  const errors: Gate1ValidationError[] = [];

  const programEnd = parseIsoDate(input.programEndDate);
  if (!input.programEndDate || !programEnd) {
    errors.push({
      field: 'programEndDate',
      code: 'G1_MISSING_PROGRAM_END',
      message: 'Program end date is required by Gate 1. No default date is substituted.',
    });
  }

  const optStart = parseIsoDate(input.optStartDate);
  if (!input.optStartDate || !optStart) {
    errors.push({
      field: 'optStartDate',
      code: 'G1_MISSING_OPT_START',
      message: 'OPT start date is required by Gate 1 to anchor work authorization expiry.',
    });
  }

  if (programEnd && optStart) {
    const gapDays = daysBetween(programEnd, optStart);
    if (gapDays < 1) {
      errors.push({
        field: 'optStartDate',
        code: 'G1_OPT_BEFORE_PROGRAM_END',
        message: 'Post-completion OPT start date must fall after the program end date.',
      });
    } else if (gapDays > 60) {
      errors.push({
        field: 'optStartDate',
        code: 'G1_OPT_EXCEEDS_60_DAYS',
        message: `OPT start date is ${gapDays} days after program end. Under 8 CFR 214.2(f)(10)(ii), post-completion OPT must begin within 60 days of program completion.`,
      });
    }
  }

  if (input.stemOptElected !== 'yes' && input.stemOptElected !== 'no') {
    errors.push({
      field: 'stemOptElected',
      code: 'G1_MISSING_STEM_ELECTION',
      message: 'Explicit STEM-OPT election (Yes or No) is required. Gate 1 does not assume STEM eligibility.',
    });
  }

  if (input.asOfDate && !parseIsoDate(input.asOfDate)) {
    errors.push({
      field: 'asOfDate',
      code: 'G1_INVALID_AS_OF_DATE',
      message: 'As-of date must be a valid calendar date (YYYY-MM-DD) or left blank.',
    });
  }

  const cleanedKeywords = Array.from(
    new Set(input.nicheKeywords.map(normalizeKeyword).filter((k) => k.length >= 2))
  );
  if (cleanedKeywords.length < 2) {
    errors.push({
      field: 'nicheKeywords',
      code: 'G1_MIN_KEYWORDS',
      message:
        'At least 2 niche technical keywords are required. Gate 1 never substitutes generic keywords for missing input.',
    });
  }

  return errors;
}

export const RISK_TIER_LABEL: Record<TimelineRiskTier, string> = {
  safe: 'Safe',
  compressed: 'Compressed',
  'cap-subject-mismatch': 'Cap-subject mismatch',
};

/**
 * Client-side preview of Gate 5, ported field-for-field from the real
 * engine/opt_stem_timeline.py::compute_tier() so the input form can show
 * instant feedback before submit. The submitted run's actual
 * `timeline_detail` always comes back from the server (/api/triage) and is
 * what the report screen renders -- this function is never used to produce
 * report output, only a pre-submit preview.
 */
export function previewTimelineDetail(input: TriageInput): TimelineDetail | null {
  const programEnd = parseIsoDate(input.programEndDate);
  const optStart = parseIsoDate(input.optStartDate);
  if (!programEnd || !optStart) return null;
  if (input.stemOptElected !== 'yes' && input.stemOptElected !== 'no') return null;

  const asOf = (input.asOfDate && parseIsoDate(input.asOfDate)) || parseIsoDate(getTodayIsoDate())!;
  const stemOptElected = input.stemOptElected === 'yes';

  const optEnd = addMonths(optStart, 12);
  const authorizationEnd = stemOptElected ? addMonths(optEnd, 24) : optEnd;

  const windows: number[] = [];
  for (let year = asOf.getUTCFullYear(); year <= authorizationEnd.getUTCFullYear() + 1; year++) {
    const registrationOpens = new Date(Date.UTC(year, 2, 1)); // March 1
    const capSubjectStart = new Date(Date.UTC(year, 9, 1)); // October 1
    if (registrationOpens >= asOf && capSubjectStart <= authorizationEnd) {
      windows.push(year);
    }
  }

  let tier: TimelineRiskTier;
  if (windows.length >= 2) tier = 'safe';
  else if (windows.length === 1) tier = 'compressed';
  else tier = 'cap-subject-mismatch';

  return {
    as_of: formatIsoDate(asOf),
    program_end: formatIsoDate(programEnd),
    opt_start: formatIsoDate(optStart),
    opt_end: formatIsoDate(optEnd),
    stem_opt_elected: stemOptElected,
    authorization_end: formatIsoDate(authorizationEnd),
    usable_registration_windows: windows,
    tier,
  };
}

function addMonths(date: Date, months: number): Date {
  const monthIndex = date.getUTCMonth() + months;
  const year = date.getUTCFullYear() + Math.floor(monthIndex / 12);
  const month = ((monthIndex % 12) + 12) % 12;
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(date.getUTCDate(), lastDayOfMonth);
  return new Date(Date.UTC(year, month, day));
}

function escapeCsv(val: string | number): string {
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports Table 1 (the real verified-sponsorship shortlist) plus whatever
 * Gate 6 liveness data has been fetched for this run, if any.
 */
export function buildShortlistCsv(table1: Table1Row[], liveness: LivenessResult[] | null): string {
  const livenessByCompany = new Map(liveness?.map((r) => [r.company_name, r]) ?? []);

  const headers = [
    'Company',
    'Industry',
    'Website',
    'City',
    'State',
    'Total_H1B_Approvals',
    'Approval_Rate',
    'Latest_Funding_Stage',
    'Latest_Funding_Date',
    'Median_Salary_Offered',
    'Matched_Sponsored_Title(s)',
    'Engineering_Keyword_Match',
    'DOL_LCA_FY2025_Matched',
    'DOL_LCA_FY2025_Total_Filings',
    'DOL_LCA_FY2025_Certified_Count',
    'Gate6_Checked',
    'Gate6_ATS_Platform',
    'Gate6_Niche_Matching_Postings',
    'Gate6_Confirmed_US',
  ];

  const rows = table1.map((row) => {
    const live = livenessByCompany.get(row.company_name);
    return [
      row.company_name,
      row.industry,
      row.website,
      row.city,
      row.state,
      row.total_approvals ?? '',
      row.approval_rate,
      row.latest_funding_stage,
      row.latest_funding_date,
      row.median_salary_offered,
      row.matched_title,
      row.engineering_keyword_match,
      row.dol_lca_fy2025 ? 'Yes' : 'No',
      row.dol_lca_fy2025?.total_filings ?? '',
      row.dol_lca_fy2025?.certified_count ?? '',
      live ? 'Yes' : 'Not checked',
      live?.ats_platform ?? '',
      live?.niche_match_count ?? '',
      live ? (live.confirmed_us ? 'Yes' : 'No') : '',
    ];
  });

  return [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}
