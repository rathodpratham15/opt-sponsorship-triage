import type { TriageInput } from '../types/triage';

export const SAMPLE_PRESET_INPUT: TriageInput = {
  programEndDate: '2026-12-18',
  optStartDate: '2027-02-01',
  stemOptElected: 'yes',
  asOfDate: '', // blank = evaluated as of the real, live "today" when the run executes
  nicheKeywords: ['kubernetes', 'distributed systems', 'observability', 'rust'],
  checkLiveJobBoards: true,
};

export const SUGGESTED_NICHE_KEYWORDS = [
  'kubernetes',
  'distributed systems',
  'observability',
  'rust',
  'compiler',
  'storage',
  'ebpf',
  'terraform',
  'developer tools',
  'grpc',
  'postgresql',
  'ci/cd',
  'runtime',
  'networking',
  'security',
];
