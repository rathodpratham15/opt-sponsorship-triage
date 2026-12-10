import type { AppScreen } from '../types/triage';
import { WorksiteStamp } from './StatusStamp';

interface MethodologyScreenProps {
  onNavigate: (screen: AppScreen) => void;
}

const DATA_SOURCES = [
  {
    id: '01',
    title: 'USCIS H-1B Employer Data Hub & Volunteer SEC+DOL Sponsorship Index',
    usedBy: 'Gate 2 (Sponsorship Evidence) & Gate 3 (Historical Title Match)',
    publisher:
      'U.S. Citizenship and Immigration Services (USCIS) + SEC EDGAR Registrant Index + Open F-1/OPT Volunteer Sponsorship Registry',
    scope: 'FY2022–FY2025 initial and continuing H-1B petition approvals and job-title corpora',
    description:
      'Gate 2 relies on adjudicated USCIS H-1B approval counts rather than raw LCA filings alone (since certified LCAs can exceed petitioned workers). Employer records are reconciled against SEC EDGAR legal-entity / CIK parent mappings and a volunteer-maintained open sponsorship index contributed by international engineering students to preserve DBA-to-legal-entity links and historically sponsored engineering job titles.',
    limitations:
      'USCIS Employer Data Hub reports employer names verbatim from Form I-129 and omits job titles; historical title matching in Gate 3 cross-joins employer records with public OFLC filing titles. Recently founded startups (<18 months) or acquired subsidiaries may appear with zero recorded approvals even if they intend to sponsor.',
  },
  {
    id: '02',
    title: 'BLS Occupational Employment and Wage Statistics (OEWS) & O*NET 29.x Database',
    usedBy: 'Gate 4 (SOC & Cognitive-Pivot Context)',
    publisher:
      'U.S. Bureau of Labor Statistics (BLS) & U.S. Department of Labor Employment and Training Administration (O*NET Resource Center)',
    scope: 'May 2024/2025 national OEWS wage percentiles (50th, 75th, 90th) & 8-digit O*NET-SOC taxonomy',
    description:
      'Runs once per triage execution to map the student’s niche keywords to two relevant 8-digit O*NET SOC codes (for example, 15-1252.00 Software Developers paired with 15-1299.08 Computer Systems Engineers/Architects). Displays national wage benchmarks, O*NET Job Zone preparation levels, and cognitive-pivot context explaining how infrastructure and platform titles map across prevailing-wage classifications.',
    limitations:
      'Displayed wages are national BLS OEWS percentiles for baseline orientation. Actual H-1B prevailing wages are determined per Metropolitan Statistical Area (MSA) and OFLC Wage Level (I–IV) at filing time.',
  },
  {
    id: '03',
    title: 'U.S. Department of Labor (DOL/ETA OFLC) LCA Disclosure Data — FY2025',
    usedBy: 'Per-Company Cross-Reference Annotation (Never a Filter)',
    publisher:
      'U.S. Department of Labor, Employment and Training Administration, Office of Foreign Labor Certification (Form ETA-9035 / 9035E)',
    scope: 'FY2025 Q1–Q4 certified H-1B Labor Condition Applications',
    description:
      'Attached as a supplementary annotation on every shortlisted employer in Table 1 showing matched legal entity name, FY2025 certified LCA volume, median offered wage, prevailing wage level distribution, and primary filing states.',
    limitations:
      'Entity-name normalization between common brand names and legal corporate names (e.g., "Raintank Inc." for Grafana Labs, "Catamorphic Co." for LaunchDarkly, or recent Delaware incorporations and DBA transitions) produces an imperfect automatic match rate (typically 70%–85%). Because of this known limitation, DOL/ETA LCA data is strictly an annotation—unmatched companies are never excluded, and the exact match rate is printed beneath Table 1 on every run.',
  },
  {
    id: '04',
    title: 'USCIS F-1 OPT, 24-Month STEM OPT & H-1B Cap Registration Rules',
    usedBy: 'Gate 1 (Input Validation) & Gate 5 (Timeline-Risk Calculation)',
    publisher: 'Code of Federal Regulations — 8 CFR 214.2(f)(10)(ii) & USCIS Cap Season Calendar',
    scope: '60-day OPT start window, 12-month / 36-month authorization duration, March electronic registration cycles',
    description:
      'Gate 1 rejects missing dates or OPT start dates outside the statutory 60-day post-program window. Gate 5 calculates the exact authorization end date and counts how many annual March H-1B electronic registration windows occur between the as-of date and work-authorization expiry, flagging Cap-Gap extension dependency when authorization expires between April 1 and September 30.',
    limitations:
      'Calendar calculations cannot account for individual SEVIS record anomalies, prior OPT/CPT usage, pending EAD processing delays, or cap-exempt employer eligibility. Consult your Designated School Official (DSO) or immigration counsel for legal determinations.',
  },
  {
    id: '05',
    title: 'Public Applicant Tracking System (ATS) Job Board Feeds',
    usedBy: 'Gate 6 (Opt-In Liveness & US-Worksite Classification)',
    publisher: 'Greenhouse Boards API, Lever Postings API, and Ashby Public Job Board API',
    scope: 'Live open requisitions and verbatim location strings for shortlisted employers',
    description:
      'When explicitly enabled by the user, the Python backend polls public, read-only JSON feeds for each shortlisted employer, filters open postings against the student’s Gate 1 keywords, and passes each posting’s verbatim location text through a deterministic US-worksite classifier.',
    limitations:
      'Employers that self-host custom career sites or throttle unauthenticated polling may return incomplete live counts. Worksite classification parses only the published location string and cannot infer unpublished visa sponsorship restrictions inside free-text job descriptions.',
  },
];

