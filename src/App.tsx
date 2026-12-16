import React, { useEffect, useRef, useState } from 'react';
import { Navbar } from './components/Navbar';
import { HomeView } from './components/HomeView';
import { LiveTranscribeView } from './components/LiveTranscribeView';
import { LooksGalleryView } from './components/LooksGalleryView';
import { ProjectsView } from './components/ProjectsView';
import { LeaderboardView } from './components/LeaderboardView';
import { ScriptView } from './components/ScriptView';
import { EditorShell } from './components/EditorShell';
import { TranscribeModal } from './components/TranscribeModal';
import { AccountAndAiModal } from './components/AccountAndAiModal';
import { CAPIFY_LOGO_URL, OfflineIndicator } from './components/PWAInstallButton';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  CAPTION_LOOKS,
  DEFAULT_SAMPLE_PROJECT_NAME,
  applyLookToProjectStyle,
  createDefaultProject,
} from './constants/looks';
import {
  linesNeedSinhalaNormalization,
  normalizeCaptionLines,
} from './utils/captions';
import { loadSavedCustomStyles } from './utils/captionStyleSchema';
import { detectCyanRiseEmphasis } from './utils/cyanRiseEngine';
import {
  clearSavedAiKeyFromDevice,
  getProviderMeta,
  loadSavedAiSettings,
  saveAiSettingsToDevice,
} from './utils/aiProviderConfig';
import { isAudioMimeOrName } from './utils/mediaSlots';
import {
  deleteProjectMedia,
  listProjectMediaPreviews,
  removeProjectMediaSlot,
  saveProjectMedia,
  type ProjectMediaPreview,
} from './utils/projectMediaStore';
import {
  deleteProjectFromCloud,
  ensureUserAccountDocs,
  saveProjectToCloud,
  saveUserProviderPreference,
  signInWithGmail,
  signOutGmail,
  subscribeAuthState,
  subscribeUserCloudProjects,
} from './firebase';
import type {
  AiProviderSettings,
  AppView,
  CapifyUser,
  CaptionLine,
  EditorMode,
  Project,
} from './types/capify';

interface ToastItem {
  id: number;
  msg: string;
  type: 'info' | 'error';
}

const STORAGE_KEY = 'capify_projects_v2';

const sanitizeProjectSinhala = (proj: Project): Project => {
  if (!proj) return proj;
  const normalizedName =
    typeof proj.name === 'string' && proj.name.trim().toLowerCase() === 'gameza demo'
      ? DEFAULT_SAMPLE_PROJECT_NAME
      : proj.name;
  const namedProj = normalizedName !== proj.name ? { ...proj, name: normalizedName } : proj;

  if (!Array.isArray(namedProj.lines) || !linesNeedSinhalaNormalization(namedProj.lines)) {
    return namedProj;
  }
  const cleanedLines = normalizeCaptionLines(namedProj.lines);
  const layers = Array.isArray(namedProj.layers)
    ? namedProj.layers.map((lay, idx) =>
        idx === 0
          ? { ...lay, lines: cleanedLines }
          : linesNeedSinhalaNormalization(lay.lines || [])
            ? { ...lay, lines: normalizeCaptionLines(lay.lines) }
            : lay
      )
    : namedProj.layers;
  return { ...namedProj, lines: cleanedLines, layers };
};

