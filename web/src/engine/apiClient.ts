import type { ApiErrorBody, LivenessResult, TriageInput, TriageReportJson } from '../types/triage';

/**
 * Thin HTTP client for the two real Vercel Python Serverless Functions this
 * frontend talks to -- web/api/triage.py (Gates 1-5) and web/api/liveness.py
 * (Gate 6). Neither endpoint's logic is reimplemented here; this module only
 * translates TriageInput <-> JSON request/response shapes.
 */

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, `Could not reach ${path}. Is the API server running?`);
  }

  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError(res.status, `${path} returned a non-JSON response (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const body = payload as ApiErrorBody;
    throw new ApiError(res.status, body.error || `Request to ${path} failed (HTTP ${res.status}).`);
  }
  return payload as T;
}

export async function submitTriage(input: TriageInput): Promise<TriageReportJson> {
  return postJson<TriageReportJson>('/api/triage', {
    program_end: input.programEndDate,
    opt_start: input.optStartDate,
    stem_opt_elected: input.stemOptElected,
    keywords: input.nicheKeywords,
    as_of: input.asOfDate || undefined,
  });
}

// web/api/liveness.py caps a single request at this many companies (real,
// rate-limited network calls per company) -- chunk larger shortlists rather
// than raising that limit client-side.
const MAX_COMPANIES_PER_REQUEST = 80;

export async function runLivenessCheck(
  companyNames: string[],
  keywords: string[],
  delay = 0.3
): Promise<LivenessResult[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < companyNames.length; i += MAX_COMPANIES_PER_REQUEST) {
    chunks.push(companyNames.slice(i, i + MAX_COMPANIES_PER_REQUEST));
  }

  const results: LivenessResult[] = [];
  for (const chunk of chunks) {
    const { liveness_results } = await postJson<{ liveness_results: LivenessResult[] }>(
      '/api/liveness',
      { company_names: chunk, keywords, delay }
    );
    results.push(...liveness_results);
  }
  return results;
}
