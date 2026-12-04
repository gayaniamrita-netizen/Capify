import React from 'react';
import { Cloud, Trash2 } from 'lucide-react';
import type { AppView, CapifyUser, Project } from '../types/capify';

interface ProjectsViewProps {
  projects: Project[];
  user: CapifyUser | null;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onNavigate: (view: AppView) => void;
  onUploadMedia: (file: File) => void;
  onOpenGmailSignIn: () => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  user,
  onOpenProject,
  onDeleteProject,
  onNavigate,
  onUploadMedia,
  onOpenGmailSignIn,
}) => {
  return (
    <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold">Your Projects</h1>
          <p className="text-zinc-400 text-sm mt-1">
            {user
              ? `Synced to Gmail (${user.email}) across desktop & mobile.`
              : 'Saved locally in your browser. Sign in with Gmail to sync across devices.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('live')}
            className="px-4 py-2 rounded-full glass hover:bg-white/10 text-sm font-medium"
          >
            + Live mic session
          </button>
          <button
            type="button"
            onClick={() => onNavigate('script')}
            className="px-4 py-2 rounded-full glass hover:bg-white/10 text-sm font-medium"
          >
            + From script / SRT
          </button>
          <label className="cursor-pointer px-4 py-2 rounded-full bg-[#c8f53b] text-black font-bold text-sm hover:brightness-105 transition">
            + New video project
            <input
              type="file"
              accept="video/*,audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadMedia(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {!user && (
        <div className="glass rounded-2xl p-4 mb-6 border border-[#c8f53b]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs sm:text-sm text-zinc-200">
            <Cloud className="w-5 h-5 text-[#c8f53b] shrink-0" />
            <span>
              Create a free account with your Gmail address to back up your Sinhala caption projects automatically.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenGmailSignIn}
            className="self-start sm:self-auto px-4 py-2 rounded-full bg-white text-black font-bold text-xs hover:bg-zinc-200 transition whitespace-nowrap"
          >
            Continue with Gmail
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {projects.map((p) => {
          const wordCount = p.lines.reduce((acc, l) => acc + l.words.length, 0);
          return (
            <div
              key={p.id}
              className="glass rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#c8f53b]/40 transition"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-zinc-400">
                    {p.aspectRatio} · {p.lines.length} lines · {wordCount} words
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    aria-label={`Delete project ${p.name}`}
                    className="p-1.5 rounded-lg hover:bg-red-500/20 text-zinc-400 hover:text-red-400 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <h2 className="text-lg font-bold text-white mt-3 truncate">{p.name}</h2>
              </div>
              <button
                type="button"
                onClick={() => onOpenProject(p.id)}
                className="w-full py-2.5 rounded-xl bg-[#c8f53b] text-black font-bold text-sm hover:brightness-105 transition"
              >
                Open in Editor
              </button>
            </div>
          );
        })}
      </div>
    </main>
  );
};
