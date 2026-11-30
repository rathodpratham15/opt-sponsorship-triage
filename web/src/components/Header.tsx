import { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import type { AppScreen } from '../types/triage';

interface HeaderProps {
  currentScreen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  hasCustomRun: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Header({
  currentScreen,
  onNavigate,
  hasCustomRun,
  isDark,
  onToggleTheme,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: AppScreen; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'form', label: 'Input Form' },
    { id: 'report', label: hasCustomRun ? 'Triage Report' : 'Sample Report' },
    { id: 'methodology', label: 'Methodology' },
  ];

  const handleNavClick = (screen: AppScreen) => {
    onNavigate(screen);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 dark:bg-[#0D1117]/95 backdrop-blur-sm border-b border-[#DDE2E7] dark:border-[#26303D]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('overview')}
          className="font-mono text-sm sm:text-[15px] font-semibold tracking-tight text-[#111820] dark:text-[#E6EDF3] hover:text-[#1B4D89] dark:hover:text-[#5B9BF0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          opt-sponsorship-triage
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = currentScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`relative py-4 text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3]'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[#1B4D89] dark:bg-[#5B9BF0]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme switch + single primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-sm border border-[#DDE2E7] dark:border-[#26303D] text-[#4A5563] dark:text-[#9AA7B5] hover:text-[#111820] dark:hover:text-[#E6EDF3] hover:bg-[#F1F3F5] dark:hover:bg-[#1A222C] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => handleNavClick(currentScreen === 'form' ? 'report' : 'form')}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#1B4D89] hover:bg-[#153E6F] dark:bg-[#2563B0] dark:hover:bg-[#2E74CC] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {currentScreen === 'form'
              ? 'View Report'
              : currentScreen === 'report'
              ? 'Edit Inputs'
              : 'Run Triage'}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            className="md:hidden h-9 w-9 inline-flex items-center justify-center rounded-sm border border-[#DDE2E7] dark:border-[#26303D] text-[#4A5563] dark:text-[#9AA7B5] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#DDE2E7] dark:border-[#26303D] bg-[#FFFFFF] dark:bg-[#0D1117] px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const active = currentScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full text-left px-3 py-2.5 text-sm rounded-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F1F3F5] dark:bg-[#1A222C] text-[#111820] dark:text-[#E6EDF3] font-semibold'
                    : 'text-[#4A5563] dark:text-[#9AA7B5]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
