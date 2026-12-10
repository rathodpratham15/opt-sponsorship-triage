import { SAMPLE_EMPLOYER_DATASET, SOC_OCCUPATION_CATALOG } from '../data/sampleDataset';
import { fetchLiveJobBoard } from './liveAts';
import { getTodayIsoDate } from '../lib/today';
import type {
  ClassifiedJobPosting,
  ExcludedEmployerEntry,
  Gate1ValidationError,
  GateAuditStep,
  MatchedEmployerResult,
  RegistrationWindow,
  SocOccupationContext,
  TimelineAssessment,
  TimelineRiskTier,
  TriageInput,
  TriageReport,
  WorksiteClassification,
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

function addMonthsMinusOneDay(date: Date, months: number): Date {
  const result = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, date.getUTCDate()));
  result.setUTCDate(result.getUTCDate() - 1);
  return result;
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

/**
 * Gate 4 — Deterministic O*NET SOC & cognitive-pivot selection (runs once per run).
 */
export function selectSocPair(keywords: string[]): [SocOccupationContext, SocOccupationContext] {
  const normalized = keywords.map(normalizeKeyword);

  const scored = SOC_OCCUPATION_CATALOG.map((soc, index) => {
    let score = 0;
    for (const kw of normalized) {
      for (const socKw of soc.matchKeywords) {
        if (socKw === kw || socKw.includes(kw) || kw.includes(socKw)) {
          score += 2;
        }
      }
    }
    return { soc, score, index };
  });

  // Always preserve deterministic tie-breaking by catalog order (15-1252.00 then 15-1299.08)
  scored.sort((a, b) => b.score - a.score || a.index - b.index);

  return [scored[0].soc, scored[1].soc];
}

/**
 * Gate 5 — Deterministic USCIS OPT / STEM-OPT registration-window calculator.
 */
export function computeTimelineAssessment(input: TriageInput): TimelineAssessment {
  const effectiveAsOfStr =
    input.asOfDate && parseIsoDate(input.asOfDate) ? input.asOfDate : getTodayIsoDate();
  const asOfDate = parseIsoDate(effectiveAsOfStr)!;
  const optStart = parseIsoDate(input.optStartDate)!;
  const stemOptElected = input.stemOptElected === 'yes';

  const initialOptEnd = addMonthsMinusOneDay(optStart, 12);
  const authorizedEnd = addMonthsMinusOneDay(optStart, stemOptElected ? 36 : 12);

  const remainingDays = Math.max(0, daysBetween(asOfDate, authorizedEnd));
  const remainingMonthsFromAsOf = Number((remainingDays / 30.4375).toFixed(1));

  // Evaluate March H-1B electronic registration windows spanning asOfYear through authEndYear + 1
  const startYear = Math.min(asOfDate.getUTCFullYear(), optStart.getUTCFullYear());
  const endYear = authorizedEnd.getUTCFullYear() + 1;
  const windows: RegistrationWindow[] = [];

  for (let year = startYear; year <= endYear; year++) {
    const cutoff = new Date(Date.UTC(year, 2, 18)); // March 18 approximate USCIS registration close
    const windowStart = new Date(Date.UTC(year, 2, 1)); // March 1
    const oct1 = new Date(Date.UTC(year, 9, 1)); // Oct 1 cap-subject effective date
    const fiscalYear = `FY${year + 1}`;
    const registrationMonth = `March ${year}`;

    if (cutoff < asOfDate) {
      windows.push({
        fiscalYear,
        registrationMonth,
        cutoffDate: formatIsoDate(cutoff),
        status: 'past',
      });
    } else if (authorizedEnd < windowStart) {
      windows.push({
        fiscalYear,
        registrationMonth,
        cutoffDate: formatIsoDate(cutoff),
        status: 'expired',
      });
    } else {
      let capGapNote: string | undefined;
      if (authorizedEnd >= windowStart && authorizedEnd < oct1) {
        capGapNote = 'Expires before Oct 1 start; requires timely H-1B Cap-Gap extension if selected.';
      }
      windows.push({
        fiscalYear,
        registrationMonth,
        cutoffDate: formatIsoDate(cutoff),
        status: 'usable',
        capGapNote,
      });
    }
  }

  // Keep only relevant windows (at most 1 prior window + usable/next expired window for compact display)
  const usableWindows = windows.filter((w) => w.status === 'usable');
  const usableWindowCount = usableWindows.length;

  let riskTier: TimelineRiskTier;
  let riskTierLabel: string;
  let riskExplanation: string;

  if (usableWindowCount === 0) {
    riskTier = 'critical';
    riskTierLabel = 'Critical Risk';
    riskExplanation =
      'Zero remaining March H-1B cap registration windows fall before your projected work authorization expiry.';
  } else if (usableWindowCount === 1) {
    riskTier = 'high';
    riskTierLabel = 'High Risk';
    riskExplanation =
      'Only 1 H-1B registration window remains before authorization expires. Prioritize employers willing to register in your first eligible March cycle.';
  } else if (usableWindowCount === 2) {
    riskTier = 'elevated';
    riskTierLabel = 'Elevated Risk';
    riskExplanation =
      '2 annual H-1B registration windows remain before authorization expires. Delayed sponsorship policies (e.g., 1-year tenure wait) reduce effective lottery attempts.';
  } else {
    riskTier = 'standard';
    riskTierLabel = 'Standard Window';
    riskExplanation = `${usableWindowCount} annual H-1B registration windows remain within your authorized OPT/STEM-OPT period.`;
  }

  return {
    effectiveAsOfDate: effectiveAsOfStr,
    programEndDate: input.programEndDate,
    optStartDate: input.optStartDate,
    stemOptElected,
    initialOptEndDate: formatIsoDate(initialOptEnd),
    authorizedEndDate: formatIsoDate(authorizedEnd),
    remainingMonthsFromAsOf,
    usableWindowCount,
    riskTier,
    riskTierLabel,
    riskExplanation,
    windows: windows.slice(0, 5),
  };
}