const WORKSITE_RULES: Array<{
  classification: 'confirmed_us' | 'ambiguous' | 'non_us' | 'unknown';
  rule: string;
  examples: string;
}> = [
  {
    classification: 'confirmed_us',
    rule: 'Matches an explicit two-letter US postal state code (with city delimiter) or explicit United States remote designation ("Remote — United States", "US Remote").',
    examples: '"San Francisco, CA (Hybrid)", "Austin, TX", "Remote — United States"',
  },
  {
    classification: 'ambiguous',
    rule: 'Contains multi-country or continental scope tokens where US work-authorization eligibility cannot be guaranteed without recruiter confirmation.',
    examples: '"Remote — Americas", "Remote — US & Canada", "Remote — North America"',
  },
  {
    classification: 'non_us',
    rule: 'Matches explicit non-US sovereign country or non-US metropolitan worksite dictionaries without a US worksite option.',
    examples: '"London, United Kingdom", "Amsterdam, Netherlands", "Toronto, Canada"',
  },
  {
    classification: 'unknown',
    rule: 'Blank location string or non-geographic placeholder token lacking country/state tokens.',
    examples: '"Distributed", "Flexible", "" (blank)',
  },
];

export function MethodologyScreen({ onNavigate }: MethodologyScreenProps) {
  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10">
      {/* Header */}
      <header className="border-b border-[#DDE2E7] dark:border-[#26303D] pb-6 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#64707D] dark:text-[#788696]">
          <span>Methodology &amp; Data Attribution</span>
          <span aria-hidden="true">·</span>
          <span>Deterministic Ruleset</span>
          <span aria-hidden="true">·</span>
          <span>No Runtime LLM Generation</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111820] dark:text-[#E6EDF3]">
          Data sources, gate logic, and known limitations
        </h1>
        <p className="text-sm sm:text-[15px] text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed max-w-[70ch]">
          Every output in{' '}
          <span className="font-mono text-[#111820] dark:text-[#E6EDF3]">
            opt-sponsorship-triage
          </span>{' '}
          is traceable to named public government filings, volunteer-maintained open corporate
          mappings, and public ATS endpoints. No proprietary black-box scores or synthetic employer
          ratings are used.
        </p>
      </header>

      {/* Sample Prototype Boundary */}
      <section className="bg-[#F1F3F5]/80 dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-5 text-sm text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed space-y-1.5">
        <h2 className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
          Current frontend state: Sample fixture dataset
        </h2>
        <p>
          This web interface is running with a 24-employer local sample fixture representing
          dev-tooling, platform, and backend-infrastructure companies (Gates 2–5's employer
          universe) so the report architecture, table density, and deterministic gate interactions
          can be evaluated directly. Gate 6 is the exception: it queries each shortlisted
          employer's real, live Greenhouse/Lever/Ashby job board directly from your browser — real
          network calls, real current postings, not a fixture. In production, the React frontend
          would also submit Gate 1 inputs to the Python rules-engine backend for Gates 2–5, backed
          by the full datasets attributed below.
        </p>
      </section>

      {/* Named Data Sources Attribution */}
      <section aria-labelledby="sources-heading" className="space-y-5">
        <h2
          id="sources-heading"
          className="text-lg font-semibold text-[#111820] dark:text-[#E6EDF3]"
        >
          Primary datasets &amp; attribution
        </h2>

        <div className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] border border-[#DDE2E7] dark:border-[#26303D] bg-[#FFFFFF] dark:bg-[#131920] rounded-sm">
          {DATA_SOURCES.map((source) => (
            <article key={source.id} className="p-5 sm:p-6 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5">
                <h3 className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  <span className="font-mono text-xs text-[#1B4D89] dark:text-[#5B9BF0] mr-2">
                    {source.id}.
                  </span>
                  {source.title}
                </h3>
                <span className="font-mono text-xs text-[#64707D] dark:text-[#788696] whitespace-nowrap">
                  {source.usedBy}
                </span>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#64707D] dark:text-[#788696]">
                <span>
                  <strong className="font-medium text-[#4A5563] dark:text-[#9AA7B5]">
                    Publisher:
                  </strong>{' '}
                  {source.publisher}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-medium text-[#4A5563] dark:text-[#9AA7B5]">Scope:</strong>{' '}
                  {source.scope}
                </span>
              </div>

              <p className="text-sm text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed max-w-[75ch]">
                {source.description}
              </p>

              <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] bg-[#F8F9FA] dark:bg-[#0D1117] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm px-3.5 py-2.5 leading-relaxed">
                <strong className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  Documented limitations:
                </strong>{' '}
                {source.limitations}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Gate 6 Worksite Classification Rules */}
      <section aria-labelledby="worksite-rules-heading" className="space-y-4">
        <div>
          <h2
            id="worksite-rules-heading"
            className="text-lg font-semibold text-[#111820] dark:text-[#E6EDF3]"
          >
            Gate 6 deterministic US-worksite classification rules
          </h2>
          <p className="text-sm text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
            Every open job posting fetched from Greenhouse, Lever, or Ashby is assigned exactly one
            worksite state using deterministic string dictionaries.
          </p>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/70 dark:bg-[#1A222C]/70 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                <th className="py-2.5 px-4 w-36 whitespace-nowrap">Classification</th>
                <th className="py-2.5 px-4">Deterministic Rule</th>
                <th className="py-2.5 px-4 w-72">Example Verbatim Strings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs sm:text-[13px]">
              {WORKSITE_RULES.map((row) => (
                <tr key={row.classification}>
                  <td className="py-3 px-4 align-top">
                    <WorksiteStamp classification={row.classification} />
                  </td>
                  <td className="py-3 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed align-top">
                    {row.rule}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#111820] dark:text-[#E6EDF3] leading-relaxed align-top">
                    {row.examples}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Action Bar */}
      <div className="pt-4 border-t border-[#DDE2E7] dark:border-[#26303D] flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-[#64707D] dark:text-[#788696]">
          Not immigration legal advice. Verify sponsorship policies directly with employers and
          confirm status timelines with your university DSO.
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="px-3.5 py-2 text-xs font-medium text-[#111820] dark:text-[#E6EDF3] bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspect Report
          </button>
          <button
            type="button"
            onClick={() => onNavigate('form')}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1B4D89] hover:bg-[#153E6F] dark:bg-[#2563B0] dark:hover:bg-[#2E74CC] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Configure Triage Run
          </button>
        </div>
      </div>
    </div>
  );
}
