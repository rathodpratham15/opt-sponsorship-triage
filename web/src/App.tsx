import { useEffect, useMemo, useState } from 'react';
import { Header } from './components/Header';
import { InputFormScreen } from './components/InputFormScreen';
import { LandingScreen } from './components/LandingScreen';
import { MethodologyScreen } from './components/MethodologyScreen';
import { ReportScreen } from './components/ReportScreen';
import { SAMPLE_PRESET_INPUT } from './data/sampleDataset';
import { runDeterministicTriage } from './engine/triageEngine';
import type { AppScreen, TriageInput, TriageReport } from './types/triage';

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('overview');
  const [triageInput, setTriageInput] = useState<TriageInput>(SAMPLE_PRESET_INPUT);
  const [hasCustomRun, setHasCustomRun] = useState(false);
  const [isRunningGate6, setIsRunningGate6] = useState(false);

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
  const report: TriageReport = useMemo(() => runDeterministicTriage(triageInput), [triageInput]);

  const handleNavigate = (nextScreen: AppScreen) => {
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRunTriage = (submittedInput: TriageInput) => {
    if (submittedInput.checkLiveJobBoards) {
      setIsRunningGate6(true);
      window.setTimeout(() => {
        setTriageInput(submittedInput);
        setHasCustomRun(true);
        setIsRunningGate6(false);
        setScreen('report');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }, 450);
    } else {
      setTriageInput(submittedInput);
      setHasCustomRun(true);
      setScreen('report');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleRunGate6Now = () => {
    setIsRunningGate6(true);
    window.setTimeout(() => {
      setTriageInput((prev) => ({ ...prev, checkLiveJobBoards: true }));
      setIsRunningGate6(false);
    }, 450);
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
