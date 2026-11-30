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

export type WorksiteClassification = 'confirmed_us' | 'ambiguous' | 'non_us' | 'unknown';

export type AtsProvider = 'Greenhouse' | 'Lever' | 'Ashby';

export interface LiveJobPostingRecord {
  id: string;
  title: string;
  ats: AtsProvider;
  boardSlug: string;
  rawLocation: string;
  postedDate: string;
  department: string;
  tags: string[];
}

export interface ClassifiedJobPosting extends LiveJobPostingRecord {
  companyId: string;
  companyName: string;
  matchedKeywords: string[];
  worksiteClassification: WorksiteClassification;
  classificationRule: string;
}

export interface LcaFy2025Record {
  matched: boolean;
  legalEntityName?: string;
  certifiedCount?: number;
  medianWageUsd?: number;
  wageLevelDistribution?: string; // e.g., "L2: 52% · L3: 34% · L4: 14%"
  primaryStates?: string[];
  unmatchedReason?: string;
}

export interface HistoricalSponsoredTitle {
  title: string;
  approvals: number;
  socCode: string;
  keywords: string[];
}

export interface EmployerRecord {
  id: string;
  name: string;
  domain: string;
  hqLocation: string;
  ats: AtsProvider;
  boardSlug: string;
  approvalsByYear: {
    fy2022: number;
    fy2023: number;
    fy2024: number;
    fy2025: number;
  };
  totalApprovals: number;
  denialRatePct: number;
  sponsoredTitles: HistoricalSponsoredTitle[];
  lcaFy2025: LcaFy2025Record;
  livePostings: LiveJobPostingRecord[];
}

export interface MatchedEmployerResult {
  employer: EmployerRecord;
  matchedTitles: Array<{
    title: string;
    approvals: number;
    socCode: string;
    matchedKeywords: string[];
  }>;
  matchedKeywordSet: string[];
  livePostings: ClassifiedJobPosting[];
  worksiteSummary: {
    confirmed_us: number;
    ambiguous: number;
    non_us: number;
    unknown: number;
    total: number;
  };
}

export interface SocOccupationContext {
  socCode: string;
  title: string;
  blsMedianWageUsd: number;
  blsP75WageUsd: number;
  blsP90WageUsd: number;
  onetJobZone: string;
  analyticalDemandScore: string; // e.g. "92 / 100 (O*NET Systems Analysis)"
  cognitivePivotNote: string;
  matchKeywords: string[];
}

export type TimelineRiskTier = 'critical' | 'high' | 'elevated' | 'standard';

export interface RegistrationWindow {
  fiscalYear: string; // e.g. "FY2028"
  registrationMonth: string; // e.g. "March 2027"
  cutoffDate: string; // e.g. "2027-03-18"
  status: 'usable' | 'past' | 'expired';
  capGapNote?: string;
}

export interface TimelineAssessment {
  effectiveAsOfDate: string;
  programEndDate: string;
  optStartDate: string;
  stemOptElected: boolean;
  initialOptEndDate: string;
  authorizedEndDate: string;
  remainingMonthsFromAsOf: number;
  usableWindowCount: number;
  riskTier: TimelineRiskTier;
  riskTierLabel: string;
  riskExplanation: string;
  windows: RegistrationWindow[];
}

export interface ExcludedEmployerEntry {
  employerId: string;
  employerName: string;
  domain: string;
  excludedAtGate: 2 | 3;
  totalApprovals: number;
  reason: string;
}

export interface GateAuditStep {
  gateNumber: number;
  name: string;
  status: 'passed' | 'skipped';
  inputCount: number;
  outputCount: number;
  excludedCount: number;
  summary: string;
}

export interface TriageReport {
  runId: string;
  generatedAtIso: string;
  isSampleDataset: true;
  inputs: TriageInput;
  timeline: TimelineAssessment;
  socPair: [SocOccupationContext, SocOccupationContext];
  shortlist: MatchedEmployerResult[];
  allLivePostings: ClassifiedJobPosting[];
  lcaStats: {
    matchedCount: number;
    totalShortlisted: number;
    matchRatePct: number;
    unmatchedCount: number;
  };
  gateAudit: GateAuditStep[];
  excludedEmployers: ExcludedEmployerEntry[];
}
