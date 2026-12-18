import { ArrowRight } from 'lucide-react';
import type { AppScreen } from '../types/triage';

interface LandingScreenProps {
  onNavigate: (screen: AppScreen) => void;
}

const PIPELINE_GATES = [
  {
    gate: 'Gate 1',
    name: 'Timeline-input gate',
    behavior: 'Hard stop',
    rule: 'Requires explicit program end date, OPT start date, STEM-OPT election, and at least 2 niche technical keywords. Never substitutes generic defaults.',
  },
  {
    gate: 'Gate 2',
    name: 'Sponsorship-evidence gate',
    behavior: 'Exclusion filter',
    rule: 'Drops employers with zero recorded H-1B approvals across FY2022–FY2025 public sponsorship disclosures.',
  },
  {
    gate: 'Gate 3',
    name: 'Role-match gate',
    behavior: 'Exclusion filter',
    rule: 'Matches your explicit keywords directly against each employer’s historically sponsored H-1B job titles. Outputs an alphabetical shortlist—never a ranking.',
  },
  {
    gate: 'Gate 4',
    name: 'SOC / cognitive-pivot gate',
    behavior: 'Run context (1x)',
    rule: 'Maps target keywords once per run to a pair of O*NET 8-digit SOC codes with BLS OEWS wage percentiles and cognitive-demand notes.',
  },
  {
    gate: 'Gate 5',
    name: 'Timeline-risk gate',
    behavior: 'Risk calculation',
    rule: 'Computes exact usable annual March H-1B electronic registration windows remaining before OPT or STEM-OPT authorization expires.',
  },
  {
    gate: 'Gate 6',
    name: 'Liveness & US-worksite gate',
    behavior: 'Opt-in network check',
    rule: 'Optionally queries live Greenhouse, Lever, and Ashby job boards for matching open postings and classifies each worksite as US, Ambiguous, Non-US, or Unknown.',
  },
  {
    gate: 'Annotation',
    name: 'DOL/ETA LCA FY2025 cross-reference',
    behavior: 'Non-filtering context',
    rule: 'Appends per-employer certified LCA counts and wage bands from U.S. Department of Labor filings, always exposing exact entity match rates and unmatched records.',
  },
];

