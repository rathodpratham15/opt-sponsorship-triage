import type { AtsProvider, LiveJobPostingRecord } from '../types/triage';

export interface LiveAtsFetchResult {
  found: boolean;
  postings: LiveJobPostingRecord[];
  error?: string;
}

// The exact same public endpoints engine/ats/scrapers/{greenhouse,lever,ashby}/scraper.py
// call. All three send `Access-Control-Allow-Origin: *` (confirmed live, 2026-12-09),
// so the browser can call them directly — no backend proxy needed for this read-only data.
const greenhouseUrl = (slug: string) =>
  `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=false`;
const leverUrl = (slug: string) =>
  `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
const ashbyUrl = (slug: string) =>
  `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=false`;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'fetch_failed';
}

async function fetchGreenhouse(slug: string): Promise<LiveAtsFetchResult> {
  try {
    const res = await fetch(greenhouseUrl(slug));
    if (res.status === 404) return { found: false, postings: [] };
    if (!res.ok) return { found: false, postings: [], error: `HTTP ${res.status}` };
    const data = await res.json();
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    const postings: LiveJobPostingRecord[] = jobs.map((job: Record<string, unknown>) => {
      const location = job.location as Record<string, unknown> | undefined;
      const departments = job.departments as Array<Record<string, unknown>> | undefined;
      return {
        id: String(job.id ?? job.absolute_url ?? ''),
        title: String(job.title ?? ''),
        ats: 'Greenhouse' as AtsProvider,
        boardSlug: slug,
        rawLocation: String(location?.name ?? ''),
        postedDate: '',
        department: Array.isArray(departments)
          ? departments.map((d) => String(d?.name ?? '')).filter(Boolean).join('; ')
          : '',
        tags: [],
      };
    });
    return { found: true, postings };
  } catch (err) {
    return { found: false, postings: [], error: errorMessage(err) };
  }
}

async function fetchLever(slug: string): Promise<LiveAtsFetchResult> {
  try {
    const res = await fetch(leverUrl(slug));
    if (res.status === 404) return { found: false, postings: [] };
    if (!res.ok) return { found: false, postings: [], error: `HTTP ${res.status}` };
    const data = await res.json();
    const jobs = Array.isArray(data) ? data : [];
    const postings: LiveJobPostingRecord[] = jobs.map((job: Record<string, unknown>) => {
      const categories = job.categories as Record<string, unknown> | undefined;
      return {
        id: String(job.id ?? job.hostedUrl ?? ''),
        title: String(job.text ?? ''),
        ats: 'Lever' as AtsProvider,
        boardSlug: slug,
        rawLocation: String(categories?.location ?? ''),
        postedDate: '',
        department: String(categories?.team ?? ''),
        tags: [],
      };
    });
    return { found: true, postings };
  } catch (err) {
    return { found: false, postings: [], error: errorMessage(err) };
  }
}

async function fetchAshby(slug: string): Promise<LiveAtsFetchResult> {
  try {
    const res = await fetch(ashbyUrl(slug));
    if (res.status === 404) return { found: false, postings: [] };
    if (!res.ok) return { found: false, postings: [], error: `HTTP ${res.status}` };
    const data = await res.json();
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    const postings: LiveJobPostingRecord[] = jobs.map((job: Record<string, unknown>) => ({
      id: String(job.id ?? job.jobUrl ?? ''),
      title: String(job.title ?? ''),
      ats: 'Ashby' as AtsProvider,
      boardSlug: slug,
      rawLocation: String(job.location ?? ''),
      postedDate: String(job.publishedAt ?? ''),
      department: String(job.department ?? ''),
      tags: [],
    }));
    return { found: true, postings };
  } catch (err) {
    return { found: false, postings: [], error: errorMessage(err) };
  }
}

/**
 * Real, live Gate 6 data fetch, run directly from the browser. Only fetches
 * raw postings — matching against the user's keywords and US-worksite
 * classification still run through triageEngine.ts's own
 * matchKeywordsAgainstTextAndTags / classifyWorksiteLocation, so this is
 * never a second reimplementation of gate logic.
 */
export async function fetchLiveJobBoard(
  ats: AtsProvider,
  boardSlug: string
): Promise<LiveAtsFetchResult> {
  switch (ats) {
    case 'Greenhouse':
      return fetchGreenhouse(boardSlug);
    case 'Lever':
      return fetchLever(boardSlug);
    case 'Ashby':
      return fetchAshby(boardSlug);
    default:
      return { found: false, postings: [], error: 'unsupported_ats' };
  }
}
