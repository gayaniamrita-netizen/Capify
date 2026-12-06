import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_PROVIDER_OPTIONS,
  buildProviderRequestHeaders,
  getProviderMeta,
} from '../utils/aiProviderConfig';
import { safeParseJsonResponse } from '../utils/api';
import type { AiProviderSettings, CapifyUser } from '../types/capify';

interface AccountAndAiModalProps {
  user: CapifyUser | null;
  authBusy: boolean;
  aiSettings: AiProviderSettings;
  initialSection?: 'account' | 'ai';
  signInPromptReason?: string | null;
  onSignInGmail: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveAiSettings: (next: AiProviderSettings) => void;
  onClearSavedKey: () => void;
  onClose: () => void;
  onToast: (msg: string, type?: 'info' | 'error') => void;
}

export const AccountAndAiModal: React.FC<AccountAndAiModalProps> = ({
  user,
  authBusy,
  aiSettings,
  initialSection = 'account',
  signInPromptReason = null,
  onSignInGmail,
  onSignOut,
  onSaveAiSettings,
  onClearSavedKey,
  onClose,
  onToast,
}) => {
  const [section, setSection] = useState<'account' | 'ai'>(initialSection);
  const [draft, setDraft] = useState<AiProviderSettings>(aiSettings);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const selectedMeta = getProviderMeta(draft.provider);

  const handleSelectProvider = (providerId: AiProviderSettings['provider']) => {
    const meta = getProviderMeta(providerId);
    setTestResult(null);
    setDraft((prev) => ({
      ...prev,
      provider: providerId,
      model: meta.defaultModel,
      apiKey: prev.provider === providerId ? prev.apiKey : '',
    }));
  };

  const handleTestProvider = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const resp = await fetch('/api/test-provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildProviderRequestHeaders(draft),
        },
        body: JSON.stringify({ provider: draft.provider, model: draft.model }),
      });
      const data = await safeParseJsonResponse<{ ok?: boolean; message?: string }>(
        resp
      );
      setTestResult({
        ok: Boolean(data.ok),
        message: data.message || 'Provider connected successfully.',
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveSettings = () => {
    if (selectedMeta.requiresKey && !draft.apiKey.trim()) {
      onToast(`Enter your ${selectedMeta.shortLabel} API key first`, 'error');
      return;
    }
    if (draft.provider === 'custom' && !draft.customBaseUrl.trim().startsWith('https://')) {
      onToast('Custom provider URL must start with https://', 'error');
      return;
    }
    onSaveAiSettings(draft);
    onToast(`Active AI provider set to ${selectedMeta.shortLabel}`);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gmail account and AI provider settings"
      className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col border border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold">Account &amp; Sinhala AI Providers</h2>
            <p className="text-xs text-zinc-400">
              Sign in with Gmail to sync projects and choose Gemini, OpenAI, Groq, or other AI keys.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings modal"
            className="p-2 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-2 p-1 rounded-full bg-black/60 border border-white/10">
            <button
              type="button"
              onClick={() => setSection('account')}
              className={`py-2 rounded-full text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                section === 'account'
                  ? 'bg-[#c8f53b] text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Gmail Account</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('ai')}
              className={`py-2 rounded-full text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                section === 'ai'
                  ? 'bg-[#c8f53b] text-black'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>AI Providers &amp; Keys</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {section === 'account' ? (
            <div className="space-y-4">
              {user ? (
                <div className="rounded-2xl bg-black/50 border border-[#c8f53b]/30 p-5 space-y-4">
                  <div className="flex items-center gap-3.5">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full border border-white/15 object-cover"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-[#c8f53b] text-black font-bold flex items-center justify-center text-lg">
                        {user.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white truncate">
                        {user.displayName}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        {user.email}
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-[#c8f53b]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Cloud project sync active</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={onSignOut}
                      className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-red-500/20 hover:text-red-300 text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign out</span>
                    </button>
                  </div>

                  <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 text-xs text-zinc-300 space-y-1">
                    <div className="font-semibold text-white">
                      Your account protects your privacy
                    </div>
                    <p className="text-zinc-400">
                      Caption projects and style looks sync securely under your Gmail account.
                      Any custom AI provider API keys stay strictly on this browser and are never uploaded to cloud storage.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-black/50 border border-white/10 p-6 text-center space-y-4">
                  {signInPromptReason && (
                    <div
                      data-testid="google-signin-required-banner"
                      className="rounded-xl bg-[#c8f53b]/15 border border-[#c8f53b]/40 px-4 py-2.5 text-xs font-semibold text-[#c8f53b]"
                    >
                      {signInPromptReason}
                    </div>
                  )}
                  <div className="w-12 h-12 rounded-2xl bg-[#c8f53b]/15 text-[#c8f53b] flex items-center justify-center mx-auto">
                    <Cloud className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-white">
                      Sign in with your Google account
                    </h3>
                    <p className="text-xs text-zinc-400 max-w-md mx-auto">
                      One tap signs you in with Google and keeps your Sinhala caption projects synced across desktop and mobile.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSignInGmail}
                    data-testid="gmail-signin-btn"
                    className="mx-auto px-5 py-3 rounded-full bg-white text-black font-bold text-sm hover:bg-zinc-200 transition inline-flex items-center gap-2.5 disabled:opacity-60"
                  >
                    {authBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                    )}
                    <span>Continue with Google</span>
                  </button>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSection('ai')}
                  className="text-xs font-semibold text-[#c8f53b] hover:underline flex items-center gap-1"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Configure AI Providers &amp; API Keys →</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {AI_PROVIDER_OPTIONS.map((opt) => {
                  const active = draft.provider === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectProvider(opt.id)}
                      className={`text-left p-3.5 rounded-2xl border transition ${
                        active
                          ? 'border-[#c8f53b] bg-[#c8f53b]/10'
                          : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-white">
                          {opt.name}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white/10 text-[#c8f53b]">
                          {opt.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        {opt.sinhalaNote}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-2xl bg-black/50 border border-white/10 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-white">
                    {selectedMeta.name} Configuration
                  </div>
                  {selectedMeta.keyHelpUrl && (
                    <a
                      href={selectedMeta.keyHelpUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-[#c8f53b] hover:underline inline-flex items-center gap-1"
                    >
                      <span>Get API Key</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Sinhala-capable Model
                    </label>
                    {draft.provider === 'custom' ? (
                      <input
                        type="text"
                        value={draft.model}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, model: e.target.value }))
                        }
                        placeholder="e.g. whisper-large-v3"
                        className="w-full rounded-xl bg-zinc-900 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#c8f53b]"
                      />
                    ) : (
                      <select
                        value={draft.model}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, model: e.target.value }))
                        }
                        className="w-full rounded-xl bg-zinc-900 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#c8f53b]"
                      >
                        {selectedMeta.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {draft.provider === 'custom' && (
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        OpenAI-Compatible Base URL (HTTPS)
                      </label>
                      <input
                        type="url"
                        value={draft.customBaseUrl}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            customBaseUrl: e.target.value,
                          }))
                        }
                        placeholder="https://api.together.xyz/v1"
                        className="w-full rounded-xl bg-zinc-900 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#c8f53b]"
                      />
                    </div>
                  )}
                </div>

                {selectedMeta.requiresKey && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] text-zinc-400">
                        Your {selectedMeta.shortLabel} API Key
                      </label>
                      {draft.apiKey && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraft((d) => ({ ...d, apiKey: '' }));
                            onClearSavedKey();
                            setTestResult(null);
                          }}
                          className="text-[11px] text-red-400 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Clear key</span>
                        </button>
                      )}
                    </div>
                    <div className="relative flex items-center">
                      <input
                        type={showKey ? 'text' : 'password'}
                        autoComplete="off"
                        value={draft.apiKey}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, apiKey: e.target.value }))
                        }
                        placeholder={selectedMeta.keyPlaceholder}
                        className="w-full rounded-xl bg-zinc-900 border border-white/10 pl-3 pr-10 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-[#c8f53b]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        aria-label={showKey ? 'Hide API key' : 'Show API key'}
                        className="absolute right-2.5 p-1 text-zinc-400 hover:text-white"
                      >
                        {showKey ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer text-[11px] text-zinc-300">
                      <input
                        type="checkbox"
                        checked={draft.rememberKeyOnDevice}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            rememberKeyOnDevice: e.target.checked,
                          }))
                        }
                        className="accent-[#c8f53b] w-3.5 h-3.5"
                      />
                      <span>
                        Save key on this browser only (never stored in cloud database)
                      </span>
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testing}
                    onClick={handleTestProvider}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {testing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#c8f53b]" />
                    )}
                    <span>Test provider</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveSettings}
                    className="px-5 py-2 rounded-full bg-[#c8f53b] text-black font-bold text-xs hover:brightness-105 transition"
                  >
                    Save AI Settings
                  </button>
                </div>

                {testResult && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs border ${
                      testResult.ok
                        ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                        : 'bg-red-950/50 border-red-500/40 text-red-200'
                    }`}
                  >
                    {testResult.message}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
