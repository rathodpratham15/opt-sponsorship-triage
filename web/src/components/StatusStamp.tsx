import type { TimelineRiskTier, WorksiteClassification } from '../types/triage';

export function WorksiteStamp({ classification }: { classification: WorksiteClassification }) {
  const styles: Record<WorksiteClassification, { label: string; className: string }> = {
    us: {
      label: 'US',
      className:
        'bg-[#146C43]/10 text-[#146C43] border-[#146C43]/30 dark:bg-[#4ADE80]/10 dark:text-[#4ADE80] dark:border-[#4ADE80]/30',
    },
    ambiguous: {
      label: 'Ambiguous',
      className:
        'bg-[#9A5B13]/10 text-[#9A5B13] border-[#9A5B13]/30 dark:bg-[#FBBF24]/10 dark:text-[#FBBF24] dark:border-[#FBBF24]/30',
    },
    non_us: {
      label: 'Non-US',
      className:
        'bg-[#B42318]/10 text-[#B42318] border-[#B42318]/30 dark:bg-[#F87171]/10 dark:text-[#F87171] dark:border-[#F87171]/30',
    },
    unknown: {
      label: 'Unknown',
      className:
        'bg-[#52606D]/10 text-[#52606D] border-[#52606D]/25 dark:bg-[#94A3B8]/10 dark:text-[#94A3B8] dark:border-[#94A3B8]/25',
    },
  };

  const spec = styles[classification];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-mono font-medium border rounded-sm whitespace-nowrap shrink-0 ${spec.className}`}
    >
      {spec.label}
    </span>
  );
}

export function RiskTierStamp({ tier }: { tier: TimelineRiskTier }) {
  const spec: Record<TimelineRiskTier, { label: string; className: string }> = {
    safe: {
      label: 'Safe (2+ windows)',
      className:
        'bg-[#146C43]/10 text-[#146C43] border-[#146C43]/30 dark:bg-[#4ADE80]/10 dark:text-[#4ADE80] dark:border-[#4ADE80]/30',
    },
    compressed: {
      label: 'Compressed (1 window)',
      className:
        'bg-[#9A5B13]/10 text-[#9A5B13] border-[#9A5B13]/30 dark:bg-[#FBBF24]/10 dark:text-[#FBBF24] dark:border-[#FBBF24]/30',
    },
    'cap-subject-mismatch': {
      label: 'Cap-subject mismatch (0 windows)',
      className:
        'bg-[#B42318]/15 text-[#B42318] border-[#B42318]/40 dark:bg-[#F87171]/15 dark:text-[#F87171] dark:border-[#F87171]/40',
    },
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-mono font-semibold border rounded-sm whitespace-nowrap shrink-0 ${spec[tier].className}`}
    >
      {spec[tier].label}
    </span>
  );
}

export function GateStatusStamp({
  status,
  label,
}: {
  status: 'passed' | 'skipped' | 'blocked';
  label?: string;
}) {
  const map = {
    passed: {
      text: label ?? 'Gate Passed',
      className:
        'bg-[#146C43]/10 text-[#146C43] border-[#146C43]/30 dark:bg-[#4ADE80]/10 dark:text-[#4ADE80] dark:border-[#4ADE80]/30',
    },
    skipped: {
      text: label ?? 'Opt-In Skipped',
      className:
        'bg-[#52606D]/10 text-[#52606D] border-[#52606D]/25 dark:bg-[#94A3B8]/10 dark:text-[#94A3B8] dark:border-[#94A3B8]/25',
    },
    blocked: {
      text: label ?? 'Hard Stop',
      className:
        'bg-[#B42318]/10 text-[#B42318] border-[#B42318]/30 dark:bg-[#F87171]/10 dark:text-[#F87171] dark:border-[#F87171]/30',
    },
  };
  const spec = map[status];

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-mono font-medium border rounded-sm whitespace-nowrap shrink-0 ${spec.className}`}
    >
      {spec.text}
    </span>
  );
}
