import React, { useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';
import { HomeView } from './components/HomeView';
import { LiveTranscribeView } from './components/LiveTranscribeView';
import { LooksGalleryView } from './components/LooksGalleryView';
import { ProjectsView } from './components/ProjectsView';
import { LeaderboardView } from './components/LeaderboardView';
import { ScriptView } from './components/ScriptView';
import { EditorShell } from './components/EditorShell';
import { TranscribeModal } from './components/TranscribeModal';
import { CAPTION_LOOKS, createDefaultProject } from './constants/looks';
import type { AppView, CaptionLine, EditorMode, Project } from './types/capify';

interface ToastItem {
  id: number;
  msg: string;
  type: 'info' | 'error';
}

const STORAGE_KEY = 'capify_projects_v2';

export default function App() {
  const [projects, setProjects] = useState<Project[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [createDefaultProject('Gameza demo')];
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
  const [pendingFileToTranscribe, setPendingFileToTranscribe] =
    useState<File | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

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
  };

  const handleOpenSample = (mode: EditorMode = 'quick', lookId?: string) => {
    let sample = projects.find((p) => p.name === 'Gameza demo');
    if (!sample) {
      sample = createDefaultProject('Gameza demo');
      setProjects((prev) => [sample!, ...prev]);
    }
    if (lookId) {
      const l = CAPTION_LOOKS.find((x) => x.id === lookId);
      if (l) {
        sample = {
          ...sample,
          lookId: l.id,
          style: {
            ...sample.style,
            textColor: l.text,
            activeColor: l.active,
            bgColor: l.bg,
            bgEnabled: l.pill,
            glowEnabled: true,
            strokeWidth: l.stroke === 'none' ? 0 : 4,
          },
        };
        handleUpdateProject(sample);
      }
    }
    setCurrentProjectId(sample.id);
    setPendingVideoUrl(null);
    setEditorMode(mode);
    setView('editor');
  };

  const handleCreateFromLines = (
    lines: CaptionLine[],
    title: string,
    videoUrl?: string
  ) => {
    const proj = createDefaultProject(title, lines.length ? lines : undefined);
    setProjects((prev) => [proj, ...prev]);
    setCurrentProjectId(proj.id);
    setPendingVideoUrl(videoUrl || null);
    setEditorMode('quick');
    setView('editor');
    showToast(
      lines.length
        ? `Opened "${title}" with ${lines.length} timed lines`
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

  return (
    <div className="min-h-screen flex flex-col">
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
          onUpdateProject={handleUpdateProject}
          onExit={() => setView('home')}
          onOpenLive={() => setView('live')}
          onToast={showToast}
        />
      ) : (
        <>
          <Navbar
            currentView={view}
            onNavigate={(v) => {
              setView(v);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onScrollHowItWorks={handleScrollHowItWorks}
            onOpenEditor={() => handleOpenSample('quick')}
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
              onSendToEditor={(lines, title) => handleCreateFromLines(lines, title)}
              onUploadMedia={(file) => setPendingFileToTranscribe(file)}
              onToast={showToast}
            />
          )}

          {view === 'looks' && (
            <LooksGalleryView onSelectLook={handleOpenSample} />
          )}

          {view === 'projects' && (
            <ProjectsView
              projects={projects}
              onOpenProject={(id) => {
                setCurrentProjectId(id);
                setPendingVideoUrl(null);
                setEditorMode('quick');
                setView('editor');
              }}
              onDeleteProject={handleDeleteProject}
              onNavigate={setView}
              onUploadMedia={(file) => setPendingFileToTranscribe(file)}
            />
          )}

          {view === 'leaderboard' && <LeaderboardView />}

          {view === 'script' && (
            <ScriptView
              onGenerateProject={(lines, title, videoUrl) =>
                handleCreateFromLines(lines, title, videoUrl)
              }
              onToast={showToast}
            />
          )}

          <footer className="border-t border-white/10 py-10 mt-auto">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
              <div className="flex items-center gap-2">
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
                  onClick={() => setView('script')}
                  className="hover:text-white transition"
                >
                  Script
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
          onComplete={(lines, title, videoUrl) => {
            setPendingFileToTranscribe(null);
            handleCreateFromLines(lines, title, videoUrl);
          }}
          onClose={() => setPendingFileToTranscribe(null)}
        />
      )}
    </div>
  );
}
