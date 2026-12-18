import type { TriageInput } from '../types/triage';

const STORAGE_KEY = 'opt-triage-profiles';

export interface SavedProfile {
  name: string;
  input: TriageInput;
  savedAtIso: string;
}

function readAll(): SavedProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(profiles: SavedProfile[]): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
}

/** Saved profiles live only in this browser's localStorage -- there is no
 * account system or backend persistence for them. */
export function listProfiles(): SavedProfile[] {
  return readAll().sort((a, b) => a.name.localeCompare(b.name));
}

export function saveProfile(name: string, input: TriageInput): SavedProfile[] {
  const trimmed = name.trim();
  if (!trimmed) return readAll();
  const existing = readAll().filter((p) => p.name !== trimmed);
  const next = [...existing, { name: trimmed, input, savedAtIso: new Date().toISOString() }];
  writeAll(next);
  return listProfiles();
}

export function deleteProfile(name: string): SavedProfile[] {
  writeAll(readAll().filter((p) => p.name !== name));
  return listProfiles();
}
