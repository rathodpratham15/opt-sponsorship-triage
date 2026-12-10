import { Fragment, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { buildShortlistCsv } from '../engine/triageEngine';
import type {
  MatchedEmployerResult,
  TriageReport,
  WorksiteClassification,
} from '../types/triage';
import { GateStatusStamp, RiskTierStamp, WorksiteStamp } from './StatusStamp';

interface ReportScreenProps {
  report: TriageReport;
  onEditInputs: () => void;
  onRunGate6Now: () => void;
  isRunningGate6: boolean;
}

type ShortlistFilter = 'all' | 'confirmed_us' | 'lca_matched' | 'lca_unmatched';
type ShortlistSort = 'alpha' | 'approvals_desc' | 'lca_desc' | 'us_postings_desc';
type WorksiteFilter = 'all' | WorksiteClassification;

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ReportScreen({
  report,
  onEditInputs,
  onRunGate6Now,
  isRunningGate6,
}: ReportScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [shortlistFilter, setShortlistFilter] = useState<ShortlistFilter>('all');
  const [shortlistSort, setShortlistSort] = useState<ShortlistSort>('alpha');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [worksiteFilter, setWorksiteFilter] = useState<WorksiteFilter>('all');
  const [showExclusions, setShowExclusions] = useState(false);

  const toggleRowExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const worksiteCounts = useMemo(() => {
    const counts = {
      all: report.allLivePostings.length,
      confirmed_us: 0,
      ambiguous: 0,
      non_us: 0,
      unknown: 0,
    };
    for (const p of report.allLivePostings) {
      counts[p.worksiteClassification] += 1;
    }
    return counts;
  }, [report.allLivePostings]);

  const employersWithConfirmedUs = useMemo(
    () => report.shortlist.filter((item) => item.worksiteSummary.confirmed_us > 0).length,
    [report.shortlist]
  );

  const filteredShortlist = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = report.shortlist.filter((item) => {
      if (shortlistFilter === 'confirmed_us' && item.worksiteSummary.confirmed_us === 0) {
        return false;
      }
      if (shortlistFilter === 'lca_matched' && !item.employer.lcaFy2025.matched) {
        return false;
      }
      if (shortlistFilter === 'lca_unmatched' && item.employer.lcaFy2025.matched) {
        return false;
      }
      if (!q) return true;

      const inName = item.employer.name.toLowerCase().includes(q);
      const inDomain = item.employer.domain.toLowerCase().includes(q);
      const inTitle = item.matchedTitles.some((t) => t.title.toLowerCase().includes(q));
      const inKw = item.matchedKeywordSet.some((k) => k.toLowerCase().includes(q));
      return inName || inDomain || inTitle || inKw;
    });

    const sorted = [...filtered];
    sorted.sort((a: MatchedEmployerResult, b: MatchedEmployerResult) => {
      if (shortlistSort === 'approvals_desc') {
        return b.employer.totalApprovals - a.employer.totalApprovals || a.employer.name.localeCompare(b.employer.name);
      }
      if (shortlistSort === 'lca_desc') {
        const aVal = a.employer.lcaFy2025.certifiedCount ?? -1;
        const bVal = b.employer.lcaFy2025.certifiedCount ?? -1;
        return bVal - aVal || a.employer.name.localeCompare(b.employer.name);
      }
      if (shortlistSort === 'us_postings_desc') {
        return (
          b.worksiteSummary.confirmed_us - a.worksiteSummary.confirmed_us ||
          b.worksiteSummary.total - a.worksiteSummary.total ||
          a.employer.name.localeCompare(b.employer.name)
        );
      }
      return a.employer.name.localeCompare(b.employer.name);
    });

    return sorted;
  }, [report.shortlist, searchQuery, shortlistFilter, shortlistSort]);

  const filteredLivePostings = useMemo(() => {
    if (worksiteFilter === 'all') return report.allLivePostings;
    return report.allLivePostings.filter((p) => p.worksiteClassification === worksiteFilter);
  }, [report.allLivePostings, worksiteFilter]);

  const handleExportCsv = () => {
    const csv = buildShortlistCsv(report);
    triggerFileDownload(`opt-sponsorship-triage-${report.runId}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  const handleExportJson = () => {
    triggerFileDownload(
      `opt-sponsorship-triage-${report.runId}.json`,
      JSON.stringify(report, null, 2),
      'application/json'
    );
  };

  const universeSize = report.gateAudit.find((g) => g.gateNumber === 2)?.inputCount ?? 0;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-8">
      {/* Sample Data Disclosure Banner & Report Masthead */}
      <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm">
        <div className="px-5 py-2.5 bg-[#F1F3F5]/90 dark:bg-[#1A222C] border-b border-[#DDE2E7] dark:border-[#26303D] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#4A5563] dark:text-[#9AA7B5]">
            <span className="font-mono font-semibold text-[#9A5B13] dark:text-[#FBBF24]">
              SAMPLE DATA FIXTURE
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Illustrative deterministic run against local 24-employer dataset (production connects
              to Python backend).
            </span>
          </div>
          <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] tabular-nums">
            {report.runId} · As of {report.timeline.effectiveAsOfDate}
          </span>
        </div>

        <div className="px-5 py-5 sm:px-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111820] dark:text-[#E6EDF3]">
              OPT Sponsorship Triage Report
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4A5563] dark:text-[#9AA7B5]">
              <span>
                Keywords:{' '}
                <span className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                  {report.inputs.nicheKeywords.join(', ')}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                STEM OPT:{' '}
                <span className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                  {report.timeline.stemOptElected ? 'Elected (36 mo)' : 'Not elected (12 mo)'}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Gate 6 Live Boards:{' '}
                <span className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                  {report.inputs.checkLiveJobBoards ? 'Enabled' : 'Skipped'}
                </span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEditInputs}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111820] dark:text-[#E6EDF3] bg-[#FFFFFF] dark:bg-[#0D1117] border border-[#C6CED6] dark:border-[#303B4A] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Edit Inputs</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111820] dark:text-[#E6EDF3] bg-[#FFFFFF] dark:bg-[#0D1117] border border-[#C6CED6] dark:border-[#303B4A] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111820] dark:text-[#E6EDF3] bg-[#FFFFFF] dark:bg-[#0D1117] border border-[#C6CED6] dark:border-[#303B4A] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================
          SECTION 1: EXECUTIVE SUMMARY (4 bolded-label lines)
         =================================================================== */}
      <section aria-labelledby="exec-summary-heading" className="space-y-3">
        <h2
          id="exec-summary-heading"
          className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]"
        >
          1. Executive Summary
        </h2>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm divide-y divide-[#DDE2E7] dark:divide-[#26303D]">
          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">
              What this is
            </div>
            <div className="md:col-span-10 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
              A deterministic, six-gate employer shortlist filtered from public FY2022–FY2025 H-1B
              approval records, historical sponsored titles, BLS/O*NET occupational data, and your
              explicit F-1 OPT work-authorization calendar.
            </div>
          </div>

          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">
              Why read it
            </div>
            <div className="md:col-span-10 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
              To focus engineering applications on employers with verifiable historical H-1B
              sponsorship in your target technical domain before your{' '}
              <span className="font-mono text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                {report.timeline.usableWindowCount}
              </span>{' '}
              remaining March registration window
              {report.timeline.usableWindowCount === 1 ? '' : 's'} close
              {report.timeline.usableWindowCount === 1 ? 's' : ''}.
            </div>
          </div>

          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">
              What it found
            </div>
            <div className="md:col-span-10 text-[#111820] dark:text-[#E6EDF3] leading-relaxed">
              <span className="font-mono font-semibold tabular-nums">
                {report.shortlist.length} of {universeSize}
              </span>{' '}
              employers passed Gates 2 and 3 for{' '}
              <span className="font-mono text-[13px]">
                [{report.inputs.nicheKeywords.join(', ')}]
              </span>
              . DOL/ETA FY2025 LCA cross-reference matched{' '}
              <span className="font-mono font-semibold tabular-nums">
                {report.lcaStats.matchedCount}/{report.lcaStats.totalShortlisted} (
                {report.lcaStats.matchRatePct}%)
              </span>{' '}
              shortlisted employers (annotation only).{' '}
              {report.inputs.checkLiveJobBoards ? (
                <>
                  Gate 6 inspected {report.shortlist.length} ATS boards and found{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {worksiteCounts.all}
                  </span>{' '}
                  matching open postings (
                  <span className="font-mono text-[#146C43] dark:text-[#4ADE80] font-medium tabular-nums">
                    {worksiteCounts.confirmed_us} Confirmed US
                  </span>
                  ,{' '}
                  <span className="font-mono text-[#9A5B13] dark:text-[#FBBF24] tabular-nums">
                    {worksiteCounts.ambiguous} Ambiguous
                  </span>
                  ,{' '}
                  <span className="font-mono text-[#B42318] dark:text-[#F87171] tabular-nums">
                    {worksiteCounts.non_us} Non-US
                  </span>
                  ,{' '}
                  <span className="font-mono text-[#52606D] dark:text-[#94A3B8] tabular-nums">
                    {worksiteCounts.unknown} Unknown
                  </span>
                  ).
                </>
              ) : (
                <>Gate 6 live job-board polling was skipped by user preference.</>
              )}
            </div>
          </div>

          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">
              What this is not
            </div>
            <div className="md:col-span-10 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
              Not a company ranking, not a guarantee that any listed employer will sponsor your
              specific role this cycle, not a lottery-selection probability model, and not legal
              immigration advice.
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          SECTION 2: STUDENT TIMELINE & SOC PAIR (Compact Stat Strip + 2 SOC Cards)
         =================================================================== */}
      <section aria-labelledby="timeline-soc-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="timeline-soc-heading"
            className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]"
          >
            2. Student Timeline (Gate 5) &amp; Matched O*NET SOC Pair (Gate 4)
          </h2>
          <span className="font-mono text-xs text-[#64707D] dark:text-[#788696]">
            Evaluated once per run
          </span>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm">
          {/* Top Compact Stat Strip — Timeline Risk & Registration Windows */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#DDE2E7] dark:divide-[#26303D]">
            {/* Risk Tier Cell */}
            <div className="lg:col-span-3 p-4 sm:p-5 space-y-2">
              <div className="text-xs text-[#64707D] dark:text-[#788696]">
                Timeline-risk tier (Gate 5)
              </div>
              <div className="flex items-center gap-2.5">
                <RiskTierStamp
                  tier={report.timeline.riskTier}
                  label={report.timeline.riskTierLabel}
                />
              </div>
              <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                {report.timeline.riskExplanation}
              </p>
            </div>

            {/* Usable Registration Windows Cell */}
            <div className="lg:col-span-5 p-4 sm:p-5 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[#64707D] dark:text-[#788696]">
                  Usable H-1B registration windows
                </span>
                <span className="font-mono text-sm font-semibold text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                  {report.timeline.usableWindowCount} usable
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {report.timeline.windows.map((win) => (
                  <div
                    key={win.fiscalYear}
                    className={`px-2.5 py-2 border rounded-sm text-xs ${
                      win.status === 'usable'
                        ? 'bg-[#146C43]/[0.05] dark:bg-[#4ADE80]/[0.06] border-[#146C43]/30 dark:border-[#4ADE80]/30'
                        : 'bg-[#F8F9FA] dark:bg-[#0D1117] border-[#DDE2E7] dark:border-[#26303D] opacity-70'
                    }`}
                  >
                    <div className="font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                      {win.fiscalYear}
                    </div>
                    <div className="text-[11px] text-[#4A5563] dark:text-[#9AA7B5]">
                      {win.registrationMonth}
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-[10px] ${
                        win.status === 'usable'
                          ? 'text-[#146C43] dark:text-[#4ADE80]'
                          : 'text-[#64707D] dark:text-[#788696]'
                      }`}
                    >
                      {win.status === 'usable'
                        ? 'Usable'
                        : win.status === 'past'
                        ? 'Closed'
                        : 'Post-expiry'}
                    </div>
                  </div>
                ))}
              </div>

              {report.timeline.windows.some((w) => w.capGapNote) && (
                <p className="text-[11px] text-[#9A5B13] dark:text-[#FBBF24] leading-snug">
                  Cap-Gap note:{' '}
                  {report.timeline.windows.find((w) => w.capGapNote)?.capGapNote}
                </p>
              )}
            </div>

            {/* Exact Date Ledger Cell */}
            <div className="lg:col-span-4 p-4 sm:p-5">
              <div className="text-xs text-[#64707D] dark:text-[#788696] mb-2">
                Authorization calendar
              </div>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">Program end</dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {report.timeline.programEndDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">OPT start</dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {report.timeline.optStartDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">Initial 12-mo OPT end</dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {report.timeline.initialOptEndDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 pt-1 border-t border-[#DDE2E7] dark:border-[#26303D]">
                  <dt className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
                    Authorized end ({report.timeline.stemOptElected ? 'STEM' : 'OPT'})
                  </dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {report.timeline.authorizedEndDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">
                    Remaining from as-of ({report.timeline.effectiveAsOfDate})
                  </dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {report.timeline.remainingMonthsFromAsOf} mo
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Bottom Pair: Two O*NET SOC Mini-Cards */}
          <div className="border-t border-[#DDE2E7] dark:border-[#26303D] grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#DDE2E7] dark:divide-[#26303D]">
            {report.socPair.map((soc, idx) => (
              <div key={soc.socCode} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-sm font-semibold text-[#1B4D89] dark:text-[#5B9BF0] tabular-nums">
                      {soc.socCode}
                    </span>
                    <h3 className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
                      {soc.title}
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696]">
                    {idx === 0 ? 'Primary SOC' : 'Adjacent Pivot SOC'}
                  </span>
                </div>

                {/* Wage percentiles row */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3] bg-[#F8F9FA] dark:bg-[#0D1117] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm px-3 py-1.5">
                  <span>
                    <span className="text-[#64707D] dark:text-[#788696]">BLS Median:</span>{' '}
                    {formatUsd(soc.blsMedianWageUsd)}
                  </span>
                  <span aria-hidden="true" className="text-[#C6CED6] dark:text-[#303B4A]">
                    /
                  </span>
                  <span>
                    <span className="text-[#64707D] dark:text-[#788696]">P75:</span>{' '}
                    {formatUsd(soc.blsP75WageUsd)}
                  </span>
                  <span aria-hidden="true" className="text-[#C6CED6] dark:text-[#303B4A]">
                    /
                  </span>
                  <span>
                    <span className="text-[#64707D] dark:text-[#788696]">P90:</span>{' '}
                    {formatUsd(soc.blsP90WageUsd)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[#64707D] dark:text-[#788696]">
                  <span>{soc.onetJobZone}</span>
                  <span aria-hidden="true">·</span>
                  <span>{soc.analyticalDemandScore}</span>
                </div>

                <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                  {soc.cognitivePivotNote}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================
          SECTION 3: TABLE 1 — VERIFIED SPONSORSHIP SHORTLIST
         =================================================================== */}
      <section aria-labelledby="table-1-heading" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
          <div>
            <h2
              id="table-1-heading"
              className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]"
            >
              3. Table 1 — Verified Sponsorship Shortlist
            </h2>
            <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
              Employers passing Gate 2 (&gt;0 H-1B approvals) and Gate 3 (historical title match).
              Default ordering is strictly alphabetical—this shortlist is never a ranking. Click
              any row to expand full evidence records.
            </p>
          </div>
          <span className="font-mono text-xs text-[#64707D] dark:text-[#788696] tabular-nums whitespace-nowrap">
            Showing {filteredShortlist.length} of {report.shortlist.length} shortlisted
          </span>
        </div>

        {/* Filter & Sort Toolbar */}
        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Search box */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#64707D] dark:text-[#788696] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter employer or title..."
                aria-label="Filter shortlisted employers or titles"
                className="w-full h-8 pl-8 pr-3 text-xs bg-[#F8F9FA] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] placeholder:text-[#64707D] dark:placeholder:text-[#788696] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none"
              />
            </div>

            {/* Segmented filter buttons */}
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#F1F3F5] dark:bg-[#0D1117] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm">
              <button
                type="button"
                onClick={() => setShortlistFilter('all')}
                className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shortlistFilter === 'all'
                    ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                }`}
              >
                All ({report.shortlist.length})
              </button>
              {report.inputs.checkLiveJobBoards && (
                <button
                  type="button"
                  onClick={() => setShortlistFilter('confirmed_us')}
                  className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    shortlistFilter === 'confirmed_us'
                      ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                      : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                  }`}
                >
                  Confirmed US Live ({employersWithConfirmedUs})
                </button>
              )}
              <button
                type="button"
                onClick={() => setShortlistFilter('lca_matched')}
                className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shortlistFilter === 'lca_matched'
                    ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                }`}
              >
                LCA Matched ({report.lcaStats.matchedCount})
              </button>
              <button
                type="button"
                onClick={() => setShortlistFilter('lca_unmatched')}
                className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shortlistFilter === 'lca_unmatched'
                    ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                }`}
              >
                LCA Unmatched ({report.lcaStats.unmatchedCount})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor="shortlist-sort"
              className="text-xs text-[#64707D] dark:text-[#788696] whitespace-nowrap"
            >
              Order:
            </label>
            <select
              id="shortlist-sort"
              value={shortlistSort}
              onChange={(e) => setShortlistSort(e.target.value as ShortlistSort)}
              className="h-8 px-2.5 text-xs bg-[#F8F9FA] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none cursor-pointer"
            >
              <option value="alpha">Alphabetical (Default — unranked)</option>
              <option value="approvals_desc">H-1B Approvals (FY22–25, high to low)</option>
              <option value="lca_desc">DOL/ETA FY2025 LCAs (high to low)</option>
              {report.inputs.checkLiveJobBoards && (
                <option value="us_postings_desc">Confirmed-US Live Postings</option>
              )}
            </select>
          </div>
        </div>

        {/* Table 1 Data Grid */}
        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
          {filteredShortlist.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#111820] dark:text-[#E6EDF3]">
                No shortlisted employers match your current filter criteria.
              </p>
              <p className="text-xs text-[#64707D] dark:text-[#788696]">
                {report.shortlist.length === 0
                  ? 'Zero employers matched your Gate 1 keywords in the sample fixture. Edit inputs to broaden keywords.'
                  : 'Reset the search or filter controls above to inspect all shortlisted employers.'}
              </p>
              {report.shortlist.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setShortlistFilter('all');
                  }}
                  className="mt-2 px-3 py-1.5 text-xs font-medium text-[#1B4D89] dark:text-[#5B9BF0] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] cursor-pointer"
                >
                  Reset Table Filters
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[940px]">
              <thead>
                <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                  <th className="py-2.5 pl-4 pr-2 w-8" aria-label="Expand details" />
                  <th className="py-2.5 px-3 w-[210px]">Employer</th>
                  <th className="py-2.5 px-3 text-right w-[135px] whitespace-nowrap">
                    H-1B Approvals
                  </th>
                  <th className="py-2.5 px-3">Matched Sponsored Titles (Gate 3)</th>
                  <th className="py-2.5 px-3 w-[200px]">DOL/ETA LCA FY2025</th>
                  <th className="py-2.5 pl-3 pr-4 w-[195px]">Live Board (Gate 6)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-[13px]">
                {filteredShortlist.map((item) => {
                  const isExpanded = !!expandedIds[item.employer.id];
                  const yr = item.employer.approvalsByYear;
                  return (
                    <Fragment key={item.employer.id}>
                      <tr
                        onClick={() => toggleRowExpanded(item.employer.id)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded
                            ? 'bg-[#F1F3F5]/60 dark:bg-[#1A222C]/60'
                            : 'hover:bg-[#F8F9FA] dark:hover:bg-[#1A222C]/40'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2 align-top text-[#64707D] dark:text-[#788696]">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`Toggle evidence details for ${item.employer.name}`}
                            className="mt-0.5 p-0.5 hover:text-[#111820] dark:hover:text-[#E6EDF3] cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleRowExpanded(item.employer.id);
                            }}
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>

                        {/* Employer Name & Domain */}
                        <td className="py-3 px-3 align-top">
                          <div className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
                            {item.employer.name}
                          </div>
                          <div className="text-xs text-[#64707D] dark:text-[#788696] leading-snug mt-0.5">
                            {item.employer.domain}
                          </div>
                          <div className="text-[11px] font-mono text-[#64707D] dark:text-[#788696] mt-0.5">
                            {item.employer.hqLocation}
                          </div>
                        </td>

                        {/* Historical H-1B Approvals */}
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums">
                          <div className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
                            {item.employer.totalApprovals.toLocaleString('en-US')}
                          </div>
                          <div className="text-[11px] text-[#64707D] dark:text-[#788696] mt-0.5">
                            {yr.fy2022}/{yr.fy2023}/{yr.fy2024}/{yr.fy2025}
                          </div>
                          <div className="text-[11px] text-[#64707D] dark:text-[#788696]">
                            FY22–25
                          </div>
                        </td>

                        {/* Matched Sponsored Titles */}
                        <td className="py-3 px-3 align-top space-y-1">
                          {item.matchedTitles.slice(0, 2).map((mt) => (
                            <div
                              key={mt.title}
                              className="text-xs text-[#111820] dark:text-[#E6EDF3] leading-snug flex items-baseline justify-between gap-2"
                            >
                              <span>{mt.title}</span>
                              <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] tabular-nums shrink-0">
                                {mt.approvals} · {mt.socCode}
                              </span>
                            </div>
                          ))}
                          {item.matchedTitles.length > 2 && (
                            <div className="text-[11px] font-mono text-[#1B4D89] dark:text-[#5B9BF0]">
                              +{item.matchedTitles.length - 2} additional matched title
                              {item.matchedTitles.length - 2 === 1 ? '' : 's'}
                            </div>
                          )}
                          <div className="text-[11px] font-mono text-[#64707D] dark:text-[#788696] pt-0.5">
                            Hits: {item.matchedKeywordSet.join(' · ')}
                          </div>
                        </td>

                        {/* DOL/ETA LCA FY2025 Annotation */}
                        <td className="py-3 px-3 align-top">
                          {item.employer.lcaFy2025.matched ? (
                            <div className="space-y-0.5">
                              <div className="font-mono text-xs font-medium text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                                {item.employer.lcaFy2025.certifiedCount} certified LCAs
                              </div>
                              <div className="font-mono text-xs text-[#4A5563] dark:text-[#9AA7B5] tabular-nums">
                                Median {formatUsd(item.employer.lcaFy2025.medianWageUsd!)}
                              </div>
                              <div className="text-[11px] font-mono text-[#64707D] dark:text-[#788696]">
                                {item.employer.lcaFy2025.primaryStates?.join(', ')}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <div className="font-mono text-xs text-[#9A5B13] dark:text-[#FBBF24]">
                                Unmatched in LCA index
                              </div>
                              <div className="text-[11px] text-[#64707D] dark:text-[#788696] leading-snug">
                                Annotation only · not excluded
                              </div>
                            </div>
                          )}
                        </td>

                        {/* Gate 6 Live ATS Worksite Summary */}
                        <td className="py-3 pl-3 pr-4 align-top">
                          {!report.inputs.checkLiveJobBoards ? (
                            <div className="text-xs font-mono text-[#64707D] dark:text-[#788696]">
                              Not checked
                              <div className="text-[11px] font-sans">Gate 6 disabled</div>
                            </div>
                          ) : item.worksiteSummary.total === 0 ? (
                            <div className="text-xs font-mono text-[#64707D] dark:text-[#788696]">
                              0 matching roles
                              <div className="text-[11px]">{item.employer.ats}</div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <div className="text-xs font-mono text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                                {item.employer.ats} · {item.worksiteSummary.total} open
                              </div>
                              <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums">
                                {item.worksiteSummary.confirmed_us > 0 && (
                                  <span className="text-[#146C43] dark:text-[#4ADE80] font-medium">
                                    {item.worksiteSummary.confirmed_us} Confirmed US
                                  </span>
                                )}
                                {item.worksiteSummary.ambiguous > 0 && (
                                  <span className="text-[#9A5B13] dark:text-[#FBBF24]">
                                    {item.worksiteSummary.ambiguous} Ambiguous
                                  </span>
                                )}
                                {item.worksiteSummary.non_us > 0 && (
                                  <span className="text-[#B42318] dark:text-[#F87171]">
                                    {item.worksiteSummary.non_us} Non-US
                                  </span>
                                )}
                                {item.worksiteSummary.unknown > 0 && (
                                  <span className="text-[#52606D] dark:text-[#94A3B8]">
                                    {item.worksiteSummary.unknown} Unknown
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>

                      {/* Expanded Evidence Record Drawer */}
                      {isExpanded && (
                        <tr className="bg-[#F8F9FA] dark:bg-[#0D1117]">
                          <td colSpan={6} className="p-0">
                            <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#DDE2E7] dark:divide-[#26303D] border-t border-[#DDE2E7] dark:border-[#26303D]">
                              {/* Column 1: Historical H-1B Sponsorship Evidence */}
                              <div className="p-4 sm:p-5 space-y-2.5">
                                <div className="text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
                                  Gates 2 &amp; 3 — Historical Sponsorship Evidence
                                </div>
                                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[#4A5563] dark:text-[#9AA7B5]">
                                  <span>FY22: {yr.fy2022}</span>
                                  <span>FY23: {yr.fy2023}</span>
                                  <span>FY24: {yr.fy2024}</span>
                                  <span>FY25: {yr.fy2025}</span>
                                  <span>Denial: {item.employer.denialRatePct.toFixed(1)}%</span>
                                </div>
                                <ul className="space-y-1.5 pt-1 text-xs">
                                  {item.matchedTitles.map((mt) => (
                                    <li
                                      key={mt.title}
                                      className="flex items-start justify-between gap-2 text-[#111820] dark:text-[#E6EDF3]"
                                    >
                                      <span>
                                        {mt.title}{' '}
                                        <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696]">
                                          [{mt.matchedKeywords.join(', ')}]
                                        </span>
                                      </span>
                                      <span className="font-mono text-[11px] tabular-nums text-[#4A5563] dark:text-[#9AA7B5] shrink-0">
                                        {mt.approvals} ({mt.socCode})
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              {/* Column 2: DOL/ETA LCA FY2025 Cross-Reference */}
                              <div className="p-4 sm:p-5 space-y-2.5">
                                <div className="text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
                                  DOL/ETA LCA FY2025 Cross-Reference (Annotation)
                                </div>
                                {item.employer.lcaFy2025.matched ? (
                                  <dl className="space-y-1.5 text-xs">
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-[#64707D] dark:text-[#788696]">
                                        Filing entity
                                      </dt>
                                      <dd className="font-mono text-right text-[#111820] dark:text-[#E6EDF3]">
                                        {item.employer.lcaFy2025.legalEntityName}
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-[#64707D] dark:text-[#788696]">
                                        FY2025 certified LCAs
                                      </dt>
                                      <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                                        {item.employer.lcaFy2025.certifiedCount}
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-[#64707D] dark:text-[#788696]">
                                        Median wage offered
                                      </dt>
                                      <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                                        {formatUsd(item.employer.lcaFy2025.medianWageUsd!)}
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-[#64707D] dark:text-[#788696]">
                                        Wage levels
                                      </dt>
                                      <dd className="font-mono text-right text-[#4A5563] dark:text-[#9AA7B5]">
                                        {item.employer.lcaFy2025.wageLevelDistribution}
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <dt className="text-[#64707D] dark:text-[#788696]">
                                        Primary worksite states
                                      </dt>
                                      <dd className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                                        {item.employer.lcaFy2025.primaryStates?.join(', ')}
                                      </dd>
                                    </div>
                                  </dl>
                                ) : (
                                  <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                                    <span className="font-mono text-[#9A5B13] dark:text-[#FBBF24] block mb-1">
                                      No automatic FY2025 LCA entity match
                                    </span>
                                    {item.employer.lcaFy2025.unmatchedReason}
                                  </p>
                                )}
                              </div>

                              {/* Column 3: Gate 6 Live ATS Postings */}
                              <div className="p-4 sm:p-5 space-y-2.5">
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
                                    Gate 6 — Live ATS Board ({item.employer.ats})
                                  </span>
                                  <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696]">
                                    slug: {item.employer.boardSlug}
                                  </span>
                                </div>

                                {!report.inputs.checkLiveJobBoards ? (
                                  <p className="text-xs text-[#64707D] dark:text-[#788696] leading-relaxed">
                                    Live job board inspection was disabled for this run. Enable Gate
                                    6 below to inspect open roles and US-worksite classifications.
                                  </p>
                                ) : item.livePostings.length === 0 ? (
                                  <p className="text-xs text-[#64707D] dark:text-[#788696] leading-relaxed">
                                    No open postings on {item.employer.ats} matched your Gate 1
                                    keywords in the current sample snapshot.
                                  </p>
                                ) : (
                                  <ul className="space-y-2 text-xs">
                                    {item.livePostings.map((posting) => (
                                      <li
                                        key={posting.id}
                                        className="border border-[#DDE2E7] dark:border-[#26303D] bg-[#FFFFFF] dark:bg-[#131920] rounded-sm p-2.5 space-y-1"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <span className="font-medium text-[#111820] dark:text-[#E6EDF3]">
                                            {posting.title}
                                          </span>
                                          <WorksiteStamp
                                            classification={posting.worksiteClassification}
                                          />
                                        </div>
                                        <div className="font-mono text-[11px] text-[#4A5563] dark:text-[#9AA7B5]">
                                          Location: &ldquo;{posting.rawLocation}&rdquo;
                                        </div>
                                        <div className="text-[11px] text-[#64707D] dark:text-[#788696]">
                                          {posting.classificationRule}
                                        </div>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Always-Visible DOL/ETA LCA FY2025 Match-Rate Limitations Disclosure */}
        <div className="bg-[#F1F3F5]/75 dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm px-5 py-3.5 text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <p className="max-w-4xl">
            <strong className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
              DOL/ETA LCA FY2025 cross-reference disclosure (annotation only, never a filter):
            </strong>{' '}
            Matched{' '}
            <span className="font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] tabular-nums">
              {report.lcaStats.matchedCount} of {report.lcaStats.totalShortlisted} shortlisted
              employers ({report.lcaStats.matchRatePct}%)
            </span>
            . Unmatched employers ({report.lcaStats.unmatchedCount}) remain in Table 1—legal-entity
            DBA changes, international parent structures, and FEIN consolidation regularly prevent
            100% automated LCA joins and do not negate Gate 2 USCIS approval evidence.
          </p>
          <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] whitespace-nowrap shrink-0 tabular-nums">
            LCA Match Rate: {report.lcaStats.matchRatePct}%
          </span>
        </div>
      </section>

      {/* ===================================================================
          SECTION 4: TABLE 2 — GATE 6 LIVE POSTINGS & US-WORKSITE CLASSIFICATION
         =================================================================== */}
      <section aria-labelledby="table-2-heading" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
          <div>
            <h2
              id="table-2-heading"
              className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]"
            >
              4. Table 2 — Gate 6 Live Postings &amp; US-Worksite Classification
            </h2>
            <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
              Open ATS postings matching your keywords across shortlisted employers, classified
              deterministically from each posting’s verbatim location string.
            </p>
          </div>
          {report.inputs.checkLiveJobBoards && (
            <span className="font-mono text-xs text-[#64707D] dark:text-[#788696] tabular-nums">
              {filteredLivePostings.length} of {worksiteCounts.all} postings shown
            </span>
          )}
        </div>

        {!report.inputs.checkLiveJobBoards ? (
          <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  Gate 6 live job-board check was skipped for this run
                </span>
                <GateStatusStamp status="skipped" />
              </div>
              <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                Gate 6 is opt-in because it performs real network requests to each company's own
                job board. You can execute Gate 6 now — it will query the real, live Greenhouse,
                Lever, or Ashby board for each of the {report.shortlist.length} shortlisted
                employers, directly from your browser.
              </p>
            </div>
            <button
              type="button"
              onClick={onRunGate6Now}
              disabled={isRunningGate6}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B4D89] hover:bg-[#153E6F] dark:bg-[#2563B0] dark:hover:bg-[#2E74CC] disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRunningGate6 ? 'animate-spin' : ''}`} />
              <span>
                {isRunningGate6 ? 'Checking ATS boards...' : 'Run Gate 6 Live Check Now'}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Segmented Worksite Classification Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${worksiteCounts.all})` },
                  { id: 'confirmed_us', label: `Confirmed US (${worksiteCounts.confirmed_us})` },
                  { id: 'ambiguous', label: `Ambiguous (${worksiteCounts.ambiguous})` },
                  { id: 'non_us', label: `Non-US (${worksiteCounts.non_us})` },
                  { id: 'unknown', label: `Unknown (${worksiteCounts.unknown})` },
                ] as Array<{ id: WorksiteFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorksiteFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-mono border rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    worksiteFilter === tab.id
                      ? 'bg-[#1B4D89] text-white border-[#1B4D89] dark:bg-[#2563B0] dark:border-[#2563B0]'
                      : 'bg-[#FFFFFF] dark:bg-[#131920] text-[#4A5563] dark:text-[#9AA7B5] border-[#DDE2E7] dark:border-[#26303D] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
              {filteredLivePostings.length === 0 ? (
                <div className="px-6 py-8 text-center text-xs text-[#64707D] dark:text-[#788696]">
                  No live postings found under the selected worksite classification.
                </div>
              ) : (
                <table className="w-full text-left border-collapse min-w-[900px]">
                  <thead>
                    <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                      <th className="py-2.5 px-4 w-40">Employer</th>
                      <th className="py-2.5 px-3">Open Posting &amp; Matched Keywords</th>
                      <th className="py-2.5 px-3 w-28 whitespace-nowrap">ATS Feed</th>
                      <th className="py-2.5 px-3 w-52">Verbatim Location</th>
                      <th className="py-2.5 px-3 w-32 whitespace-nowrap">Classification</th>
                      <th className="py-2.5 px-4 w-64">Deterministic Rule</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
                    {filteredLivePostings.map((posting) => (
                      <tr
                        key={posting.id}
                        className="hover:bg-[#F8F9FA] dark:hover:bg-[#1A222C]/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-[#111820] dark:text-[#E6EDF3] align-top">
                          {posting.companyName}
                          <div className="font-mono text-[11px] font-normal text-[#64707D] dark:text-[#788696] mt-0.5 tabular-nums">
                            {posting.postedDate}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="font-medium text-[#111820] dark:text-[#E6EDF3]">
                            {posting.title}
                          </div>
                          <div className="text-[11px] text-[#64707D] dark:text-[#788696] mt-0.5">
                            {posting.department} ·{' '}
                            <span className="font-mono">
                              {posting.matchedKeywords.join(', ')}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[#4A5563] dark:text-[#9AA7B5] align-top whitespace-nowrap">
                          {posting.ats}
                        </td>
                        <td className="py-3 px-3 font-mono text-[#111820] dark:text-[#E6EDF3] align-top">
                          &ldquo;{posting.rawLocation}&rdquo;
                        </td>
                        <td className="py-3 px-3 align-top">
                          <WorksiteStamp classification={posting.worksiteClassification} />
                        </td>
                        <td className="py-3 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug align-top">
                          {posting.classificationRule}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ===================================================================
          SECTION 5: GATE AUDIT & EXCLUSIONS LEDGER
         =================================================================== */}
      <section aria-labelledby="audit-ledger-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="audit-ledger-heading"
            className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]"
          >
            5. Deterministic Gate Audit &amp; Exclusions Log
          </h2>
          <button
            type="button"
            onClick={() => setShowExclusions((prev) => !prev)}
            className="text-xs font-medium text-[#1B4D89] dark:text-[#5B9BF0] hover:underline underline-offset-4 cursor-pointer"
          >
            {showExclusions
              ? `Hide excluded employers (${report.excludedEmployers.length})`
              : `Inspect excluded employers (${report.excludedEmployers.length})`}
          </button>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                <th className="py-2.5 px-4 w-24">Gate</th>
                <th className="py-2.5 px-3 w-52">Stage</th>
                <th className="py-2.5 px-3 w-32">Status</th>
                <th className="py-2.5 px-3 text-right w-24">In / Out</th>
                <th className="py-2.5 px-4">Deterministic Execution Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
              {report.gateAudit.map((step) => (
                <tr key={step.gateNumber}>
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">
                    Gate {step.gateNumber}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">
                    {step.name}
                  </td>
                  <td className="py-2.5 px-3">
                    <GateStatusStamp status={step.status} />
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4A5563] dark:text-[#9AA7B5] whitespace-nowrap">
                    {step.inputCount} → {step.outputCount}
                  </td>
                  <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug">
                    {step.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showExclusions && (
          <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
            <div className="px-4 py-2.5 bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 border-b border-[#DDE2E7] dark:border-[#26303D] text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
              Excluded Employers ({report.excludedEmployers.length}) — Auditable Drop Reasons
            </div>
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] text-xs font-semibold text-[#64707D] dark:text-[#788696]">
                  <th className="py-2 px-4 w-48">Employer</th>
                  <th className="py-2 px-3 w-28">Dropped At</th>
                  <th className="py-2 px-3 text-right w-32">H-1B Approvals</th>
                  <th className="py-2 px-4">Deterministic Exclusion Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
                {report.excludedEmployers.map((ex) => (
                  <tr key={ex.employerId}>
                    <td className="py-2.5 px-4 font-medium text-[#111820] dark:text-[#E6EDF3]">
                      {ex.employerName}
                      <div className="text-[11px] font-normal text-[#64707D] dark:text-[#788696]">
                        {ex.domain}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#B42318] dark:text-[#F87171] whitespace-nowrap">
                      Gate {ex.excludedAtGate}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4A5563] dark:text-[#9AA7B5]">
                      {ex.totalApprovals}
                    </td>
                    <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5]">
                      {ex.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ===================================================================
          SECTION 6: WHAT THIS REPORT DOES NOT ESTABLISH
         =================================================================== */}
      <section aria-labelledby="does-not-establish-heading" className="space-y-3">
        <h2
          id="does-not-establish-heading"
          className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]"
        >
          6. What This Report Does Not Establish
        </h2>

        <div className="bg-[#9A5B13]/[0.06] dark:bg-[#FBBF24]/[0.06] border border-[#9A5B13]/30 dark:border-[#FBBF24]/30 border-l-4 border-l-[#9A5B13] dark:border-l-[#FBBF24] rounded-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-[#9A5B13] dark:text-[#FBBF24]">
              Scope boundaries — read before acting on Table 1 or Table 2
            </p>
            <span className="font-mono text-xs text-[#9A5B13]/90 dark:text-[#FBBF24]/90">
              Non-claims &amp; evidence limits
            </span>
          </div>

          <ul className="list-disc pl-5 space-y-2.5 text-sm text-[#111820] dark:text-[#E6EDF3] leading-relaxed marker:text-[#9A5B13] dark:marker:text-[#FBBF24]">
            <li>
              <strong className="font-semibold">
                What a posting&apos;s raw location string actually means for US eligibility:
              </strong>{' '}
              reading and classifying a job board&apos;s published location text is not the same as
              resolving every ambiguity—strings like &ldquo;Remote — Americas&rdquo; or
              &ldquo;Distributed&rdquo; may still exclude F-1/OPT work authorization in the US, and
              even a US city label does not verify that a specific requisition is open to visa
              sponsorship.
            </li>
            <li>
              <strong className="font-semibold">
                Which SOC code a specific, unmatched employer will actually file under:
              </strong>{' '}
              Gate 4 reports a run-level O*NET SOC pair derived from your keywords, not a binding
              prediction of how any individual employer—especially one unmatched in the DOL/ETA
              FY2025 LCA index—will classify a job offer on Form ETA-9035.
            </li>
            <li>
              <strong className="font-semibold">
                Whether a company with sponsorship history will sponsor this specific candidate,
                this cycle:
              </strong>{' '}
              past H-1B approvals prove historical precedent, not current-year budget, team-level
              headcount rules, or willingness to sponsor an entry-level or OPT candidate right now.
            </li>
            <li>
              <strong className="font-semibold">
                Company-specific urgency from the timeline-risk tier:
              </strong>{' '}
              the Gate 5 timeline-risk tier is computed entirely from your own OPT/STEM-OPT dates,
              is identical for every company in this report, and says nothing about which employer
              is faster to file or more time-sensitive to apply to.
            </li>
            <li>
              <strong className="font-semibold">
                H-1B lottery odds, cap-exempt eligibility, or an employer&apos;s internal
                sponsorship policy:
              </strong>{' '}
              this report does not estimate USCIS electronic registration selection probabilities,
              does not determine cap-exempt status, and cannot see internal HR policies such as
              tenure waiting periods before H-1B registration or Day-1 green card sponsorship.
            </li>
            <li>
              <strong className="font-semibold">
                Whether a live posting matches the role described in historical sponsored-title
                data:
              </strong>{' '}
              a current ATS requisition matching your keywords may sit on a different team, level,
              or engineering track than the historically sponsored titles recorded in Gate 3.
            </li>
          </ul>
        </div>
      </section>

      {/* ===================================================================
          CLOSING CALLOUT: NEXT HUMAN DECISION
         =================================================================== */}
      <section aria-labelledby="next-decision-heading" className="space-y-3">
        <h2
          id="next-decision-heading"
          className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]"
        >
          Next Human Decision
        </h2>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-5 sm:p-6 space-y-2">
          <p className="text-sm text-[#111820] dark:text-[#E6EDF3] leading-relaxed max-w-[78ch]">
            Decide which rows in Table 1 genuinely fit your target engineering domain and are worth
            a direct liveness check on the company&apos;s career page before investing application
            time—especially for employers with ambiguous worksite strings or unmatched FY2025 LCA
            annotations. Once you narrow to a working application list, confirm current-cycle H-1B
            registration timing and US-worksite eligibility directly with each recruiter or hiring
            manager, and verify your OPT or STEM-OPT filing deadlines with your university DSO.
          </p>
        </div>
      </section>
    </div>
  );
}
