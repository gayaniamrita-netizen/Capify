import React, { useState } from 'react';
import { Cloud, KeyRound, Menu, User, X } from 'lucide-react';
import type { AppView, CapifyUser } from '../types/capify';

interface NavbarProps {
  currentView: AppView;
  user: CapifyUser | null;
  aiProviderLabel: string;
  onNavigate: (view: AppView) => void;
  onScrollHowItWorks: () => void;
  onOpenEditor: () => void;
  onOpenAccountModal: (section: 'account' | 'ai') => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  user,
  aiProviderLabel,
  onNavigate,
  onScrollHowItWorks,
  onOpenEditor,
  onOpenAccountModal,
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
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
          className="hidden lg:flex items-center gap-5 text-sm text-zinc-300"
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

        {/* Zone 3: AI Providers + Gmail Account + Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenAccountModal('ai')}
            title="Choose AI provider & API key"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200 transition whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#c8f53b]" />
            <span>{aiProviderLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAccountModal('account')}
            data-testid="navbar-account-btn"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200 transition whitespace-nowrap max-w-[160px]"
          >
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-full object-cover shrink-0"
              />
            ) : user ? (
              <Cloud className="w-3.5 h-3.5 text-[#c8f53b] shrink-0" />
            ) : (
              <User className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            )}
            <span className="truncate">
              {user ? user.displayName.split(' ')[0] : 'Gmail Sign in'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenEditor}
            className="px-3.5 sm:px-4 py-2 rounded-lg bg-[#c8f53b] text-black font-semibold text-sm hover:brightness-105 transition whitespace-nowrap shrink-0"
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
          <div className="border-t border-white/10 my-1 pt-2 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAccountModal('account');
              }}
              className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-white bg-white/5 hover:bg-white/10 flex items-center gap-2 min-h-[44px]"
            >
              <Cloud className="w-4 h-4 text-[#c8f53b]" />
              <span>{user ? `Gmail: ${user.email}` : 'Sign in / Create account with Gmail'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAccountModal('ai');
              }}
              className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-white bg-white/5 hover:bg-white/10 flex items-center gap-2 min-h-[44px]"
            >
              <KeyRound className="w-4 h-4 text-[#c8f53b]" />
              <span>AI Providers &amp; Keys ({aiProviderLabel})</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
