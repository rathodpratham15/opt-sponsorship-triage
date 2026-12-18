import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowRight, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { SAMPLE_PRESET_INPUT, SUGGESTED_NICHE_KEYWORDS } from '../data/sampleDataset';
import { RISK_TIER_LABEL, previewTimelineDetail, validateGate1 } from '../engine/triageEngine';
import { getTodayIsoDate } from '../lib/today';
import { deleteProfile, listProfiles, saveProfile, type SavedProfile } from '../lib/profiles';
import type { Gate1ValidationError, TriageInput } from '../types/triage';
import { GateStatusStamp } from './StatusStamp';

interface InputFormScreenProps {
  initialInput: TriageInput;
  onRunTriage: (input: TriageInput) => void | Promise<void>;
  isSubmitting: boolean;
  submitError: string | null;
}

export function InputFormScreen({
  initialInput,
  onRunTriage,
  isSubmitting,
  submitError,
}: InputFormScreenProps) {
  const [formState, setFormState] = useState<TriageInput>(initialInput);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [profiles, setProfiles] = useState<SavedProfile[]>(() => listProfiles());
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [selectedProfileName, setSelectedProfileName] = useState('');

  const validationErrors = useMemo(() => validateGate1(formState), [formState]);
  const isGate1Ready = validationErrors.length === 0;

  const errorByField = useMemo(() => {
    const map = new Map<Gate1ValidationError['field'], Gate1ValidationError>();
    for (const err of validationErrors) {
      if (!map.has(err.field)) {
        map.set(err.field, err);
      }
    }
    return map;
  }, [validationErrors]);

  // Preview Gate 5 timeline math if dates and STEM election are valid
  const timelinePreview = useMemo(() => {
    const hasTimelineErrors = validationErrors.some(
      (e) =>
        e.field === 'programEndDate' ||
        e.field === 'optStartDate' ||
        e.field === 'stemOptElected' ||
        e.field === 'asOfDate'
    );
    if (hasTimelineErrors) return null;
    try {
      return previewTimelineDetail(formState);
    } catch {
      return null;
    }
  }, [formState, validationErrors]);

  const addKeyword = (rawValue: string) => {
    const tokens = rawValue
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/\s+/g, ' '))
      .filter((t) => t.length >= 2);
    if (tokens.length === 0) return;

    setFormState((prev) => {
      const existing = new Set(prev.nicheKeywords.map((k) => k.toLowerCase()));
      const merged = [...prev.nicheKeywords];
      for (const token of tokens) {
        if (!existing.has(token)) {
          existing.add(token);
          merged.push(token);
        }
      }
      return { ...prev, nicheKeywords: merged };
    });
    setKeywordDraft('');
  };

  const removeKeyword = (keywordToRemove: string) => {
    setFormState((prev) => ({
      ...prev,
      nicheKeywords: prev.nicheKeywords.filter((k) => k !== keywordToRemove),
    }));
  };

  const handleKeywordKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addKeyword(keywordDraft);
    } else if (e.key === 'Backspace' && !keywordDraft && formState.nicheKeywords.length > 0) {
      e.preventDefault();
      removeKeyword(formState.nicheKeywords[formState.nicheKeywords.length - 1]);
    }
  };

  const handleLoadSample = () => {
    setFormState(SAMPLE_PRESET_INPUT);
    setKeywordDraft('');
    setHasAttemptedSubmit(false);
    setSelectedProfileName('');
  };

  const handleSaveProfile = () => {
    const name = profileNameDraft.trim();
    if (!name) return;
    setProfiles(saveProfile(name, formState));
    setSelectedProfileName(name);
    setProfileNameDraft('');
  };

  const handleLoadProfile = (name: string) => {
    const profile = profiles.find((p) => p.name === name);
    setSelectedProfileName(name);
    if (!profile) return;
    setFormState(profile.input);
    setKeywordDraft('');
    setHasAttemptedSubmit(false);
  };

  const handleDeleteProfile = (name: string) => {
    setProfiles(deleteProfile(name));
    if (selectedProfileName === name) setSelectedProfileName('');
  };

  const handleClearAll = () => {
    setFormState({
      programEndDate: '',
      optStartDate: '',
      stemOptElected: '',
      asOfDate: '',
      nicheKeywords: [],
      checkLiveJobBoards: false,
    });
    setKeywordDraft('');
    setHasAttemptedSubmit(false);
    setSelectedProfileName('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);

    // Commit any typed draft keyword before running Gate 1 validation
    let nextState = formState;
    if (keywordDraft.trim().length >= 2) {
      const cleaned = keywordDraft.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!formState.nicheKeywords.includes(cleaned)) {
        nextState = {
          ...formState,
          nicheKeywords: [...formState.nicheKeywords, cleaned],
        };
        setFormState(nextState);
      }
      setKeywordDraft('');
    }

    const errors = validateGate1(nextState);
    if (errors.length > 0) return;

    onRunTriage(nextState);
  };

  const gate1Checks = [
    {
      label: 'Program end date',
      ok: !errorByField.has('programEndDate'),
      detail: formState.programEndDate || 'Missing (required)',
    },
    {
      label: 'OPT start date (≤ 60d post-program)',
      ok: !errorByField.has('optStartDate'),
      detail: errorByField.get('optStartDate')
        ? errorByField.get('optStartDate')!.code
        : formState.optStartDate || 'Missing (required)',
    },
    {
      label: 'STEM OPT election (Yes / No)',
      ok: !errorByField.has('stemOptElected'),
      detail:
        formState.stemOptElected === 'yes'
          ? 'Yes (+24 mo extension)'
          : formState.stemOptElected === 'no'
          ? 'No (12 mo initial OPT)'
          : 'Unselected (required)',
    },
    {
      label: 'Niche keywords (minimum 2)',
      ok: !errorByField.has('nicheKeywords'),
      detail: `${formState.nicheKeywords.length} entered (min 2)`,
    },
  ];

  const availableSuggestions = SUGGESTED_NICHE_KEYWORDS.filter(
    (kw) => !formState.nicheKeywords.includes(kw)
  );

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-[#DDE2E7] dark:border-[#26303D] pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#64707D] dark:text-[#788696] mb-1.5">
            <span>Gate 1 Input Specification</span>
            <span aria-hidden="true">·</span>
            <span>No Silent Defaults</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111820] dark:text-[#E6EDF3]">
            Configure deterministic triage run
          </h1>
          <p className="text-sm text-[#4A5563] dark:text-[#9AA7B5] mt-1 max-w-2xl">
            The two sections below are both Gate 1 — the only step that needs input from you. Gate
            1 enforces a hard stop if any required timeline input or at least two niche keywords
            are omitted. Submitting sends these inputs to the real Python triage engine
            (<span className="font-mono">/api/triage</span>), which runs Gates 2 through 5 against
            the real ~30k-company sponsorship dataset; there's no separate form step for each gate.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="px-3 py-2 text-xs font-medium text-[#1B4D89] dark:text-[#5B9BF0] bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load Sample Profile
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4A5563] dark:text-[#9AA7B5] bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] hover:text-[#111820] dark:hover:text-[#E6EDF3] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear Form</span>
          </button>
        </div>
      </div>

      {/* Saved profiles (this browser's localStorage only — no account/backend) */}
      <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2 flex-1">
          <label
            htmlFor="profile-select"
            className="text-xs text-[#64707D] dark:text-[#788696] whitespace-nowrap"
          >
            Saved profiles
          </label>
          <select
            id="profile-select"
            value={selectedProfileName}
            onChange={(e) => {
              if (e.target.value) handleLoadProfile(e.target.value);
            }}
            className="h-9 px-2.5 text-xs bg-[#F8F9FA] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none cursor-pointer flex-1 sm:flex-none sm:w-56"
          >
            <option value="">
              {profiles.length === 0 ? 'No saved profiles yet' : 'Load a saved profile...'}
            </option>
            {profiles.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          {selectedProfileName && (
            <button
              type="button"
              onClick={() => handleDeleteProfile(selectedProfileName)}
              aria-label={`Delete profile ${selectedProfileName}`}
              title={`Delete profile ${selectedProfileName}`}
              className="h-9 w-9 inline-flex items-center justify-center text-[#64707D] hover:text-[#B42318] dark:hover:text-[#F87171] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={profileNameDraft}
            onChange={(e) => setProfileNameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveProfile();
              }
            }}
            placeholder="Name this profile..."
            aria-label="New profile name"
            className="h-9 px-3 text-xs bg-[#FFFFFF] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] placeholder:text-[#64707D] dark:placeholder:text-[#788696] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none w-44 sm:w-48"
          />
          <button
            type="button"
            onClick={handleSaveProfile}
            disabled={!profileNameDraft.trim()}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#111820] dark:text-[#E6EDF3] bg-[#F1F3F5] dark:bg-[#1A222C] border border-[#C6CED6] dark:border-[#303B4A] hover:bg-[#E5E9ED] dark:hover:bg-[#24303F] disabled:opacity-45 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Current as Profile</span>
          </button>
        </div>
      </div>

      {/* API error banner (network failure or a 4xx/5xx from /api/triage) */}
      {submitError && (
        <div
          role="alert"
          className="bg-[#B42318]/[0.06] dark:bg-[#F87171]/[0.08] border border-[#B42318]/35 dark:border-[#F87171]/35 rounded-sm px-5 py-4"
        >
          <p className="text-sm font-semibold text-[#B42318] dark:text-[#F87171]">
            Triage run failed
          </p>
          <p className="text-xs sm:text-[13px] text-[#111820] dark:text-[#E6EDF3] mt-1">
            {submitError}
          </p>
        </div>
      )}

      {/* Gate 1 Hard-Stop Banner (shown only after an invalid submit attempt) */}
      {hasAttemptedSubmit && validationErrors.length > 0 && (
        <div
          role="alert"
          className="bg-[#B42318]/[0.06] dark:bg-[#F87171]/[0.08] border border-[#B42318]/35 dark:border-[#F87171]/35 rounded-sm px-5 py-4 space-y-2"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-[#B42318] dark:text-[#F87171]">
              Gate 1 Hard Stop — Run blocked ({validationErrors.length}{' '}
              {validationErrors.length === 1 ? 'missing or invalid input' : 'missing or invalid inputs'})
            </p>
            <GateStatusStamp status="blocked" label="Gate 1 Blocked" />
          </div>
          <ul className="space-y-1 text-xs sm:text-[13px] text-[#111820] dark:text-[#E6EDF3] list-disc pl-5">
            {validationErrors.map((err) => (
              <li key={err.code}>
                <span className="font-mono text-[11px] text-[#B42318] dark:text-[#F87171] mr-1.5">
                  [{err.code}]
                </span>
                {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Main 2-column layout: Form (8 cols) + Gate 1 Live Verification Panel (4 cols) */}
      <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Section A: OPT Timeline Inputs */}
          <fieldset className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-5 sm:p-6 space-y-5">
            <legend className="sr-only">F-1 OPT &amp; STEM-OPT Timeline Inputs</legend>
            <div className="border-b border-[#DDE2E7] dark:border-[#26303D] pb-3 flex items-baseline justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  Step 1 of 2 — Work authorization timeline
                </h2>
                <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
                  Consumed by Gate 1 (input completeness) and Gate 5 (remaining annual March H-1B
                  registration windows).
                </p>
              </div>
              <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] whitespace-nowrap">
                Feeds Gates 1 &amp; 5
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Program End Date */}
              <div className="space-y-1.5">
                <label
                  htmlFor="program-end-date"
                  className="flex items-baseline justify-between text-sm font-medium text-[#111820] dark:text-[#E6EDF3]"
                >
                  <span>Program end date</span>
                  <span className="font-mono text-[11px] text-[#B42318] dark:text-[#F87171]">
                    Required · Gate 1
                  </span>
                </label>
                <input
                  id="program-end-date"
                  type="date"
                  value={formState.programEndDate}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, programEndDate: e.target.value }))
                  }
                  aria-invalid={hasAttemptedSubmit && errorByField.has('programEndDate')}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#FFFFFF] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none"
                />
                <p className="text-xs text-[#64707D] dark:text-[#788696] leading-snug">
                  I-20 completion date. Anchors the 60-day USCIS grace window for post-completion
                  OPT start.
                </p>
                {hasAttemptedSubmit && errorByField.get('programEndDate') && (
                  <p className="text-xs font-medium text-[#B42318] dark:text-[#F87171]">
                    {errorByField.get('programEndDate')!.message}
                  </p>
                )}
              </div>

              {/* OPT Start Date */}
              <div className="space-y-1.5">
                <label
                  htmlFor="opt-start-date"
                  className="flex items-baseline justify-between text-sm font-medium text-[#111820] dark:text-[#E6EDF3]"
                >
                  <span>OPT start date</span>
                  <span className="font-mono text-[11px] text-[#B42318] dark:text-[#F87171]">
                    Required · Gate 1
                  </span>
                </label>
                <input
                  id="opt-start-date"
                  type="date"
                  value={formState.optStartDate}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, optStartDate: e.target.value }))
                  }
                  aria-invalid={hasAttemptedSubmit && errorByField.has('optStartDate')}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#FFFFFF] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none"
                />
                <p className="text-xs text-[#64707D] dark:text-[#788696] leading-snug">
                  Requested or EAD start date. Must fall 1–60 days after program end date.
                </p>
                {hasAttemptedSubmit && errorByField.get('optStartDate') && (
                  <p className="text-xs font-medium text-[#B42318] dark:text-[#F87171]">
                    {errorByField.get('optStartDate')!.message}
                  </p>
                )}
              </div>
            </div>

            {/* STEM OPT Elected + As-Of Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-1">
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between text-sm font-medium text-[#111820] dark:text-[#E6EDF3]">
                  <span>STEM OPT elected</span>
                  <span className="font-mono text-[11px] text-[#B42318] dark:text-[#F87171]">
                    Required · Gate 1
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="STEM OPT elected"
                  className="grid grid-cols-2 gap-2"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={formState.stemOptElected === 'yes'}
                    onClick={() => setFormState((prev) => ({ ...prev, stemOptElected: 'yes' }))}
                    className={`h-10 px-3 text-xs font-medium border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                      formState.stemOptElected === 'yes'
                        ? 'bg-[#1B4D89] text-white border-[#1B4D89] dark:bg-[#2563B0] dark:border-[#2563B0]'
                        : 'bg-[#FFFFFF] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border-[#C6CED6] dark:border-[#303B4A] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C]'
                    }`}
                  >
                    Yes (+24 mo STEM)
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={formState.stemOptElected === 'no'}
                    onClick={() => setFormState((prev) => ({ ...prev, stemOptElected: 'no' }))}
                    className={`h-10 px-3 text-xs font-medium border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                      formState.stemOptElected === 'no'
                        ? 'bg-[#1B4D89] text-white border-[#1B4D89] dark:bg-[#2563B0] dark:border-[#2563B0]'
                        : 'bg-[#FFFFFF] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border-[#C6CED6] dark:border-[#303B4A] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C]'
                    }`}
                  >
                    No (12 mo OPT only)
                  </button>
                </div>
                <p className="text-xs text-[#64707D] dark:text-[#788696] leading-snug">
                  Explicitly declare whether your degree CIP qualifies and you plan to file the
                  24-month STEM extension. No default is assumed.
                </p>
                {hasAttemptedSubmit && errorByField.get('stemOptElected') && (
                  <p className="text-xs font-medium text-[#B42318] dark:text-[#F87171]">
                    {errorByField.get('stemOptElected')!.message}
                  </p>
                )}
              </div>

              {/* As-of Date (Optional) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="as-of-date"
                  className="flex items-baseline justify-between text-sm font-medium text-[#111820] dark:text-[#E6EDF3]"
                >
                  <span>As-of date</span>
                  <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696]">
                    Optional
                  </span>
                </label>
                <input
                  id="as-of-date"
                  type="date"
                  value={formState.asOfDate}
                  onChange={(e) => setFormState((prev) => ({ ...prev, asOfDate: e.target.value }))}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#FFFFFF] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none"
                />
                <p className="text-xs text-[#64707D] dark:text-[#788696] leading-snug">
                  Leave blank to evaluate remaining cap windows as of today (
                  <span className="font-mono">{getTodayIsoDate()}</span>, your browser's current
                  date). Set an explicit date here to test future job-search checkpoints instead.
                </p>
              </div>
            </div>
          </fieldset>

          {/* Section B: Niche Keywords (Repeatable Tag Input) */}
          <fieldset className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-5 sm:p-6 space-y-4">
            <legend className="sr-only">Niche Technical Keywords</legend>
            <div className="border-b border-[#DDE2E7] dark:border-[#26303D] pb-3 flex items-baseline justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#111820] dark:text-[#E6EDF3]">
                  Step 2 of 2 — Niche role keywords
                </h2>
                <p className="text-xs text-[#4A5563] dark:text-[#9AA7B5] mt-0.5">
                  Still Gate 1 (minimum-input check) — then matched literally against each
                  employer’s historically sponsored H-1B titles (Gate 3) and live ATS postings
                  (Gate 6).
                </p>
              </div>
              <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] whitespace-nowrap">
                Feeds Gate 1 (min 2 required)
              </span>
            </div>

            {/* Explicit Gate 1 non-substitution copy visible directly inside the form */}
            <div className="bg-[#F1F3F5]/80 dark:bg-[#1A222C]/70 border border-[#DDE2E7] dark:border-[#26303D] rounded-sm px-3.5 py-2.5 text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
              <strong className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
                Gate 1 rule:
              </strong>{' '}
              Gate 1 never substitutes generic keywords (such as &ldquo;software engineer&rdquo;)
              for missing input. Provide at least 2 specific infrastructure, platform, or
              dev-tooling terms so Gate 3 can verify role-level sponsorship history.
            </div>

            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  id="niche-keyword-input"
                  type="text"
                  value={keywordDraft}
                  onChange={(e) => setKeywordDraft(e.target.value)}
                  onKeyDown={handleKeywordKeyDown}
                  placeholder="Type a keyword (e.g. kubernetes, rust, observability) and press Enter"
                  aria-label="Add niche keyword"
                  className="flex-1 h-10 px-3 text-sm bg-[#FFFFFF] dark:bg-[#0D1117] text-[#111820] dark:text-[#E6EDF3] placeholder:text-[#64707D] dark:placeholder:text-[#788696] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm focus:border-[#1B4D89] dark:focus:border-[#5B9BF0] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => addKeyword(keywordDraft)}
                  disabled={keywordDraft.trim().length < 2}
                  className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-[#111820] dark:text-[#E6EDF3] bg-[#F1F3F5] dark:bg-[#1A222C] border border-[#C6CED6] dark:border-[#303B4A] hover:bg-[#E5E9ED] dark:hover:bg-[#24303F] disabled:opacity-45 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Keyword</span>
                </button>
              </div>

              {/* Entered repeatable keyword tags */}
              <div className="min-h-[44px] p-2.5 bg-[#F8F9FA] dark:bg-[#0D1117] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm flex flex-wrap items-center gap-2">
                {formState.nicheKeywords.length === 0 ? (
                  <span className="text-xs font-mono text-[#64707D] dark:text-[#788696]">
                    No keywords entered yet — add at least 2 keywords to pass Gate 1.
                  </span>
                ) : (
                  formState.nicheKeywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#FFFFFF] dark:bg-[#131920] text-[#111820] dark:text-[#E6EDF3] border border-[#C6CED6] dark:border-[#303B4A] rounded-sm"
                    >
                      <span>{kw}</span>
                      <button
                        type="button"
                        onClick={() => removeKeyword(kw)}
                        aria-label={`Remove keyword ${kw}`}
                        className="text-[#64707D] hover:text-[#B42318] dark:hover:text-[#F87171] transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              {/* Inline validation status line */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {formState.nicheKeywords.length < 2 ? (
                  <span
                    className={
                      hasAttemptedSubmit
                        ? 'font-medium text-[#B42318] dark:text-[#F87171]'
                        : 'text-[#9A5B13] dark:text-[#FBBF24]'
                    }
                  >
                    {2 - formState.nicheKeywords.length} more keyword
                    {2 - formState.nicheKeywords.length === 1 ? '' : 's'} required to satisfy Gate 1
                    (minimum 2; Gate 1 never substitutes generic keywords).
                  </span>
                ) : (
                  <span className="font-mono text-[#146C43] dark:text-[#4ADE80]">
                    Gate 1 keyword threshold met ({formState.nicheKeywords.length} keywords active)
                  </span>
                )}
                <span className="font-mono text-[#64707D] dark:text-[#788696] tabular-nums">
                  {formState.nicheKeywords.length} / 2 min
                </span>
              </div>

              {/* Quick-add domain keywords from sample taxonomy */}
              {availableSuggestions.length > 0 && (
                <div className="pt-2 border-t border-[#DDE2E7] dark:border-[#26303D]">
                  <div className="text-xs text-[#64707D] dark:text-[#788696] mb-2">
                    Insert from dev-tooling / platform / infrastructure sample index:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableSuggestions.slice(0, 12).map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => addKeyword(kw)}
                        className="px-2 py-1 text-[11px] font-mono text-[#4A5563] dark:text-[#9AA7B5] bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] hover:border-[#1B4D89] dark:hover:border-[#5B9BF0] hover:text-[#1B4D89] dark:hover:text-[#5B9BF0] rounded-sm transition-colors cursor-pointer"
                      >
                        + {kw}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </fieldset>

          {/* Section C: Gate 6 Live Board Opt-In Toggle */}
          <fieldset className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-5 sm:p-6 space-y-3">
            <legend className="sr-only">Gate 6 Live ATS Job Board Check</legend>
            <div className="flex items-start justify-between gap-4">
              <label htmlFor="live-boards-toggle" className="flex items-start gap-3 cursor-pointer">
                <input
                  id="live-boards-toggle"
                  type="checkbox"
                  checked={formState.checkLiveJobBoards}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      checkLiveJobBoards: e.target.checked,
                    }))
                  }
                  className="mt-1 h-4 w-4 accent-[#1B4D89] dark:accent-[#5B9BF0] rounded-sm cursor-pointer shrink-0"
                />
                <div className="space-y-1">
                  <span className="block text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
                    Also check live job boards right now (slower, real network calls)
                  </span>
                  <span className="block text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
                    Enables Gate 6. The server (<span className="font-mono">/api/liveness</span>)
                    detects each shortlisted employer's real ATS platform and queries its real,
                    public Greenhouse, Lever, or Ashby board for open postings matching your
                    keywords, then deterministically classifies each location string as US,
                    Ambiguous, Non-US, or Unknown.
                  </span>
                </div>
              </label>
              <span className="font-mono text-[11px] text-[#64707D] dark:text-[#788696] whitespace-nowrap shrink-0">
                Gate 6 · Opt-in
              </span>
            </div>
          </fieldset>

          {/* Submit Row */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <p className="text-xs text-[#64707D] dark:text-[#788696]">
              Outputs are deterministic and reproducible. No LLM calls are executed.
            </p>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1B4D89] hover:bg-[#153E6F] dark:bg-[#2563B0] dark:hover:bg-[#2E74CC] disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{isSubmitting ? 'Running Gates 1–5...' : 'Execute Six-Gate Triage'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Column: Live Gate 1 Pre-Flight Verification Ledger */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
          <div className="bg-[#FFFFFF] dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#DDE2E7] dark:border-[#26303D] pb-3">
              <h2 className="text-sm font-semibold text-[#111820] dark:text-[#E6EDF3]">
                Gate 1 pre-flight ledger
              </h2>
              <GateStatusStamp
                status={isGate1Ready ? 'passed' : 'blocked'}
                label={isGate1Ready ? 'Ready' : 'Incomplete'}
              />
            </div>

            <dl className="divide-y divide-[#DDE2E7] dark:divide-[#26303D] text-xs">
              {gate1Checks.map((check) => (
                <div key={check.label} className="py-2.5 flex items-start justify-between gap-3">
                  <dt className="text-[#4A5563] dark:text-[#9AA7B5]">{check.label}</dt>
                  <dd
                    className={`font-mono text-right tabular-nums ${
                      check.ok
                        ? 'text-[#146C43] dark:text-[#4ADE80]'
                        : 'text-[#B42318] dark:text-[#F87171]'
                    }`}
                  >
                    {check.detail}
                  </dd>
                </div>
              ))}
              <div className="py-2.5 flex items-start justify-between gap-3">
                <dt className="text-[#4A5563] dark:text-[#9AA7B5]">Gate 6 live board check</dt>
                <dd className="font-mono text-right text-[#111820] dark:text-[#E6EDF3]">
                  {formState.checkLiveJobBoards ? 'Enabled' : 'Disabled (faster)'}
                </dd>
              </div>
            </dl>

            {/* Instant Gate 5 Preview once dates are valid */}
            <div className="pt-3 border-t border-[#DDE2E7] dark:border-[#26303D] space-y-2">
              <div className="text-xs font-semibold text-[#111820] dark:text-[#E6EDF3]">
                Gate 5 timeline preview
              </div>
              {timelinePreview ? (
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64707D] dark:text-[#788696]">Authorized end date</dt>
                    <dd className="font-mono tabular-nums text-[#111820] dark:text-[#E6EDF3]">
                      {timelinePreview.authorization_end}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64707D] dark:text-[#788696]">Usable H-1B cap windows</dt>
                    <dd className="font-mono tabular-nums font-semibold text-[#111820] dark:text-[#E6EDF3]">
                      {timelinePreview.usable_registration_windows.length}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64707D] dark:text-[#788696]">Projected risk tier</dt>
                    <dd className="font-mono text-[#111820] dark:text-[#E6EDF3]">
                      {RISK_TIER_LABEL[timelinePreview.tier]}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-[#64707D] dark:text-[#788696] leading-relaxed">
                  Complete program end date, OPT start date, and STEM-OPT election to preview
                  authorization expiry and usable H-1B registration windows.
                </p>
              )}
            </div>
          </div>

          <div className="bg-[#F1F3F5]/70 dark:bg-[#131920] border border-[#DDE2E7] dark:border-[#26303D] rounded-sm p-4 text-xs text-[#4A5563] dark:text-[#9AA7B5] leading-relaxed">
            <strong className="font-semibold text-[#111820] dark:text-[#E6EDF3]">
              Real data, real backend:
            </strong>{' '}
            Submitting calls the real Python engine against the full sponsorship dataset (~30k
            companies). Gate 6, if enabled, makes real, rate-limited network requests to each
            shortlisted employer's live job board.
          </div>
        </aside>
      </form>
    </div>
  );
}