function CapifyAppContent() {
  const [projects, setProjects] = useState<Project[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(sanitizeProjectSinhala);
        }
      }
    } catch {
      // ignore storage errors
    }
    return [createDefaultProject(DEFAULT_SAMPLE_PROJECT_NAME)];
  });

  const [currentProjectId, setCurrentProjectId] = useState<string>(
    () => projects[0]?.id || ''
  );
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'live' : 'home';
  });
  const [editorMode, setEditorMode] = useState<EditorMode>('quick');
  const [pendingVideoUrl, setPendingVideoUrl] = useState<string | null>(null);
  const [pendingAudioUrl, setPendingAudioUrl] = useState<string | null>(null);
  const [pendingFileToTranscribe, setPendingFileToTranscribe] =
    useState<File | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [user, setUser] = useState<CapifyUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiProviderSettings>(() =>
    loadSavedAiSettings()
  );
  const [accountModalSection, setAccountModalSection] = useState<
    'account' | 'ai' | null
  >(null);
  const [signInPromptReason, setSignInPromptReason] = useState<string | null>(null);
  const [mediaPreviews, setMediaPreviews] = useState<
    Record<string, ProjectMediaPreview>
  >({});

  const userRef = useRef<CapifyUser | null>(null);
  userRef.current = user;
  const aiSettingsRef = useRef<AiProviderSettings>(aiSettings);
  aiSettingsRef.current = aiSettings;
  const pendingPostAuthActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    void listProjectMediaPreviews().then((previews) => {
      setMediaPreviews(previews);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // ignore storage quota errors
    }
  }, [projects]);

  const showToast = (msg: string, type: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  };

  useEffect(() => {
    let unsubCloud: (() => void) | null = null;
    const unsubAuth = subscribeAuthState((fbUser) => {
      setUser(fbUser);
      if (unsubCloud) {
        unsubCloud();
        unsubCloud = null;
      }
      if (!fbUser) return;

      if (pendingPostAuthActionRef.current) {
        const nextAction = pendingPostAuthActionRef.current;
        pendingPostAuthActionRef.current = null;
        setSignInPromptReason(null);
        setAccountModalSection(null);
        nextAction();
      }

      void (async () => {
        try {
          const prefs = await ensureUserAccountDocs(
            fbUser,
            aiSettingsRef.current.provider,
            aiSettingsRef.current.model
          );
          if (
            prefs?.preferredProvider &&
            aiSettingsRef.current.provider === 'capify-gemini' &&
            prefs.preferredProvider !== 'capify-gemini'
          ) {
            const meta = getProviderMeta(prefs.preferredProvider);
            const nextSettings: AiProviderSettings = {
              ...aiSettingsRef.current,
              provider: meta.id,
              model: prefs.preferredModel || meta.defaultModel,
            };
            setAiSettings(nextSettings);
            saveAiSettingsToDevice(nextSettings);
          }

          unsubCloud = subscribeUserCloudProjects(
            fbUser.uid,
            (cloudProjects) => {
              if (cloudProjects.length > 0) {
                setProjects((prev) => {
                  const map = new Map<string, Project>();
                  cloudProjects.forEach((p) => map.set(p.id, sanitizeProjectSinhala(p)));
                  prev.forEach((p) => {
                    if (!map.has(p.id)) map.set(p.id, sanitizeProjectSinhala(p));
                  });
                  return Array.from(map.values()).sort((a, b) =>
                    b.updatedAt.localeCompare(a.updatedAt)
                  );
                });
              }
            },
            (err) => {
              showToast(`Cloud sync error: ${err.message.slice(0, 90)}`, 'error');
            }
          );
        } catch (err) {
          showToast(
            err instanceof Error ? err.message.slice(0, 100) : 'Account sync failed',
            'error'
          );
        }
      })();
    });

    return () => {
      unsubAuth();
      unsubCloud?.();
    };
  }, []);

  const handleSignInGmail = async () => {
    setAuthBusy(true);
    try {
      const signedIn = await signInWithGmail();
      userRef.current = signedIn;
      showToast(`Signed in as ${signedIn.email}`);
      if (pendingPostAuthActionRef.current) {
        const nextAction = pendingPostAuthActionRef.current;
        pendingPostAuthActionRef.current = null;
        setSignInPromptReason(null);
        setAccountModalSection(null);
        nextAction();
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Google sign-in cancelled or failed',
        'error'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutGmail();
      showToast('Signed out of Gmail account');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-out failed', 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveAiSettings = (next: AiProviderSettings) => {
    setAiSettings(next);
    saveAiSettingsToDevice(next);
    if (userRef.current) {
      void saveUserProviderPreference(userRef.current.uid, next.provider, next.model).catch(
        () => {}
      );
    }
  };

  const handleClearSavedKey = () => {
    clearSavedAiKeyFromDevice();
    setAiSettings((prev) => ({ ...prev, apiKey: '' }));
  };

  const currentProject =
    projects.find((p) => p.id === currentProjectId) || projects[0];

  const handleUpdateProject = (updated: Project) => {
    const stamped = { ...updated, updatedAt: new Date().toISOString() };
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === stamped.id);
      return exists
        ? prev.map((p) => (p.id === stamped.id ? stamped : p))
        : [stamped, ...prev];
    });
    if (userRef.current) {
      void saveProjectToCloud(userRef.current.uid, stamped).catch(() => {});
    }
  };

  const requireGoogleForEditor = (
    action: () => void,
    reason = 'Sign in with your Google account to open the editor.'
  ) => {
    if (userRef.current) {
      action();
      return;
    }
    pendingPostAuthActionRef.current = action;
    setSignInPromptReason(reason);
    setAccountModalSection('account');
  };

  const persistMediaForProject = async (
    projectId: string,
    file: File,
    slot: 'video' | 'audio' | 'auto' = 'auto'
  ) => {
    const preview = await saveProjectMedia(projectId, file, { slot });
    if (preview) {
      setMediaPreviews((prev) => ({ ...prev, [projectId]: preview }));
    }
  };

  const removeMediaSlotForProject = async (
    projectId: string,
    slot: 'video' | 'audio'
  ) => {
    const preview = await removeProjectMediaSlot(projectId, slot);
    setMediaPreviews((prev) => {
      const next = { ...prev };
      if (preview) {
        next[projectId] = preview;
      } else {
        delete next[projectId];
      }
      return next;
    });
  };

  const handleOpenSample = (mode: EditorMode = 'quick', lookId?: string) => {
    let sample = projects.find((p) => p.name === DEFAULT_SAMPLE_PROJECT_NAME);
    if (!sample) {
      sample = createDefaultProject(DEFAULT_SAMPLE_PROJECT_NAME);
      setProjects((prev) => [sample!, ...prev]);
    }
    if (lookId) {
      const savedCustom = loadSavedCustomStyles();
      const allAvailableLooks = [
        ...savedCustom,
        ...(sample.savedCustomLooks || []),
        ...CAPTION_LOOKS,
      ];
      const l = allAvailableLooks.find((x) => x.id === lookId);
      if (l) {
        const nextStyle = applyLookToProjectStyle(l, sample.style);
        const nextLines =
          l.id === 'cyan-rise'
            ? detectCyanRiseEmphasis(
                sample.lines,
                nextStyle.cyanRiseSensitivity ?? 'balanced'
              )
            : sample.lines;
        const nextLayers = [...(sample.layers || [])];
        if (nextLayers[0]) {
          nextLayers[0] = { ...nextLayers[0], lines: nextLines };
        }
        sample = {
          ...sample,
          lookId: l.id,
          style: nextStyle,
          lines: nextLines,
          layers: nextLayers,
          lineOverrides: {},
          wordOverrides: {},
          savedCustomLooks: savedCustom.length ? savedCustom : sample.savedCustomLooks,
        };
        handleUpdateProject(sample);
      }
    }
    setCurrentProjectId(sample.id);
    setPendingVideoUrl(null);
    setPendingAudioUrl(null);
    setEditorMode(mode);
    setView('editor');
  };

  const handleCreateFromLines = (
    lines: CaptionLine[],
    title: string,
    mediaUrl?: string,
    mediaFile?: File
  ) => {
    const proj = createDefaultProject(title, lines.length ? lines : undefined);
    setProjects((prev) => [proj, ...prev]);
    if (userRef.current) {
      void saveProjectToCloud(userRef.current.uid, proj).catch(() => {});
    }
    const isAudioOnly = mediaFile
      ? isAudioMimeOrName(mediaFile.type, mediaFile.name)
      : false;
    if (mediaFile) {
      void persistMediaForProject(
        proj.id,
        mediaFile,
        isAudioOnly ? 'audio' : 'video'
      );
    }
    setCurrentProjectId(proj.id);
    setPendingVideoUrl(!isAudioOnly ? mediaUrl || null : null);
    setPendingAudioUrl(isAudioOnly ? mediaUrl || null : null);
    setEditorMode('quick');
    setView('editor');
    showToast(
      lines.length
        ? isAudioOnly
          ? `Opened "${title}" (${lines.length} lines · audio track)`
          : `Opened "${title}" with ${lines.length} timed lines`
        : `Opened "${title}" in editor`
    );
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) {
      showToast('Keep at least one project', 'error');
      return;
    }
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    if (currentProjectId === id) {
      setCurrentProjectId(remaining[0].id);
    }
    void deleteProjectMedia(id);
    setMediaPreviews((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (userRef.current) {
      void deleteProjectFromCloud(userRef.current.uid, id).catch(() => {});
    }
    showToast('Project deleted');
  };

  const handleScrollHowItWorks = () => {
    setView('home');
    window.setTimeout(() => {
      document
        .getElementById('how-it-works')
        ?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const activeAiMeta = getProviderMeta(aiSettings.provider);

  return (
    <div className="min-h-screen flex flex-col">
      <OfflineIndicator />
      {/* Toasts */}
      <div className="fixed bottom-20 lg:bottom-6 right-4 z-[120] flex flex-col gap-2 pointer-events-none max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto glass rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white shadow-xl flex items-center gap-2 ${
              t.type === 'error' ? 'border-red-500/40' : 'border-[#c8f53b]/40'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                t.type === 'error' ? 'bg-red-400' : 'bg-[#c8f53b]'
              }`}
            />
            <span>{t.msg}</span>
          </div>
        ))}
      </div>

      {view === 'editor' && currentProject ? (
        <EditorShell
          project={currentProject}
          initialMode={editorMode}
          initialVideoUrl={pendingVideoUrl}
          initialAudioUrl={pendingAudioUrl}
          mediaPreview={mediaPreviews[currentProject.id]}
          aiSettings={aiSettings}
          onUpdateAiSettings={handleSaveAiSettings}
          onOpenAiSettings={() => setAccountModalSection('ai')}
          onUpdateProject={handleUpdateProject}
          onMediaAttached={persistMediaForProject}
          onMediaSlotRemoved={removeMediaSlotForProject}
          onExit={() => setView('home')}
          onOpenLive={() => setView('live')}
          onToast={showToast}
        />
      ) : (
        <>
          <Navbar
            currentView={view}
            user={user}
            aiProviderLabel={activeAiMeta.shortLabel}
            onNavigate={(v) => {
              setView(v);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onScrollHowItWorks={handleScrollHowItWorks}
            onOpenEditor={() =>
              requireGoogleForEditor(() => handleOpenSample('quick'))
            }
            onOpenAccountModal={(sec) => {
              setSignInPromptReason(null);
              pendingPostAuthActionRef.current = null;
              setAccountModalSection(sec);
            }}
          />

          {view === 'home' && (
            <HomeView
              onNavigate={(v) => {
                setView(v);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenSample={handleOpenSample}
              onUploadMedia={(file) => setPendingFileToTranscribe(file)}
            />
          )}

          {view === 'live' && (
            <LiveTranscribeView
              aiSettings={aiSettings}
              onOpenAiSettings={() => setAccountModalSection('ai')}
              onSendToEditor={(lines, title) => handleCreateFromLines(lines, title)}
              onUploadMedia={(file) => setPendingFileToTranscribe(file)}
              onToast={showToast}
            />
          )}

          {view === 'looks' && (
            <LooksGalleryView onSelectLook={handleOpenSample} onToast={showToast} />
          )}

          {view === 'projects' && (
            <ProjectsView
              projects={projects}
              user={user}
              mediaPreviews={mediaPreviews}
              onOpenProject={(id) =>
                requireGoogleForEditor(() => {
                  setCurrentProjectId(id);
                  setPendingVideoUrl(null);
                  setPendingAudioUrl(null);
                  setEditorMode('quick');
                  setView('editor');
                })
              }
              onDeleteProject={handleDeleteProject}
              onNavigate={setView}
              onUploadMedia={(file) => setPendingFileToTranscribe(file)}
              onOpenGmailSignIn={() => {
                setSignInPromptReason(null);
                pendingPostAuthActionRef.current = null;
                setAccountModalSection('account');
              }}
            />
          )}

          {view === 'leaderboard' && <LeaderboardView />}

          {view === 'script' && (
            <ScriptView
              onGenerateProject={(lines, title, videoUrl, mediaFile) =>
                handleCreateFromLines(lines, title, videoUrl, mediaFile)
              }
              onToast={showToast}
            />
          )}

          <footer className="border-t border-white/10 py-10 mt-auto">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
              <div className="flex items-center gap-2.5">
                <img
                  src={CAPIFY_LOGO_URL}
                  alt="Capify logo"
                  width={24}
                  height={24}
                  className="w-6 h-6 rounded-md object-cover border border-white/15 shrink-0"
                />
                <span className="font-bold text-white">Capify</span>
                <span aria-hidden="true">·</span>
                <span>
                  Real-time Sinhala &amp; English captions for Desktop &amp; Mobile.
                </span>
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setView('live')}
                  className="hover:text-white transition"
                >
                  Live Transcribe
                </button>
                <button
                  type="button"
                  onClick={() => setView('looks')}
                  className="hover:text-white transition"
                >
                  Looks
                </button>
                <button
                  type="button"
                  onClick={() => setView('projects')}
                  className="hover:text-white transition"
                >
                  Projects
                </button>
                <button
                  type="button"
                  onClick={() => setAccountModalSection('ai')}
                  className="hover:text-white transition"
                >
                  AI Providers
                </button>
                <span>© 2026 Capify</span>
              </div>
            </div>
          </footer>
        </>
      )}

      {pendingFileToTranscribe && (
        <TranscribeModal
          file={pendingFileToTranscribe}
          aiSettings={aiSettings}
          onOpenAiSettings={() => setAccountModalSection('ai')}
          onComplete={(lines, title, videoUrl, mediaFile) => {
            setPendingFileToTranscribe(null);
            handleCreateFromLines(lines, title, videoUrl, mediaFile);
          }}
          onClose={() => setPendingFileToTranscribe(null)}
        />
      )}

      {accountModalSection && (
        <AccountAndAiModal
          user={user}
          authBusy={authBusy}
          aiSettings={aiSettings}
          initialSection={accountModalSection}
          signInPromptReason={signInPromptReason}
          onSignInGmail={handleSignInGmail}
          onSignOut={handleSignOut}
          onSaveAiSettings={handleSaveAiSettings}
          onClearSavedKey={handleClearSavedKey}
          onClose={() => {
            setAccountModalSection(null);
            setSignInPromptReason(null);
            pendingPostAuthActionRef.current = null;
          }}
          onToast={showToast}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CapifyAppContent />
    </ErrorBoundary>
  );
}
