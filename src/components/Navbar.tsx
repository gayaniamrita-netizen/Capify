import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppView } from '../types/capify';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onScrollHowItWorks: () => void;
  onOpenEditor: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onNavigate,
  onScrollHowItWorks,
  onOpenEditor,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: AppView; label: string }[] = [
    { id: 'live', label: 'Live Transcribe' },
    { id: 'looks', label: 'Looks' },
    { id: 'projects', label: 'Projects' },
    { id: 'script', label: 'Script' },
    { id: 'leaderboard', label: 'Leaderboard' },
  ];

  const handleNav = (id: AppView) => {
    setMobileOpen(false);
    onNavigate(id);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#080808]/90 backdrop-blur-lg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c8f53b] rounded-lg"
        >
          <span className="w-8 h-8 rounded-lg bg-[#c8f53b] text-black flex items-center justify-center font-black">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="15" y2="12" />
              <line x1="4" y1="17" x2="18" y2="17" />
            </svg>
          </span>
          <span className="font-bold text-lg tracking-tight text-white">
            Capify
          </span>
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 text-sm text-zinc-300"
        >
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  active
                    ? 'text-[#c8f53b] border-[#c8f53b] font-semibold'
                    : 'text-zinc-300 border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onScrollHowItWorks();
            }}
            className="whitespace-nowrap shrink-0 py-1 text-zinc-300 hover:text-white border-b-2 border-transparent transition-colors"
          >
            How it works
          </button>
        </nav>

        {/* Zone 3: Primary CTA + Mobile Menu Button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenEditor}
            className="px-4 py-2 rounded-lg bg-[#c8f53b] text-black font-semibold text-sm hover:brightness-105 transition whitespace-nowrap shrink-0"
          >
            Open editor
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg hover:bg-white/10 text-zinc-200 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#0e0e11] px-4 py-3 flex flex-col gap-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium min-h-[44px] ${
                currentView === item.id
                  ? 'bg-[#c8f53b]/15 text-[#c8f53b]'
                  : 'text-zinc-200 hover:bg-white/5'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onScrollHowItWorks();
            }}
            className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-zinc-200 hover:bg-white/5 min-h-[44px]"
          >
            How it works
          </button>
        </div>
      )}
    </header>
  );
};
