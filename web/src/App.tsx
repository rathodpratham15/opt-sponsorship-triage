import { useEffect, useMemo, useState } from 'react';
import { Header } from './components/Header';
import { InputFormScreen } from './components/InputFormScreen';
import { LandingScreen } from './components/LandingScreen';
import { MethodologyScreen } from './components/MethodologyScreen';
import { ReportScreen } from './components/ReportScreen';
import { SAMPLE_PRESET_INPUT } from './data/sampleDataset';
import { runDeterministicTriage, runLiveGate6Check, type LiveGate6Result } from './engine/triageEngine';
import type { AppScreen, TriageInput, TriageReport } from './types/triage';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('overview');
  const [triageInput, setTriageInput] = useState<TriageInput>(SAMPLE_PRESET_INPUT);
  const [hasCustomRun, setHasCustomRun] = useState(false);
  const [isRunningGate6, setIsRunningGate6] = useState(false);
  const [liveGate6, setLiveGate6] = useState<{ runId: string; result: LiveGate6Result } | null>(
    null
  );

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('opt-triage-theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem('opt-triage-theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('opt-triage-theme', 'light');
    }
  }, [isDark]);

  // Deterministic report computed directly from current validated inputs
  // (Gate 6 excluded — it's a real network call, not synchronous)
  const baseReport: TriageReport = useMemo(() => runDeterministicTriage(triageInput), [triageInput]);

  // Overlay real Gate 6 results onto the base report once the live ATS
  // fetch for this exact run has completed.
  const report: TriageReport = useMemo(() => {
    if (!liveGate6 || liveGate6.runId !== baseReport.runId) return baseReport;
    const { result } = liveGate6;
    return {
      ...baseReport,
      shortlist: result.shortlist,
      allLivePostings: result.allLivePostings,
      gateAudit: baseReport.gateAudit.map((step) =>
        step.gateNumber === 6 ? result.gateAuditStep : step
      ),
    };
  }, [baseReport, liveGate6]);

  const handleNavigate = (nextScreen: AppScreen) => {
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runLiveGate6ForInput = async (submittedInput: TriageInput) => {
    const base = runDeterministicTriage(submittedInput);
    setIsRunningGate6(true);
    try {
      const result = await runLiveGate6Check(base.shortlist, base.inputs.nicheKeywords);
      setLiveGate6({ runId: base.runId, result });
    } finally {
      setIsRunningGate6(false);
    }
  };

  const handleRunTriage = async (submittedInput: TriageInput) => {
    setTriageInput(submittedInput);
    setHasCustomRun(true);
    if (submittedInput.checkLiveJobBoards) {
      await runLiveGate6ForInput(submittedInput);
    } else {
      setLiveGate6(null);
    }
    setScreen('report');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRunGate6Now = async () => {
    const nextInput = { ...triageInput, checkLiveJobBoards: true };
    setTriageInput(nextInput);
    await runLiveGate6ForInput(nextInput);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-[#111820] dark:bg-[#0D1117] dark:text-[#E6EDF3]">
      <Header
        currentScreen={screen}
        onNavigate={handleNavigate}
        hasCustomRun={hasCustomRun}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="flex-1">
        {screen === 'overview' && <LandingScreen onNavigate={handleNavigate} />}

        {screen === 'form' && (
          <InputFormScreen
            initialInput={triageInput}
            onRunTriage={handleRunTriage}
            isRunningGate6={isRunningGate6}
          />
        )}

        {screen === 'report' && (
          <ReportScreen
            report={report}
            onEditInputs={() => handleNavigate('form')}
            onRunGate6Now={handleRunGate6Now}
            isRunningGate6={isRunningGate6}
          />
        )}

        {screen === 'methodology' && <MethodologyScreen onNavigate={handleNavigate} />}
      </main>

      <footer className="mt-12 border-t border-[#DDE2E7] dark:border-[#26303D] bg-[#FFFFFF] dark:bg-[#0D1117]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#64707D] dark:text-[#788696]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-medium text-[#111820] dark:text-[#E6EDF3]">
              opt-sponsorship-triage
            </span>
            <span aria-hidden="true">·</span>
            <span>Deterministic shortlist tool — not immigration legal advice</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => handleNavigate('methodology')}
              className="hover:text-[#111820] dark:hover:text-[#E6EDF3] hover:underline underline-offset-4 cursor-pointer"
            >
              Data Sources &amp; Methodology
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('form')}
              className="hover:text-[#111820] dark:hover:text-[#E6EDF3] hover:underline underline-offset-4 cursor-pointer"
            >
              Configure Run
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('report')}
              className="hover:text-[#111820] dark:hover:text-[#E6EDF3] hover:underline underline-offset-4 cursor-pointer"
            >
              View Report
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
