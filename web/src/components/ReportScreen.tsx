import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { buildShortlistCsv, RISK_TIER_LABEL } from '../engine/triageEngine';
import type {
  LivenessResult,
  Table1Row,
  TriageReport,
  WorksiteClassification,
} from '../types/triage';
import { GateStatusStamp, RiskTierStamp, WorksiteStamp } from './StatusStamp';

interface ReportScreenProps {
  report: TriageReport | null;
  liveness: LivenessResult[] | null;
  gate6Error: string | null;
  onEditInputs: () => void;
  onRunGate6Now: () => void;
  isRunningGate6: boolean;
}

type ShortlistFilter = 'all' | 'confirmed_us' | 'lca_matched' | 'lca_unmatched';
type ShortlistSort = 'alpha' | 'approvals_desc' | 'lca_desc' | 'us_postings_desc';
type WorksiteFilter = 'all' | WorksiteClassification;

interface FlatPosting {
  companyName: string;
  atsPlatform: string;
  title: string;
  location: string;
  classification: WorksiteClassification;
  sourceUrl: string;
  department: string;
  datePosted: string;
  matchedKeywords: string[];
}

function formatUsdFromString(raw: string | null | undefined): string {
  const n = Number(raw);
  if (!raw || Number.isNaN(n)) return '—';
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function formatPercentFromString(raw: string | null | undefined): string {
  const n = Number(raw);
  if (!raw || Number.isNaN(n)) return '—';
  return `${n.toFixed(1)}%`;
}

function splitMatchedTitles(raw: string): string[] {
  return raw
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean);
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

const GATE_LABELS: Record<string, { number: number; name: string }> = {
  'timeline-input': { number: 1, name: 'Timeline-input gate' },
  'sponsorship-evidence': { number: 2, name: 'Sponsorship-evidence gate' },
  'role-match': { number: 3, name: 'Role-match gate' },
  'soc-cognitive-pivot': { number: 4, name: 'SOC / cognitive-pivot gate' },
  'timeline-risk': { number: 5, name: 'Timeline-risk gate' },
};

const PAGE_SIZE = 25;

function PaginationBar({
  page,
  pageCount,
  onPageChange,
}: {
  page: number;
  pageCount: number;
  onPageChange: (next: number) => void;
}) {
  if (pageCount <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-[#DDE2E7] dark:border-[#26303D] text-xs">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        className="px-2.5 py-1 font-medium text-[#111820] dark:text-[#E6EDF3] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] cursor-pointer transition-colors"
      >
        ‹ Prev
      </button>
      <span className="font-mono text-[#4A5563] dark:text-[#9AA7B5] tabular-nums">
        Page {page} of {pageCount}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= pageCount}
        className="px-2.5 py-1 font-medium text-[#111820] dark:text-[#E6EDF3] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] cursor-pointer transition-colors"
      >
        Next ›
      </button>
    </div>
  );
}

export function ReportScreen({
  report,
  liveness,
  gate6Error,
  onEditInputs,
  onRunGate6Now,
  isRunningGate6,
}: ReportScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [shortlistFilter, setShortlistFilter] = useState<ShortlistFilter>('all');
  const [shortlistSort, setShortlistSort] = useState<ShortlistSort>('alpha');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [worksiteFilter, setWorksiteFilter] = useState<WorksiteFilter>('all');
  const [shortlistPage, setShortlistPage] = useState(1);
  const [livePostingsPage, setLivePostingsPage] = useState(1);

  useEffect(() => {
    setLivePostingsPage(1);
  }, [liveness]);

  const toggleRowExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const livenessByCompany = useMemo(
    () => new Map((liveness ?? []).map((r) => [r.company_name, r])),
    [liveness]
  );

  const flatPostings: FlatPosting[] = useMemo(() => {
    if (!liveness) return [];
    const out: FlatPosting[] = [];
    for (const result of liveness) {
      for (const m of result.niche_matches) {
        out.push({
          companyName: result.company_name,
          atsPlatform: result.ats_platform ?? 'unknown',
          title: m.title,
          location: m.location,
          classification: m.location_class,
          sourceUrl: m.source_url,
          department: m.department,
          datePosted: m.date_posted,
          matchedKeywords: report?.json.niche_keywords ?? [],
        });
      }
    }
    out.sort((a, b) => a.companyName.localeCompare(b.companyName) || a.title.localeCompare(b.title));
    return out;
  }, [liveness, report]);

  const worksiteCounts = useMemo(() => {
    const counts = { all: flatPostings.length, us: 0, ambiguous: 0, non_us: 0, unknown: 0 };
    for (const p of flatPostings) counts[p.classification] += 1;
    return counts;
  }, [flatPostings]);

  const filteredLivePostings = useMemo(() => {
    if (worksiteFilter === 'all') return flatPostings;
    return flatPostings.filter((p) => p.classification === worksiteFilter);
  }, [flatPostings, worksiteFilter]);

  const livePostingsPageCount = Math.max(1, Math.ceil(filteredLivePostings.length / PAGE_SIZE));
  const safeLivePostingsPage = Math.min(Math.max(1, livePostingsPage), livePostingsPageCount);
  const pagedLivePostings = useMemo(
    () => filteredLivePostings.slice((safeLivePostingsPage - 1) * PAGE_SIZE, safeLivePostingsPage * PAGE_SIZE),
    [filteredLivePostings, safeLivePostingsPage]
  );

  const table1 = report?.json.table1 ?? [];

  const filteredShortlist = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = table1.filter((row) => {
      const live = livenessByCompany.get(row.company_name);
      if (shortlistFilter === 'confirmed_us' && !(live && live.confirmed_us)) return false;
      if (shortlistFilter === 'lca_matched' && !row.dol_lca_fy2025) return false;
      if (shortlistFilter === 'lca_unmatched' && row.dol_lca_fy2025) return false;
      if (!q) return true;

      const inName = row.company_name.toLowerCase().includes(q);
      const inIndustry = row.industry.toLowerCase().includes(q);
      const inTitle = row.matched_title.toLowerCase().includes(q);
      return inName || inIndustry || inTitle;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (shortlistSort === 'approvals_desc') {
        return (
          (b.total_approvals ?? 0) - (a.total_approvals ?? 0) ||
          a.company_name.localeCompare(b.company_name)
        );
      }
      if (shortlistSort === 'lca_desc') {
        const aVal = a.dol_lca_fy2025?.certified_count ?? -1;
        const bVal = b.dol_lca_fy2025?.certified_count ?? -1;
        return bVal - aVal || a.company_name.localeCompare(b.company_name);
      }
      if (shortlistSort === 'us_postings_desc') {
        const aLive = livenessByCompany.get(a.company_name);
        const bLive = livenessByCompany.get(b.company_name);
        return (
          (bLive?.niche_match_count ?? 0) - (aLive?.niche_match_count ?? 0) ||
          a.company_name.localeCompare(b.company_name)
        );
      }
      return a.company_name.localeCompare(b.company_name);
    });

    return sorted;
  }, [table1, searchQuery, shortlistFilter, shortlistSort, livenessByCompany]);

  const shortlistPageCount = Math.max(1, Math.ceil(filteredShortlist.length / PAGE_SIZE));
  const safeShortlistPage = Math.min(Math.max(1, shortlistPage), shortlistPageCount);
  const pagedShortlist = useMemo(
    () => filteredShortlist.slice((safeShortlistPage - 1) * PAGE_SIZE, safeShortlistPage * PAGE_SIZE),
    [filteredShortlist, safeShortlistPage]
  );

  const handleExportCsv = () => {
    if (!report) return;
    const csv = buildShortlistCsv(table1, liveness);
    triggerFileDownload(`opt-sponsorship-triage-${report.json.run_id}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  const handleExportJson = () => {
    if (!report) return;
    triggerFileDownload(
      `opt-sponsorship-triage-${report.json.run_id}.json`,
      JSON.stringify(report.json, null, 2),
      'application/json'
    );
  };

  if (!report) {
    return (
      <div className="max-w-[720px] mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <h1 className="text-xl font-semibold text-[#111820] dark:text-[#E6EDF3]">
          No triage report yet
        </h1>
        <p className="text-sm text-[#4A5563] dark:text-[#9AA7B5]">
          Configure your OPT timeline and niche keywords on the input form, then submit to run the
          real six-gate pipeline against the live dataset.
        </p>
        <button
          type="button"
          onClick={onEditInputs}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#1B4D89] hover:bg-[#153E6F] dark:bg-[#2563B0] dark:hover:bg-[#2E74CC] rounded-sm transition-colors cursor-pointer"
        >
          Go to input form
        </button>
      </div>
    );
  }

  const { json, inputs } = report;
  const lcaRef = json.dol_lca_fy2025_cross_reference;
  const lcaChecked = typeof lcaRef === 'object' && lcaRef.checked;
  const lcaMatchedCount = typeof lcaRef === 'object' ? lcaRef.table1_matched_count : 0;
  const lcaMatchRatePct =
    typeof lcaRef === 'object' && lcaRef.table1_total > 0
      ? Number(((lcaRef.table1_matched_count / lcaRef.table1_total) * 100).toFixed(1))
      : 0;

  const gate2 = json.gates.find((g) => g.gate_name === 'sponsorship-evidence');
  const gate3 = json.gates.find((g) => g.gate_name === 'role-match');
  const gate4 = json.gates.find((g) => g.gate_name === 'soc-cognitive-pivot');
  const gate5 = json.gates.find((g) => g.gate_name === 'timeline-risk');

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 space-y-8">
      {/* Masthead */}
      <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm">
        <div className="px-5 py-2.5 bg-[#F1F3F5]/90 dark:bg-[#1A222C] border-b border-[#DDE2E7] dark:border-[#26303D] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#4A5563] dark:text-[#9AA7B5]">
            <span className="font-mono font-semibold text-[#146C43] dark:text-[#4ADE80]">
              LIVE RUN
            </span>
            <span aria-hidden="true">·</span>
            <span>Real Python engine, real {json.total_rows_scanned.toLocaleString('en-US')}-company dataset.</span>
          </div>
          <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] tabular-nums">
            {json.run_id} · As of {json.timeline_detail.as_of}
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
                  {json.niche_keywords.join(', ')}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                STEM OPT:{' '}
                <span className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                  {json.student_timeline.stem_opt_elected ? 'Elected (36 mo)' : 'Not elected (12 mo)'}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Gate 6 Live Boards:{' '}
                <span className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                  {liveness === null ? 'Not run' : `${liveness.length} checked`}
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

      {/* SECTION 1: EXECUTIVE SUMMARY */}
      <section aria-labelledby="exec-summary-heading" className="space-y-3">
        <h2 id="exec-summary-heading" className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
          1. Executive Summary
        </h2>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm divide-y divide-[#DDE2E7] dark:divide-[#26303D]">
          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">What this is</div>
            <div className="md:col-span-10 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
              A deterministic, six-gate employer shortlist filtered from a real, cumulative H-1B
              sponsorship-history dataset ({json.total_rows_scanned.toLocaleString('en-US')} companies),
              BLS/O*NET occupational data, and your explicit F-1 OPT work-authorization calendar.
            </div>
          </div>

          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">Why read it</div>
            <div className="md:col-span-10 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
              To focus engineering applications on employers with verifiable historical H-1B
              sponsorship in your target technical domain before your{' '}
              <span className="font-mono text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                {json.timeline_detail.usable_registration_windows.length}
              </span>{' '}
              remaining March registration window
              {json.timeline_detail.usable_registration_windows.length === 1 ? '' : 's'} close
              {json.timeline_detail.usable_registration_windows.length === 1 ? 's' : ''}.
            </div>
          </div>

          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">What it found</div>
            <div className="md:col-span-10 text-[#111820] dark:text-[#E6EDF3] leading-relaxed">
              Of <span className="font-mono font-semibold tabular-nums">{json.total_rows_scanned.toLocaleString('en-US')}</span>{' '}
              companies scanned, <span className="font-mono font-semibold tabular-nums">{json.sponsor_evidence_count.toLocaleString('en-US')}</span>{' '}
              have any recorded H-1B sponsorship history (Gate 2), and{' '}
              <span className="font-mono font-semibold tabular-nums">{json.sponsor_match_count}</span>{' '}
              of those also match{' '}
              <span className="font-mono text-[13px]">[{json.niche_keywords.join(', ')}]</span> (Gate 3, Table 1).{' '}
              {json.no_sponsor_history_count} additional compan{json.no_sponsor_history_count === 1 ? 'y matches' : 'ies match'} your
              keywords with no recorded sponsorship history (Table 2).{' '}
              {lcaChecked ? (
                <>
                  DOL/ETA FY2025 LCA cross-reference matched{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {lcaMatchedCount}/{typeof lcaRef === 'object' ? lcaRef.table1_total : 0} ({lcaMatchRatePct}%)
                  </span>{' '}
                  Table 1 employers (annotation only).{' '}
                </>
              ) : (
                'DOL/ETA FY2025 LCA cross-reference was not available this run. '
              )}
              {liveness ? (
                <>
                  Gate 6 queried {liveness.length} real ATS board(s) and found{' '}
                  <span className="font-mono font-semibold tabular-nums">{worksiteCounts.all}</span>{' '}
                  matching open posting(s) (
                  <span className="font-mono text-[#146C43] dark:text-[#4ADE80] font-medium tabular-nums">
                    {worksiteCounts.us} US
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
                'Gate 6 live job-board polling has not been run for this report yet.'
              )}
            </div>
          </div>

          <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-1.5 md:gap-4 text-sm">
            <div className="md:col-span-2 font-semibold text-[#111820] dark:text-[#E6EDF3]">What this is not</div>
            <div className="md:col-span-10 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
              Not a company ranking, not a guarantee that any listed employer will sponsor your
              specific role this cycle, not a lottery-selection probability model, and not legal
              immigration advice.
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: TIMELINE & SOC PAIR */}
      <section aria-labelledby="timeline-soc-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="timeline-soc-heading" className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
            2. Student Timeline (Gate 5) &amp; Matched O*NET SOC Pair (Gate 4)
          </h2>
          <span className="font-mono text-xs text-[#64707D] dark:text-[#788696]">Evaluated once per run</span>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm">
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#DDE2E7] dark:divide-[#26303D]">
            <div className="lg:col-span-3 p-4 sm:p-5 space-y-2">
              <div className="text-xs text-[#64707D] dark:text-[#788696]">Timeline-risk tier (Gate 5)</div>
              <RiskTierStamp tier={json.timeline_detail.tier} />
              <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                {json.timeline_detail.tier === 'safe' &&
                  '2 or more annual H-1B registration windows remain before your authorized OPT/STEM-OPT period ends.'}
                {json.timeline_detail.tier === 'compressed' &&
                  'Exactly 1 annual H-1B registration window remains. Prioritize employers willing to register in your first eligible March cycle.'}
                {json.timeline_detail.tier === 'cap-subject-mismatch' &&
                  'Zero remaining March H-1B cap registration windows fall before your projected work authorization expiry — only a cap-exempt employer could sponsor you without a gap.'}
              </p>
            </div>

            <div className="lg:col-span-5 p-4 sm:p-5 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-[#64707D] dark:text-[#788696]">Usable H-1B registration windows</span>
                <span className="font-mono text-sm font-semibold text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                  {json.timeline_detail.usable_registration_windows.length} usable
                </span>
              </div>
              {json.timeline_detail.usable_registration_windows.length === 0 ? (
                <p className="text-xs text-[#64707D] dark:text-[#788696]">None remaining.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {json.timeline_detail.usable_registration_windows.map((year) => (
                    <div
                      key={year}
                      className="px-2.5 py-2 border rounded-sm text-xs bg-[#146C43]/[0.05] dark:bg-[#4ADE80]/[0.06] border-[#146C43]/30 dark:border-[#4ADE80]/30"
                    >
                      <div className="font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                        March {year}
                      </div>
                      <div className="text-[11px] text-[#4A5563] dark:text-[#9AA7B5]">registration</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#146C43] dark:text-[#4ADE80]">
                        → Oct 1, {year} start
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 p-4 sm:p-5">
              <div className="text-xs text-[#64707D] dark:text-[#788696] mb-2">Authorization calendar</div>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">Program end</dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {json.timeline_detail.program_end}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">OPT start</dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {json.timeline_detail.opt_start}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">Initial 12-mo OPT end</dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {json.timeline_detail.opt_end}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 pt-1 border-t border-[#DDE2E7] dark:border-[#26303D]">
                  <dt className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
                    Authorized end ({json.timeline_detail.stem_opt_elected ? 'STEM' : 'OPT'})
                  </dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {json.timeline_detail.authorization_end}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">As of</dt>
                  <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                    {json.timeline_detail.as_of}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {json.soc_codes_reported.length === 0 ? (
            <div className="border-t border-[#DDE2E7] dark:border-[#26303D] p-4 sm:p-5 text-xs text-[#4A5563] dark:text-[#9AA7B5]">
              No O*NET/BLS occupation title contains any of this run's keywords as a literal
              substring — this means no SOC role-quality code is reported this run, not that no
              real occupation fits. Try broader or more common keywords.
            </div>
          ) : (
            <div className="border-t border-[#DDE2E7] dark:border-[#26303D] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-[#DDE2E7] dark:bg-[#26303D]">
              {json.soc_codes_reported.map((soc) => (
                <div key={soc.onet_soc_code} className="p-4 sm:p-5 space-y-2.5 bg-white dark:bg-[#0D1117]">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-sm font-semibold text-[#1B4D89] dark:text-[#5B9BF0] tabular-nums">
                      {soc.onet_soc_code}
                    </span>
                    <h3 className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">{soc.title}</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3] bg-[#F8F9FA] dark:bg-[#0D1117] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm px-3 py-1.5">
                    <span>
                      <span className="text-[#64707D] dark:text-[#788696]">BLS OEWS median wage:</span>{' '}
                      {formatUsdFromString(soc.annual_median_wage)}
                    </span>
                    <span aria-hidden="true" className="text-[#C6CED6] dark:text-[#303B4A]">/</span>
                    <span>
                      <span className="text-[#64707D] dark:text-[#788696]">Cognitive-pivot score:</span>{' '}
                      {soc.cognitive_pivot_score}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 3: TABLE 1 — VERIFIED SPONSORSHIP SHORTLIST */}
      <section aria-labelledby="table-1-heading" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
          <div>
            <h2 id="table-1-heading" className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
              3. Table 1 — Verified Sponsorship Shortlist
            </h2>
            <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
              Companies passing Gate 2 (recorded H-1B approvals &gt; 0) and Gate 3 (sponsored-title
              match). Default ordering is strictly alphabetical—this shortlist is never a ranking.
              Click any row to expand full evidence.
            </p>
          </div>
          <span className="font-mono text-xs text-[#64707D] dark:text-[#788696] tabular-nums whitespace-nowrap">
            Showing {filteredShortlist.length === 0 ? 0 : (safeShortlistPage - 1) * PAGE_SIZE + 1}–{Math.min(safeShortlistPage * PAGE_SIZE, filteredShortlist.length)} of {filteredShortlist.length} ({table1.length} total) shortlisted
          </span>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#64707D] dark:text-[#788696] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setShortlistPage(1); }}
                placeholder="Filter employer, industry, or title..."
                aria-label="Filter shortlisted employers"
                className="w-full h-8 pl-8 pr-3 text-xs bg-[#F8F9FA] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] placeholder:text-[#64707D] dark:placeholder:text-[#788696] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#F1F3F5] dark:bg-[#0D1117] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm">
              <button
                type="button"
                onClick={() => { setShortlistFilter('all'); setShortlistPage(1); }}
                className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shortlistFilter === 'all'
                    ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                }`}
              >
                All ({table1.length})
              </button>
              {liveness && (
                <button
                  type="button"
                  onClick={() => { setShortlistFilter('confirmed_us'); setShortlistPage(1); }}
                  className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    shortlistFilter === 'confirmed_us'
                      ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                      : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                  }`}
                >
                  Confirmed US Live ({liveness.filter((r) => r.confirmed_us).length})
                </button>
              )}
              <button
                type="button"
                onClick={() => { setShortlistFilter('lca_matched'); setShortlistPage(1); }}
                className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shortlistFilter === 'lca_matched'
                    ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                }`}
              >
                LCA Matched ({lcaMatchedCount})
              </button>
              <button
                type="button"
                onClick={() => { setShortlistFilter('lca_unmatched'); setShortlistPage(1); }}
                className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shortlistFilter === 'lca_unmatched'
                    ? 'bg-[#FFFFFF] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                }`}
              >
                LCA Unmatched ({table1.length - lcaMatchedCount})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="shortlist-sort" className="text-xs text-[#64707D] dark:text-[#788696] whitespace-nowrap">
              Order:
            </label>
            <select
              id="shortlist-sort"
              value={shortlistSort}
              onChange={(e) => { setShortlistSort(e.target.value as ShortlistSort); setShortlistPage(1); }}
              className="h-8 px-2.5 text-xs bg-[#F8F9FA] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none cursor-pointer"
            >
              <option value="alpha">Alphabetical (Default — unranked)</option>
              <option value="approvals_desc">Total H-1B Approvals (high to low)</option>
              <option value="lca_desc">DOL/ETA FY2025 LCAs (high to low)</option>
              {liveness && <option value="us_postings_desc">Live Matching Postings</option>}
            </select>
          </div>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
          {filteredShortlist.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm font-medium text-[#111820] dark:text-[#E6EDF3]">
                No shortlisted employers match your current filter criteria.
              </p>
              {table1.length === 0 && (
                <p className="text-xs text-[#64707D] dark:text-[#788696]">
                  No company passed Gate 2 (verified sponsorship) and Gate 3 (niche keyword
                  match) together this run. Check Table 2 below first — rows there mean the
                  keywords did match real companies, just none with sponsorship history yet. If
                  Table 2 is also empty, re-run with broader or more common keywords.
                </p>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[940px]">
              <thead>
                <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                  <th className="py-2.5 pl-4 pr-2 w-8" aria-label="Expand details" />
                  <th className="py-2.5 px-3 w-[210px]">Employer</th>
                  <th className="py-2.5 px-3 text-right w-[135px] whitespace-nowrap">H-1B Approvals</th>
                  <th className="py-2.5 px-3">Matched Sponsored Title(s) (Gate 3)</th>
                  <th className="py-2.5 px-3 w-[200px]">DOL/ETA LCA FY2025</th>
                  <th className="py-2.5 pl-3 pr-4 w-[195px]">Live Board (Gate 6)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-[13px]">
                {pagedShortlist.map((row) => (
                  <Table1RowView
                    key={row.company_name}
                    row={row}
                    liveResult={livenessByCompany.get(row.company_name)}
                    isExpanded={!!expandedIds[row.company_name]}
                    onToggle={() => toggleRowExpanded(row.company_name)}
                    gate6Enabled={liveness !== null}
                  />
                ))}
              </tbody>
            </table>
          )}
          <PaginationBar
            page={safeShortlistPage}
            pageCount={shortlistPageCount}
            onPageChange={setShortlistPage}
          />
        </div>

        <div className="bg-[#F1F3F5]/75 dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm px-5 py-3.5 text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <p className="max-w-4xl">
            <strong className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
              DOL/ETA LCA FY2025 cross-reference disclosure (annotation only, never a filter):
            </strong>{' '}
            {lcaChecked ? (
              <>
                Matched{' '}
                <span className="font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                  {lcaMatchedCount} of {typeof lcaRef === 'object' ? lcaRef.table1_total : 0} Table 1
                  employers ({lcaMatchRatePct}%)
                </span>
                . This is a real but lossy exact-normalized-name match (no shared ID between
                datasets) — an unmatched employer is never proven to have filed zero LCAs in
                FY2025. See <span className="font-mono">data/dol_lca_fy2025-audit.md</span> for the
                full, dataset-wide audited match rate.
              </>
            ) : (
              'Not available this run — the DOL/ETA FY2025 aggregate file was not found by the server.'
            )}
          </p>
        </div>
      </section>

      {/* SECTION 4: TABLE 2 — NICHE-MATCHED, NO SPONSORSHIP HISTORY */}
      <section aria-labelledby="table-2-heading" className="space-y-3">
        <div>
          <h2 id="table-2-heading" className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
            4. Table 2 — Niche-Matched, No Verified Sponsorship History
          </h2>
          <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
            Companies whose titles matched your keywords (Gate 3) but have 0 recorded H-1B approvals
            (failed Gate 2). Shown for context — not excluded, not a sponsorship claim.
          </p>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
          {json.table2.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-[#64707D] dark:text-[#788696]">
              Empty this run — every niche-matched company also has recorded sponsorship history.
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                  <th className="py-2.5 px-4">Company</th>
                  <th className="py-2.5 px-3">Industry</th>
                  <th className="py-2.5 px-3">Latest Funding Stage</th>
                  <th className="py-2.5 px-3">Funding Date</th>
                  <th className="py-2.5 px-4">Median Salary Offered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
                {json.table2.map((row) => (
                  <tr key={row.company_name}>
                    <td className="py-2.5 px-4 font-medium text-[#111820] dark:text-[#E6EDF3]">{row.company_name}</td>
                    <td className="py-2.5 px-3 text-[#4A5563] dark:text-[#9AA7B5]">{row.industry}</td>
                    <td className="py-2.5 px-3 text-[#4A5563] dark:text-[#9AA7B5]">{row.latest_funding_stage}</td>
                    <td className="py-2.5 px-3 font-mono text-[#4A5563] dark:text-[#9AA7B5]">{row.latest_funding_date}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                      {formatUsdFromString(row.median_salary_offered)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* SECTION 5: FUNDING-STAGE DATA-QUALITY FLAG */}
      {json.funding_flagged.length > 0 && (
        <section aria-labelledby="funding-flag-heading" className="space-y-3">
          <div>
            <h2 id="funding-flag-heading" className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
              5. Funding-Stage Data-Quality Flag
            </h2>
            <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
              {json.funding_stage_implausibility_flag_count} compan(ies) dataset-wide carry &gt; 500
              total H-1B approvals combined with an early-stage (Series A/B/C) funding label — an
              implausible combination worth a manual data-quality check. This is a floor, not a
              complete sweep; it never filters Table 1.
            </p>
          </div>
          <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[480px]">
              <thead>
                <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                  <th className="py-2.5 px-4">Company</th>
                  <th className="py-2.5 px-3">Labeled Stage</th>
                  <th className="py-2.5 px-4 text-right">Total Approvals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
                {json.funding_flagged.map((row) => (
                  <tr key={row.company_name}>
                    <td className="py-2.5 px-4 font-medium text-[#111820] dark:text-[#E6EDF3]">{row.company_name}</td>
                    <td className="py-2.5 px-3 text-[#9A5B13] dark:text-[#FBBF24]">{row.latest_funding_stage}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                      {row.total_approvals}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SECTION 6: GATE 6 LIVE POSTINGS */}
      <section aria-labelledby="gate6-heading" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
          <div>
            <h2 id="gate6-heading" className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
              6. Gate 6 — Live Postings &amp; US-Worksite Classification
            </h2>
            <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
              Open ATS postings matching your keywords across Table 1 employers, classified
              deterministically from each posting's verbatim location string.
            </p>
          </div>
          {liveness && (
            <span className="font-mono text-xs text-[#64707D] dark:text-[#788696] tabular-nums">
              {filteredLivePostings.length === 0
                ? 0
                : (safeLivePostingsPage - 1) * PAGE_SIZE + 1}
              –{Math.min(safeLivePostingsPage * PAGE_SIZE, filteredLivePostings.length)} of{' '}
              {filteredLivePostings.length} ({worksiteCounts.all} total) postings shown
            </span>
          )}
        </div>

        {!liveness ? (
          <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  {gate6Error
                    ? 'Gate 6 live job-board check failed'
                    : "Gate 6 live job-board check hasn't run for this report"}
                </span>
                <GateStatusStamp status={gate6Error ? 'blocked' : 'skipped'} label={gate6Error ? 'Check Failed' : undefined} />
              </div>
              {gate6Error ? (
                <p className="text-xs text-[#9A3B3B] dark:text-[#E08080] leading-relaxed font-mono">
                  {gate6Error}
                </p>
              ) : null}
              <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                Gate 6 makes real, rate-limited network requests from the server
                (<span className="font-mono">/api/liveness</span>) to each of the {table1.length} Table 1
                employers' real Greenhouse, Lever, or Ashby board.
              </p>
            </div>
            <button
              type="button"
              onClick={onRunGate6Now}
              disabled={isRunningGate6 || table1.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B4D89] hover:bg-[#153E6F] dark:bg-[#2563B0] dark:hover:bg-[#2E74CC] disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRunningGate6 ? 'animate-spin' : ''}`} />
              <span>
                {isRunningGate6 ? 'Checking ATS boards...' : gate6Error ? 'Retry Gate 6 Live Check' : 'Run Gate 6 Live Check Now'}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${worksiteCounts.all})` },
                  { id: 'us', label: `US (${worksiteCounts.us})` },
                  { id: 'ambiguous', label: `Ambiguous (${worksiteCounts.ambiguous})` },
                  { id: 'non_us', label: `Non-US (${worksiteCounts.non_us})` },
                  { id: 'unknown', label: `Unknown (${worksiteCounts.unknown})` },
                ] as Array<{ id: WorksiteFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => { setWorksiteFilter(tab.id); setLivePostingsPage(1); }}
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
                      <th className="py-2.5 px-3">Open Posting</th>
                      <th className="py-2.5 px-3 w-28 whitespace-nowrap">ATS Feed</th>
                      <th className="py-2.5 px-3 w-52">Verbatim Location</th>
                      <th className="py-2.5 px-3 w-32 whitespace-nowrap">Classification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
                    {pagedLivePostings.map((posting, idx) => (
                      <tr key={`${posting.companyName}-${idx}`} className="hover:bg-[#F8F9FA] dark:hover:bg-[#1A222C]/40 transition-colors">
                        <td className="py-3 px-4 font-semibold text-[#111820] dark:text-[#E6EDF3] align-top">
                          {posting.companyName}
                          <div className="font-mono text-[11px] font-normal text-[#64707D] dark:text-[#788696] mt-0.5 tabular-nums">
                            {posting.datePosted}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          {posting.sourceUrl ? (
                            <a
                              href={posting.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-[#1B4D89] dark:text-[#5B9BF0] hover:underline underline-offset-2"
                            >
                              {posting.title} ↗
                            </a>
                          ) : (
                            <div className="font-medium text-[#111820] dark:text-[#E6EDF3]">{posting.title}</div>
                          )}
                          {posting.department && (
                            <div className="text-[11px] text-[#64707D] dark:text-[#788696] mt-0.5">
                              {posting.department}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-[#4A5563] dark:text-[#9AA7B5] align-top whitespace-nowrap capitalize">
                          {posting.atsPlatform}
                        </td>
                        <td className="py-3 px-3 font-mono text-[#111820] dark:text-[#E6EDF3] align-top">
                          &ldquo;{posting.location}&rdquo;
                        </td>
                        <td className="py-3 px-3 align-top">
                          <WorksiteStamp classification={posting.classification} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <PaginationBar
                page={safeLivePostingsPage}
                pageCount={livePostingsPageCount}
                onPageChange={setLivePostingsPage}
              />
            </div>
          </div>
        )}
      </section>

      {/* SECTION 7: GATE AUDIT */}
      <section aria-labelledby="audit-ledger-heading" className="space-y-3">
        <h2 id="audit-ledger-heading" className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
          7. Deterministic Gate Audit
        </h2>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/75 dark:bg-[#1A222C]/75 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                <th className="py-2.5 px-4 w-24">Gate</th>
                <th className="py-2.5 px-3 w-52">Stage</th>
                <th className="py-2.5 px-3 w-32">Status</th>
                <th className="py-2.5 px-4">Deterministic Execution Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
              <tr>
                <td className="py-2.5 px-4 font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">Gate 1</td>
                <td className="py-2.5 px-3 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">{GATE_LABELS['timeline-input'].name}</td>
                <td className="py-2.5 px-3"><GateStatusStamp status="passed" /></td>
                <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug">
                  Validated program end ({json.student_timeline.program_end}), OPT start (
                  {json.student_timeline.opt_start}), STEM-OPT (
                  {json.student_timeline.stem_opt_elected ? 'yes' : 'no'}), and{' '}
                  {json.niche_keywords.length} niche keyword(s).
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">Gate 2</td>
                <td className="py-2.5 px-3 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">{GATE_LABELS['sponsorship-evidence'].name}</td>
                <td className="py-2.5 px-3"><GateStatusStamp status="passed" /></td>
                <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug">
                  {json.total_rows_scanned.toLocaleString('en-US')} scanned → {(gate2?.rows_passed ?? json.sponsor_evidence_count).toLocaleString('en-US')}{' '}
                  with recorded H-1B approvals.
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">Gate 3</td>
                <td className="py-2.5 px-3 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">{GATE_LABELS['role-match'].name}</td>
                <td className="py-2.5 px-3"><GateStatusStamp status="passed" /></td>
                <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug">
                  Matched {gate3?.rows_matched ?? json.sponsor_match_count} compan(ies) whose sponsored
                  titles intersect [{json.niche_keywords.join(', ')}] (Table 1).
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">Gate 4</td>
                <td className="py-2.5 px-3 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">{GATE_LABELS['soc-cognitive-pivot'].name}</td>
                <td className="py-2.5 px-3"><GateStatusStamp status="passed" /></td>
                <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug">
                  {(gate4?.codes ?? json.soc_codes_reported.map((s) => s.onet_soc_code)).length > 0
                    ? `Reported O*NET SOC code(s) ${(gate4?.codes ?? json.soc_codes_reported.map((s) => s.onet_soc_code)).join(', ')}.`
                    : 'No O*NET SOC code matched this keyword set as a literal substring.'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">Gate 5</td>
                <td className="py-2.5 px-3 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">{GATE_LABELS['timeline-risk'].name}</td>
                <td className="py-2.5 px-3"><GateStatusStamp status="passed" /></td>
                <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug">
                  Computed tier &ldquo;{gate5?.tier ?? json.timeline_risk_tier}&rdquo; (
                  {json.timeline_detail.usable_registration_windows.length} usable registration window(s)).
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono font-semibold text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">Gate 6</td>
                <td className="py-2.5 px-3 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap">Liveness &amp; US-worksite gate</td>
                <td className="py-2.5 px-3">
                  <GateStatusStamp status={liveness ? 'passed' : 'skipped'} />
                </td>
                <td className="py-2.5 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-snug">
                  {liveness
                    ? `Queried ${liveness.length} real ATS board(s); ${liveness.filter((r) => r.niche_match_count > 0).length} with a matching posting, ${liveness.filter((r) => r.confirmed_us).length} with a US-confirmed posting.`
                    : 'Not run for this report.'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 8: WHAT THIS REPORT DOES NOT ESTABLISH */}
      <section aria-labelledby="does-not-establish-heading" className="space-y-3">
        <h2 id="does-not-establish-heading" className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
          8. What This Report Does Not Establish
        </h2>

        <div className="bg-[#9A5B13]/[0.06] dark:bg-[#FBBF24]/[0.06] border border-[#9A5B13]/30 dark:border-[#FBBF24]/30 border-l-4 border-l-[#9A5B13] dark:border-l-[#FBBF24] rounded-sm p-5 sm:p-6 space-y-4">
          <p className="text-sm font-semibold text-[#9A5B13] dark:text-[#FBBF24]">
            Scope boundaries — read before acting on Table 1 or the Gate 6 postings
          </p>

          <ul className="list-disc pl-5 space-y-2.5 text-sm text-[#111820] dark:text-[#E6EDF3] leading-relaxed marker:text-[#9A5B13] dark:marker:text-[#FBBF24]">
            <li>
              <strong className="font-semibold">What a posting&apos;s raw location string actually means for US eligibility:</strong>{' '}
              reading and classifying a job board&apos;s published location text is not the same as
              resolving every ambiguity—strings like &ldquo;Remote — Americas&rdquo; or
              &ldquo;Distributed&rdquo; may still exclude F-1/OPT work authorization in the US, and
              even a US city label does not verify that a specific requisition is open to visa
              sponsorship.
            </li>
            <li>
              <strong className="font-semibold">Which SOC code a specific, unmatched employer will actually file under:</strong>{' '}
              Gate 4 reports a run-level O*NET SOC pair derived from your keywords, not a binding
              prediction of how any individual employer will classify a job offer on Form ETA-9035.
            </li>
            <li>
              <strong className="font-semibold">
                Whether a company with sponsorship history will sponsor this specific candidate, this cycle:
              </strong>{' '}
              past H-1B approvals prove historical precedent, not current-year budget, team-level
              headcount rules, or willingness to sponsor an entry-level or OPT candidate right now.
            </li>
            <li>
              <strong className="font-semibold">Company-specific urgency from the timeline-risk tier:</strong>{' '}
              the Gate 5 timeline-risk tier is computed entirely from your own OPT/STEM-OPT dates,
              is identical for every company in this report, and says nothing about which employer
              is faster to file or more time-sensitive to apply to.
            </li>
            <li>
              <strong className="font-semibold">
                H-1B lottery odds, cap-exempt eligibility, or an employer&apos;s internal sponsorship policy:
              </strong>{' '}
              this report does not estimate USCIS electronic registration selection probabilities,
              does not determine cap-exempt status, and cannot see internal HR policies.
            </li>
            <li>
              <strong className="font-semibold">
                Whether a live posting matches the role described in historical sponsored-title data:
              </strong>{' '}
              a current ATS requisition matching your keywords may sit on a different team, level,
              or engineering track than the historically sponsored titles recorded in Gate 3.
            </li>
          </ul>
        </div>
      </section>

      {/* CLOSING CALLOUT */}
      <section aria-labelledby="next-decision-heading" className="space-y-3">
        <h2 id="next-decision-heading" className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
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

function Table1RowView({
  row,
  liveResult,
  isExpanded,
  onToggle,
  gate6Enabled,
}: {
  row: Table1Row;
  liveResult: LivenessResult | undefined;
  isExpanded: boolean;
  onToggle: () => void;
  gate6Enabled: boolean;
}) {
  const matchedTitles = splitMatchedTitles(row.matched_title);

  return (
    <Fragment>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition-colors ${
          isExpanded ? 'bg-[#F1F3F5]/60 dark:bg-[#1A222C]/60' : 'hover:bg-[#F8F9FA] dark:hover:bg-[#1A222C]/40'
        }`}
      >
        <td className="py-3 pl-4 pr-2 align-top text-[#64707D] dark:text-[#788696]">
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={`Toggle evidence details for ${row.company_name}`}
            className="mt-0.5 p-0.5 hover:text-[#111820] dark:hover:text-[#E6EDF3] cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </td>

        <td className="py-3 px-3 align-top">
          <div className="font-semibold text-[#111820] dark:text-[#E6EDF3]">{row.company_name}</div>
          <div className="text-xs text-[#64707D] dark:text-[#788696] leading-snug mt-0.5">{row.website}</div>
          <div className="text-[11px] font-mono text-[#64707D] dark:text-[#788696] mt-0.5">
            {[row.city, row.state].filter(Boolean).join(', ')}
          </div>
        </td>

        <td className="py-3 px-3 align-top text-right font-mono tabular-nums">
          <div className="font-semibold text-[#111820] dark:text-[#E6EDF3]">{row.total_approvals ?? '—'}</div>
          <div className="text-[11px] text-[#64707D] dark:text-[#788696] mt-0.5">
            {formatPercentFromString(row.approval_rate)} rate
          </div>
        </td>

        <td className="py-3 px-3 align-top space-y-1">
          {matchedTitles.slice(0, 2).map((title) => (
            <div key={title} className="text-xs text-[#111820] dark:text-[#E6EDF3] leading-snug">
              {title}
            </div>
          ))}
          {matchedTitles.length > 2 && (
            <div className="text-[11px] font-mono text-[#1B4D89] dark:text-[#5B9BF0]">
              +{matchedTitles.length - 2} additional title{matchedTitles.length - 2 === 1 ? '' : 's'}
            </div>
          )}
          {row.engineering_keyword_match === 'no' && (
            <div className="text-[11px] font-mono text-[#9A5B13] dark:text-[#FBBF24] pt-0.5">
              No "Engineer/Architect/Developer" title token
            </div>
          )}
        </td>

        <td className="py-3 px-3 align-top">
          {row.dol_lca_fy2025 ? (
            <div className="space-y-0.5">
              <div className="font-mono text-xs font-medium text-[#111820] dark:text-[#E6EDF3] tabular-nums">
                {row.dol_lca_fy2025.certified_count ?? 0} certified / {row.dol_lca_fy2025.total_filings ?? 0} total
              </div>
              <div className="text-[11px] font-mono text-[#64707D] dark:text-[#788696]">
                {row.dol_lca_fy2025.top_soc_code} · {row.dol_lca_fy2025.top_worksite_states}
              </div>
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="font-mono text-xs text-[#9A5B13] dark:text-[#FBBF24]">Unmatched in LCA index</div>
              <div className="text-[11px] text-[#64707D] dark:text-[#788696] leading-snug">
                Annotation only · not excluded
              </div>
            </div>
          )}
        </td>

        <td className="py-3 pl-3 pr-4 align-top">
          {!gate6Enabled ? (
            <div className="text-xs font-mono text-[#64707D] dark:text-[#788696]">
              Not checked
              <div className="text-[11px] font-sans">Gate 6 not run</div>
            </div>
          ) : !liveResult || liveResult.detection_status !== 'found' ? (
            <div className="text-xs font-mono text-[#64707D] dark:text-[#788696]">
              {liveResult ? liveResult.detection_status : 'no result'}
            </div>
          ) : (
            <div className="space-y-1">
              <div className="text-xs font-mono text-[#111820] dark:text-[#E6EDF3] tabular-nums capitalize">
                {liveResult.ats_platform} · {liveResult.open_job_count} open
              </div>
              <div className="text-[11px] font-mono tabular-nums">
                {liveResult.niche_match_count > 0 ? (
                  <span className={liveResult.confirmed_us ? 'text-[#146C43] dark:text-[#4ADE80] font-medium' : 'text-[#9A5B13] dark:text-[#FBBF24]'}>
                    {liveResult.niche_match_count} match{liveResult.niche_match_count === 1 ? '' : 'es'}
                    {liveResult.confirmed_us ? ', US confirmed' : ''}
                  </span>
                ) : (
                  <span className="text-[#64707D] dark:text-[#788696]">0 matching roles</span>
                )}
              </div>
              {liveResult.ats_url && (
                <a
                  href={liveResult.ats_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[11px] font-mono text-[#1B4D89] dark:text-[#5B9BF0] hover:underline underline-offset-2"
                >
                  View full board ↗
                </a>
              )}
            </div>
          )}
        </td>
      </tr>

      {isExpanded && (
        <tr className="bg-[#F8F9FA] dark:bg-[#0D1117]">
          <td colSpan={6} className="p-0">
            <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#DDE2E7] dark:divide-[#26303D] border-t border-[#DDE2E7] dark:border-[#26303D]">
              <div className="p-4 sm:p-5 space-y-2.5">
                <div className="text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  Gates 2 &amp; 3 — Historical Sponsorship Evidence
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64707D] dark:text-[#788696]">Industry</dt>
                    <dd className="text-right text-[#111820] dark:text-[#E6EDF3]">{row.industry || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64707D] dark:text-[#788696]">Total approvals / denials</dt>
                    <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                      {row.total_approvals ?? 0} / {row.total_denials ?? 0}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64707D] dark:text-[#788696]">Median salary offered</dt>
                    <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                      {formatUsdFromString(row.median_salary_offered)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64707D] dark:text-[#788696]">Latest funding</dt>
                    <dd className="text-right text-[#111820] dark:text-[#E6EDF3]">
                      {row.latest_funding_stage || '—'} ({row.latest_funding_date || 'n/a'})
                    </dd>
                  </div>
                </dl>
                <ul className="space-y-1 pt-1 text-xs text-[#111820] dark:text-[#E6EDF3] list-disc pl-4">
                  {matchedTitles.map((title) => (
                    <li key={title}>{title}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 sm:p-5 space-y-2.5">
                <div className="text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  DOL/ETA LCA FY2025 Cross-Reference (Annotation)
                </div>
                {row.dol_lca_fy2025 ? (
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64707D] dark:text-[#788696]">Total filings</dt>
                      <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                        {row.dol_lca_fy2025.total_filings ?? 0}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64707D] dark:text-[#788696]">Certified / denied / withdrawn</dt>
                      <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                        {row.dol_lca_fy2025.certified_count ?? 0} / {row.dol_lca_fy2025.denied_count ?? 0} /{' '}
                        {row.dol_lca_fy2025.withdrawn_count ?? 0}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64707D] dark:text-[#788696]">Top SOC</dt>
                      <dd className="font-mono text-right text-[#111820] dark:text-[#E6EDF3]">
                        {row.dol_lca_fy2025.top_soc_code} {row.dol_lca_fy2025.top_soc_title}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64707D] dark:text-[#788696]">Top worksite states</dt>
                      <dd className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                        {row.dol_lca_fy2025.top_worksite_states}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                    <span className="font-mono text-[#9A5B13] dark:text-[#FBBF24] block mb-1">
                      No automatic FY2025 LCA entity match
                    </span>
                    Exact-normalized-name match found no FY2025 LCA filer for this employer. This
                    does not prove the employer filed zero LCAs — see the audit note above.
                  </p>
                )}
              </div>

              <div className="p-4 sm:p-5 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
                    Gate 6 — Live ATS Board
                  </span>
                  {liveResult?.ats_platform && (
                    <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] capitalize">
                      {liveResult.ats_platform}
                    </span>
                  )}
                </div>

                {!gate6Enabled ? (
                  <p className="text-xs text-[#64707D] dark:text-[#788696] leading-relaxed">
                    Live job board inspection hasn't run for this report. Run Gate 6 from the
                    "Live Postings &amp; US-Worksite Classification" section further down this
                    report to inspect open roles and US-worksite classifications.
                  </p>
                ) : !liveResult || liveResult.niche_matches.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs text-[#64707D] dark:text-[#788696] leading-relaxed">
                      {liveResult && liveResult.detection_status !== 'found'
                        ? `Not found on a supported ATS (detection status: ${liveResult.detection_status}) — Greenhouse, Lever, and Ashby only. This company may use a different platform (e.g. Workday, a self-hosted careers page); check ${row.website || 'its website'} directly.`
                        : `None of this employer's ${liveResult?.open_job_count ?? 0} currently open role(s) matched your Gate 1 keywords — it may not be hiring for this niche right now, or may use different wording.`}
                    </p>
                    {liveResult?.ats_url && (
                      <a
                        href={liveResult.ats_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center text-xs font-medium text-[#1B4D89] dark:text-[#5B9BF0] hover:underline underline-offset-2"
                      >
                        Browse all {liveResult.open_job_count} open role(s) on {liveResult.ats_platform} ↗
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {liveResult.ats_url && (
                      <a
                        href={liveResult.ats_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center text-[11px] font-medium text-[#1B4D89] dark:text-[#5B9BF0] hover:underline underline-offset-2"
                      >
                        Browse all {liveResult.open_job_count} open role(s) on {liveResult.ats_platform} ↗
                      </a>
                    )}
                    <ul className="space-y-2 text-xs">
                    {liveResult.niche_matches.map((m, idx) => (
                      <li
                        key={`${m.job_id || m.title}-${idx}`}
                        className="border border-[#DDE2E7] dark:border-[#26303D] bg-[#FFFFFF] dark:bg-[#131920] rounded-sm p-2.5 space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          {m.source_url ? (
                            <a
                              href={m.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-[#1B4D89] dark:text-[#5B9BF0] hover:underline underline-offset-2"
                            >
                              {m.title} ↗
                            </a>
                          ) : (
                            <span className="font-medium text-[#111820] dark:text-[#E6EDF3]">{m.title}</span>
                          )}
                          <WorksiteStamp classification={m.location_class} />
                        </div>
                        <div className="font-mono text-[11px] text-[#4A5563] dark:text-[#9AA7B5]">
                          Location: &ldquo;{m.location}&rdquo;
                        </div>
                        {m.department && (
                          <div className="text-[11px] text-[#64707D] dark:text-[#788696]">{m.department}</div>
                        )}
                      </li>
                    ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
