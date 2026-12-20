import { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { InputFormScreen } from './components/InputFormScreen';
import { LandingScreen } from './components/LandingScreen';
import { MethodologyScreen } from './components/MethodologyScreen';
import { ReportScreen } from './components/ReportScreen';
import { runLivenessCheck, submitTriage } from './engine/apiClient';
import { SAMPLE_PRESET_INPUT } from './data/sampleDataset';
import type { AppScreen, LivenessResult, TriageInput, TriageReport } from './types/triage';

const PATH_TO_SCREEN: Record<string, AppScreen> = {
  '/': 'overview',
  '/input-form': 'form',
  '/report': 'report',
  '/methodology': 'methodology',
};

const SCREEN_TO_PATH: Record<AppScreen, string> = {
  overview: '/',
  form: '/input-form',
  report: '/report',
  methodology: '/methodology',
};

function screenFromPath(pathname: string): AppScreen {
  return PATH_TO_SCREEN[pathname] ?? 'overview';
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>(() =>
    typeof window === 'undefined' ? 'overview' : screenFromPath(window.location.pathname)
  );
  const [triageInput, setTriageInput] = useState<TriageInput>(SAMPLE_PRESET_INPUT);
  const [report, setReport] = useState<TriageReport | null>(null);
  const [liveness, setLiveness] = useState<LivenessResult[] | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRunningGate6, setIsRunningGate6] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [gate6Error, setGate6Error] = useState<string | null>(null);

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

  useEffect(() => {
    const onPopState = () => setScreen(screenFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = (nextScreen: AppScreen) => {
    const path = SCREEN_TO_PATH[nextScreen];
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runGate6 = async (companyNames: string[], keywords: string[]) => {
    if (companyNames.length === 0) {
      setLiveness([]);
      return;
    }
    setIsRunningGate6(true);
    setGate6Error(null);
    try {
      const results = await runLivenessCheck(companyNames, keywords);
      setLiveness(results);
    } catch (err) {
      setGate6Error(err instanceof Error ? err.message : 'Gate 6 liveness check failed.');
    } finally {
      setIsRunningGate6(false);
    }
  };

  const handleRunTriage = async (submittedInput: TriageInput) => {
    setTriageInput(submittedInput);
    setIsSubmitting(true);
    setSubmitError(null);
    setGate6Error(null);
    setLiveness(null);
    try {
      const json = await submitTriage(submittedInput);
      setReport({ json, inputs: submittedInput });
      handleNavigate('report');
      if (submittedInput.checkLiveJobBoards) {
        await runGate6(json.table1.map((r) => r.company_name), json.niche_keywords);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'The triage run failed unexpectedly.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunGate6Now = async () => {
    if (!report) return;
    const nextInput = { ...triageInput, checkLiveJobBoards: true };
    setTriageInput(nextInput);
    await runGate6(report.json.table1.map((r) => r.company_name), report.json.niche_keywords);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] text-[#111820] dark:bg-[#0D1117] dark:text-[#E6EDF3]">
      <Header
        currentScreen={screen}
        onNavigate={handleNavigate}
        hasReport={report !== null}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="flex-1">
        {screen === 'overview' && <LandingScreen onNavigate={handleNavigate} />}

        {screen === 'form' && (
          <InputFormScreen
            initialInput={triageInput}
            onRunTriage={handleRunTriage}
            isSubmitting={isSubmitting}
            submitError={submitError}
          />
        )}

        {screen === 'report' && (
          <ReportScreen
            report={report}
            liveness={liveness}
            gate6Error={gate6Error}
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
