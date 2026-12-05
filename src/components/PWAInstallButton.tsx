import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const CAPIFY_LOGO_URL = '/assets/aistudio/1796451029000_8e33c730.jpg';

interface PWAInstallButtonProps {
  variant?: 'header' | 'menu';
  onActionComplete?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onActionComplete,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    await install();
    onActionComplete?.();
  };

  if (isInstallable) {
    if (variant === 'menu') {
      return (
        <button
          type="button"
          onClick={handleInstallClick}
          data-testid="pwa-install-menu-btn"
          className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#c8f53b] bg-[#c8f53b]/10 border border-[#c8f53b]/30 hover:bg-[#c8f53b]/20 flex items-center gap-2 min-h-[44px]"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Install Capify App</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={handleInstallClick}
        data-testid="pwa-install-btn"
        title="Install Capify as an app"
        className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#c8f53b]/15 hover:bg-[#c8f53b]/25 border border-[#c8f53b]/35 text-xs font-semibold text-[#c8f53b] transition whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          data-testid={variant === 'menu' ? 'pwa-ios-menu-btn' : 'pwa-ios-btn'}
          className={
            variant === 'menu'
              ? 'text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#c8f53b] bg-[#c8f53b]/10 border border-[#c8f53b]/30 hover:bg-[#c8f53b]/20 flex items-center gap-2 min-h-[44px]'
              : 'hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#c8f53b]/15 hover:bg-[#c8f53b]/25 border border-[#c8f53b]/35 text-xs font-semibold text-[#c8f53b] transition whitespace-nowrap'
          }
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install app</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Capify on iPhone or iPad"
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div className="glass w-full max-w-sm rounded-2xl border border-white/15 p-6 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={CAPIFY_LOGO_URL}
                    alt="Capify app icon"
                    className="w-12 h-12 rounded-2xl object-cover border border-white/15 shadow-md shrink-0"
                  />
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Install Capify App
                    </h3>
                    <p className="text-xs text-zinc-400">iPhone &amp; iPad Safari</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-2.5 text-sm text-zinc-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#c8f53b]/20 text-[#c8f53b] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-white inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline text-[#c8f53b]" /></strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#c8f53b]/20 text-[#c8f53b] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-[#c8f53b] text-black font-bold text-xs hover:brightness-105 transition"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="pwa-offline-indicator"
      className="fixed bottom-20 lg:bottom-4 left-4 z-[115] flex items-center gap-2 rounded-xl bg-amber-500/95 text-black px-3.5 py-2 text-xs font-semibold shadow-xl border border-amber-300/60"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached editor &amp; local projects ready</span>
    </div>
  );
};