export function LandingScreen({ onNavigate }: LandingScreenProps) {
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
      {/* Main Institutional Header Block with subtle data-grid motif */}
      <section className="relative overflow-hidden bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm">
        <div
          aria-hidden="true"
          className="archival-grid pointer-events-none absolute inset-0 opacity-75"
        />

        {/* Subtle geometric coordinate motif on the right desktop margin */}
        <svg
          aria-hidden="true"
          viewBox="0 0 360 320"
          className="hidden lg:block pointer-events-none absolute right-0 top-0 h-full w-[360px] text-[#111820]/[0.07] dark:text-[#E6EDF3]/[0.07]"
          fill="none"
        >
          <path d="M40 0V320M120 0V320M200 0V320M280 0V320" stroke="currentColor" strokeWidth="1" />
          <path d="M0 64H360M0 128H360M0 192H360M0 256H360" stroke="currentColor" strokeWidth="1" />
          <rect x="120" y="64" width="80" height="64" fill="currentColor" fillOpacity="0.45" />
          <rect x="200" y="128" width="80" height="64" fill="currentColor" fillOpacity="0.25" />
          <rect x="280" y="192" width="80" height="64" fill="currentColor" fillOpacity="0.45" />
          <circle cx="120" cy="64" r="3" fill="currentColor" />
          <circle cx="200" cy="128" r="3" fill="currentColor" />
          <circle cx="280" cy="192" r="3" fill="currentColor" />
        </svg>

        <div className="relative px-6 py-9 sm:px-10 sm:py-12 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#64707D] dark:text-[#788696] mb-4">
            <span>Deterministic Rules Engine</span>
            <span aria-hidden="true">·</span>
            <span>F-1 / OPT / STEM-OPT</span>
            <span aria-hidden="true">·</span>
            <span>Dev-Tooling, Platform &amp; Backend Infrastructure</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#111820] dark:text-[#E6EDF3] leading-[1.15]">
            A verified sponsorship shortlist, not a guarantee.
          </h1>

          <p className="mt-5 text-[15px] sm:text-base leading-relaxed text-[#4A5563] dark:text-[#9AA7B5] max-w-[66ch]">
            <span className="font-mono text-[14px] text-[#111820] dark:text-[#E6EDF3]">
              opt-sponsorship-triage
            </span>{' '}
            runs your exact OPT timeline and technical role keywords through six deterministic gates
            against public H-1B sponsorship disclosures, O*NET/BLS occupational data, optional
            DOL/ETA FY2025 LCA filings, and opt-in ATS job board checks. It produces a compact,
            auditable company shortlist for dev-tooling, platform, and backend-infrastructure roles—it
            never ranks companies, never predicts lottery outcomes, and generates zero LLM text at
            runtime.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => onNavigate('form')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1B4D89] hover:bg-[#153E6F] dark:bg-[#2563B0] dark:hover:bg-[#2E74CC] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Enter Timeline &amp; Keywords</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="text-sm font-medium text-[#1B4D89] dark:text-[#5B9BF0] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Inspect report screen
            </button>

            <button
              type="button"
              onClick={() => onNavigate('methodology')}
              className="text-sm text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Read data sources &amp; methodology
            </button>
          </div>
        </div>
      </section>

      {/* Deterministic Gate Specification Table */}
      <section aria-labelledby="pipeline-spec-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
          <div>
            <h2
              id="pipeline-spec-heading"
              className="text-lg font-semibold text-[#111820] dark:text-[#E6EDF3]"
            >
              Six-gate evaluation specification
            </h2>
            <p className="text-sm text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
              Every exclusion and annotation is reproducible from public records and your stated
              inputs.
            </p>
          </div>
          <span className="text-xs font-mono text-[#64707D] dark:text-[#788696] whitespace-nowrap">
            6 deterministic gates + 1 LCA annotation layer
          </span>
        </div>

        <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DDE2E7] dark:border-[#26303D] bg-[#F1F3F5]/70 dark:bg-[#1A222C]/70 text-xs font-semibold text-[#4A5563] dark:text-[#9AA7B5]">
                <th className="py-2.5 px-4 w-28 whitespace-nowrap">Stage</th>
                <th className="py-2.5 px-4 w-60 whitespace-nowrap">Gate Name</th>
                <th className="py-2.5 px-4 w-44 whitespace-nowrap">Mechanism</th>
                <th className="py-2.5 px-4">Deterministic Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-sm">
              {PIPELINE_GATES.map((row) => (
                <tr
                  key={row.gate}
                  className="hover:bg-[#F8F9FA] dark:hover:bg-[#1A222C]/40 transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-[#1B4D89] dark:text-[#5B9BF0] whitespace-nowrap align-top">
                    {row.gate}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#111820] dark:text-[#E6EDF3] whitespace-nowrap align-top">
                    {row.name}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#4A5563] dark:text-[#9AA7B5] whitespace-nowrap align-top">
                    {row.behavior}
                  </td>
                  <td className="py-3 px-4 text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed align-top">
                    {row.rule}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Honest Scope Notice */}
      <section className="bg-[#F1F3F5]/70 dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm px-5 py-4 text-xs sm:text-[13px] text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <p className="max-w-4xl">
          <strong className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
            Real backend, real data:
          </strong>{' '}
          This interface submits your inputs to the real Python rules engine
          (<span className="font-mono">/api/triage</span>, <span className="font-mono">/api/liveness</span>)
          running Gates 1–6 against a real, ~30,000-company H-1B sponsorship-history dataset,
          BLS/O*NET occupational data, a real DOL/ETA FY2025 LCA cross-reference, and live
          Greenhouse/Lever/Ashby job boards. See the Methodology page for exact source attribution
          and known limitations.
        </p>
        <span className="font-mono text-xs text-[#64707D] dark:text-[#788696] whitespace-nowrap shrink-0">
          ~30,369 Companies
        </span>
      </section>
    </div>
  );
}