/**
 * Gate 6 — Deterministic US-worksite location classifier (zero LLM heuristics).
 */
export function classifyWorksiteLocation(rawLocation: string): {
  classification: WorksiteClassification;
  rule: string;
} {
  const loc = rawLocation.trim();
  if (!loc || /^(distributed|flexible|anywhere|remote|tbd|unspecified)$/i.test(loc)) {
    return {
      classification: 'unknown',
      rule: 'No geographic token present (generic "Distributed"/"Flexible"/blank string).',
    };
  }

  const lower = loc.toLowerCase();

  // Check multi-region ambiguous strings first (e.g. "Remote — US & Canada", "North America", "Americas", "US / Canada / Europe")
  if (
    /americas|north america|us\s*(&|\/|and)\s*canada|global|overlap|emea/.test(lower)
  ) {
    return {
      classification: 'ambiguous',
      rule: 'Multi-country or regional scope token detected; US-only work authorization eligibility unverified from location string alone.',
    };
  }

  // Check explicit non-US cities/countries
  if (
    /\b(uk|united kingdom|london|germany|berlin|france|paris|ireland|dublin|canada|toronto|vancouver|australia|melbourne|sydney|netherlands|amsterdam|apac|india|singapore)\b/.test(
      lower
    )
  ) {
    return {
      classification: 'non_us',
      rule: 'Explicit non-US country or metropolitan worksite token matched.',
    };
  }

  // Check explicit US states or "United States" / "Remote (US)" / "US Remote"
  if (
    /\b(united states|usa|u\.s\.)\b/.test(lower) ||
    /\bremote\s*[\(\-—]?\s*us\b|\bus\s+remote\b/.test(lower) ||
    /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/.test(
      loc
    )
  ) {
    return {
      classification: 'confirmed_us',
      rule: 'Matched explicit US postal state abbreviation or explicit United States remote designation.',
    };
  }

  return {
    classification: 'unknown',
    rule: 'Location token did not match deterministic US state/country or non-US exclusion dictionaries.',
  };
}

export function matchKeywordsAgainstTextAndTags(
  userKeywords: string[],
  title: string,
  tags: string[]
): string[] {
  const titleLower = title.toLowerCase();
  const normalizedTags = tags.map((t) => t.toLowerCase());
  const matched: string[] = [];

  for (const kw of userKeywords) {
    const clean = normalizeKeyword(kw);
    if (!clean) continue;

    const hitTitle = titleLower.includes(clean);
    const hitTag = normalizedTags.some(
      (tag) => tag === clean || tag.includes(clean) || clean.includes(tag)
    );
    if (hitTitle || hitTag) {
      matched.push(clean);
    }
  }

  return Array.from(new Set(matched));
}

/**
 * Full 6-Gate Deterministic Pipeline Execution (Sample Fixture Mode).
 */
export function runDeterministicTriage(input: TriageInput): TriageReport {
  const cleanedKeywords = Array.from(
    new Set(input.nicheKeywords.map(normalizeKeyword).filter((k) => k.length >= 2))
  );

  const normalizedInput: TriageInput = {
    ...input,
    nicheKeywords: cleanedKeywords,
  };

  const universeCount = SAMPLE_EMPLOYER_DATASET.length;
  const excludedEmployers: ExcludedEmployerEntry[] = [];

  // Gate 2 — Sponsorship-evidence gate (exclude 0 recorded H-1B approvals)
  const gate2Passed = [];
  for (const employer of SAMPLE_EMPLOYER_DATASET) {
    if (employer.totalApprovals <= 0) {
      excludedEmployers.push({
        employerId: employer.id,
        employerName: employer.name,
        domain: employer.domain,
        excludedAtGate: 2,
        totalApprovals: 0,
        reason: 'Excluded at Gate 2: 0 recorded H-1B approvals in FY2022–FY2025 USCIS sponsorship index.',
      });
    } else {
      gate2Passed.push(employer);
    }
  }

  // Gate 3 — Role-match gate (match user's own keywords against historically sponsored titles)
  const shortlist: MatchedEmployerResult[] = [];
  const allLivePostings: ClassifiedJobPosting[] = [];

  for (const employer of gate2Passed) {
    const matchedTitles: MatchedEmployerResult['matchedTitles'] = [];
    const employerKeywordHits = new Set<string>();

    for (const sponsoredTitle of employer.sponsoredTitles) {
      const hits = matchKeywordsAgainstTextAndTags(
        cleanedKeywords,
        sponsoredTitle.title,
        sponsoredTitle.keywords
      );
      if (hits.length > 0) {
        hits.forEach((h) => employerKeywordHits.add(h));
        matchedTitles.push({
          title: sponsoredTitle.title,
          approvals: sponsoredTitle.approvals,
          socCode: sponsoredTitle.socCode,
          matchedKeywords: hits,
        });
      }
    }

    if (matchedTitles.length === 0) {
      excludedEmployers.push({
        employerId: employer.id,
        employerName: employer.name,
        domain: employer.domain,
        excludedAtGate: 3,
        totalApprovals: employer.totalApprovals,
        reason: `Excluded at Gate 3: ${employer.totalApprovals} recorded H-1B approvals, but 0 historically sponsored titles matched [${cleanedKeywords.join(', ')}].`,
      });
      continue;
    }

    // Gate 6 (opt-in) is a real, live network call — not computable
    // synchronously. Populated afterward by runLiveGate6Check(), called from
    // the UI once this base report (and its shortlist) exists.
    shortlist.push({
      employer,
      matchedTitles,
      matchedKeywordSet: Array.from(employerKeywordHits).sort(),
      livePostings: [],
      worksiteSummary: { confirmed_us: 0, ambiguous: 0, non_us: 0, unknown: 0, total: 0 },
    });
  }

  // Strictly alphabetical default order — shortlist is NEVER a ranking
  shortlist.sort((a, b) => a.employer.name.localeCompare(b.employer.name));
  allLivePostings.sort(
    (a, b) =>
      a.companyName.localeCompare(b.companyName) || a.title.localeCompare(b.title)
  );
  excludedEmployers.sort(
    (a, b) => a.excludedAtGate - b.excludedAtGate || a.employerName.localeCompare(b.employerName)
  );

  // Gate 4 — SOC / cognitive-pivot context (once per run)
  const socPair = selectSocPair(cleanedKeywords);

  // Gate 5 — Timeline-risk assessment
  const timeline = computeTimelineAssessment(normalizedInput);

  // Optional DOL/ETA LCA FY2025 annotation metrics (never a filter)
  const lcaMatchedCount = shortlist.filter((s) => s.employer.lcaFy2025.matched).length;
  const totalShortlisted = shortlist.length;
  const matchRatePct =
    totalShortlisted > 0 ? Number(((lcaMatchedCount / totalShortlisted) * 100).toFixed(1)) : 0;

  const gateAudit: GateAuditStep[] = [
    {
      gateNumber: 1,
      name: 'Timeline-input gate',
      status: 'passed',
      inputCount: 1,
      outputCount: 1,
      excludedCount: 0,
      summary: `Validated program end (${normalizedInput.programEndDate}), OPT start (${normalizedInput.optStartDate}), STEM-OPT (${normalizedInput.stemOptElected}), and ${cleanedKeywords.length} explicit niche keywords.`,
    },
    {
      gateNumber: 2,
      name: 'Sponsorship-evidence gate',
      status: 'passed',
      inputCount: universeCount,
      outputCount: gate2Passed.length,
      excludedCount: universeCount - gate2Passed.length,
      summary: `Excluded ${universeCount - gate2Passed.length} employers with 0 recorded FY2022–FY2025 H-1B approvals.`,
    },
    {
      gateNumber: 3,
      name: 'Role-match gate',
      status: 'passed',
      inputCount: gate2Passed.length,
      outputCount: shortlist.length,
      excludedCount: gate2Passed.length - shortlist.length,
      summary: `Matched ${shortlist.length} employers whose historically sponsored H-1B titles intersect [${cleanedKeywords.join(', ')}].`,
    },
    {
      gateNumber: 4,
      name: 'SOC / cognitive-pivot gate',
      status: 'passed',
      inputCount: 1,
      outputCount: 2,
      excludedCount: 0,
      summary: `Mapped run keywords once to O*NET SOC pair ${socPair[0].socCode} and ${socPair[1].socCode} with BLS OEWS wage bands.`,
    },
    {
      gateNumber: 5,
      name: 'Timeline-risk gate',
      status: 'passed',
      inputCount: 1,
      outputCount: timeline.usableWindowCount,
      excludedCount: 0,
      summary: `Computed ${timeline.usableWindowCount} usable March H-1B registration window(s) prior to ${timeline.authorizedEndDate} (${timeline.riskTierLabel}).`,
    },
    {
      gateNumber: 6,
      name: 'Liveness & US-worksite gate',
      status: 'skipped',
      inputCount: shortlist.length,
      outputCount: 0,
      excludedCount: 0,
      summary: normalizedInput.checkLiveJobBoards
        ? `Live ATS check requested for ${shortlist.length} shortlisted employer(s); results populate once the browser finishes querying each employer's real Greenhouse/Lever/Ashby board.`
        : 'Skipped by user preference (opt-in live ATS network calls disabled).',
    },
  ];

  // Deterministic short run fingerprint derived from input parameters
  const fingerprintBase = `${normalizedInput.programEndDate}|${normalizedInput.optStartDate}|${normalizedInput.stemOptElected}|${cleanedKeywords.join(',')}|${normalizedInput.checkLiveJobBoards ? '1' : '0'}`;
  let hash = 2166136261;
  for (let i = 0; i < fingerprintBase.length; i++) {
    hash ^= fingerprintBase.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const runId = `RUN-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

  return {
    runId,
    generatedAtIso: `${timeline.effectiveAsOfDate}T00:00:00Z`,
    isSampleDataset: true,
    inputs: normalizedInput,
    timeline,
    socPair,
    shortlist,
    allLivePostings,
    lcaStats: {
      matchedCount: lcaMatchedCount,
      totalShortlisted,
      matchRatePct,
      unmatchedCount: totalShortlisted - lcaMatchedCount,
    },
    gateAudit,
    excludedEmployers,
  };
}

export interface LiveGate6PerCompanyStatus {
  employerId: string;
  employerName: string;
  ats: string;
  boardSlug: string;
  found: boolean;
  matchedPostingCount: number;
  error?: string;
}

export interface LiveGate6Result {
  shortlist: MatchedEmployerResult[];
  allLivePostings: ClassifiedJobPosting[];
  gateAuditStep: GateAuditStep;
  perCompanyStatus: LiveGate6PerCompanyStatus[];
}

/**
 * Gate 6 for real. Calls each shortlisted employer's real, public
 * Greenhouse/Lever/Ashby job board live, from the browser (see
 * ../engine/liveAts.ts), then runs the exact same keyword-match and
 * US-worksite classification logic used everywhere else in this file.
 */
export async function runLiveGate6Check(
  shortlist: MatchedEmployerResult[],
  keywords: string[]
): Promise<LiveGate6Result> {
  const perCompanyStatus: LiveGate6PerCompanyStatus[] = [];
  const allLivePostings: ClassifiedJobPosting[] = [];

  const updatedShortlist = await Promise.all(
    shortlist.map(async (entry) => {
      const { employer } = entry;
      const result = await fetchLiveJobBoard(employer.ats, employer.boardSlug);

      const worksiteSummary = { confirmed_us: 0, ambiguous: 0, non_us: 0, unknown: 0, total: 0 };
      const employerLivePostings: ClassifiedJobPosting[] = [];

      for (const posting of result.postings) {
        const hits = matchKeywordsAgainstTextAndTags(keywords, posting.title, posting.tags);
        if (hits.length === 0) continue;
        const { classification, rule } = classifyWorksiteLocation(posting.rawLocation);
        const classified: ClassifiedJobPosting = {
          ...posting,
          companyId: employer.id,
          companyName: employer.name,
          matchedKeywords: hits,
          worksiteClassification: classification,
          classificationRule: rule,
        };
        employerLivePostings.push(classified);
        allLivePostings.push(classified);
        worksiteSummary[classification] += 1;
        worksiteSummary.total += 1;
      }

      perCompanyStatus.push({
        employerId: employer.id,
        employerName: employer.name,
        ats: employer.ats,
        boardSlug: employer.boardSlug,
        found: result.found,
        matchedPostingCount: employerLivePostings.length,
        error: result.error,
      });

      return { ...entry, livePostings: employerLivePostings, worksiteSummary };
    })
  );

  allLivePostings.sort(
    (a, b) => a.companyName.localeCompare(b.companyName) || a.title.localeCompare(b.title)
  );

  const confirmedUsCount = allLivePostings.filter(
    (p) => p.worksiteClassification === 'confirmed_us'
  ).length;
  const ambiguousCount = allLivePostings.filter((p) => p.worksiteClassification === 'ambiguous').length;
  const boardsFound = perCompanyStatus.filter((s) => s.found).length;
  const boardsErrored = perCompanyStatus.filter((s) => s.error).length;

  const gateAuditStep: GateAuditStep = {
    gateNumber: 6,
    name: 'Liveness & US-worksite gate',
    status: 'passed',
    inputCount: shortlist.length,
    outputCount: allLivePostings.length,
    excludedCount: 0,
    summary: `Queried ${shortlist.length} real public ATS board(s) live from the browser just now (Greenhouse/Lever/Ashby) — ${boardsFound} board(s) found, ${shortlist.length - boardsFound} not found or currently empty${boardsErrored ? `, ${boardsErrored} request error(s)` : ''}. Classified ${allLivePostings.length} matching posting(s) (${confirmedUsCount} confirmed US, ${ambiguousCount} ambiguous).`,
  };

  return { shortlist: updatedShortlist, allLivePostings, gateAuditStep, perCompanyStatus };
}

export function buildShortlistCsv(report: TriageReport): string {
  const headers = [
    'Company',
    'Domain',
    'HQ',
    'H1B_Approvals_FY22_FY25',
    'Matched_Keywords',
    'Matched_Sponsored_Titles',
    'LCA_FY2025_Matched',
    'LCA_FY2025_Certified_Count',
    'LCA_FY2025_Median_Wage_USD',
    'ATS_Provider',
    'Live_Matching_Postings',
    'Confirmed_US_Postings',
    'Ambiguous_Postings',
    'Non_US_Postings',
    'Unknown_Postings',
  ];

  const escapeCsv = (val: string | number): string => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = report.shortlist.map((item) => [
    item.employer.name,
    item.employer.domain,
    item.employer.hqLocation,
    item.employer.totalApprovals,
    item.matchedKeywordSet.join('; '),
    item.matchedTitles.map((t) => `${t.title} (${t.approvals})`).join(' | '),
    item.employer.lcaFy2025.matched ? 'Yes' : 'No',
    item.employer.lcaFy2025.certifiedCount ?? '',
    item.employer.lcaFy2025.medianWageUsd ?? '',
    item.employer.ats,
    report.inputs.checkLiveJobBoards ? item.worksiteSummary.total : 'Not Checked',
    report.inputs.checkLiveJobBoards ? item.worksiteSummary.confirmed_us : 'Not Checked',
    report.inputs.checkLiveJobBoards ? item.worksiteSummary.ambiguous : 'Not Checked',
    report.inputs.checkLiveJobBoards ? item.worksiteSummary.non_us : 'Not Checked',
    report.inputs.checkLiveJobBoards ? item.worksiteSummary.unknown : 'Not Checked',
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}
