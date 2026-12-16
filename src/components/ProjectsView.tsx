import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Cloud, Film, Pause, Play, Trash2 } from 'lucide-react';
import { normalizeSinhalaText } from '../../shared/sinhalaNormalizer';
import { DEFAULT_SAMPLE_PROJECT_NAME } from '../constants/looks';
import { SITE_MEDIA } from '../constants/mediaAssets';
import { computeProjectDuration } from '../utils/captions';
import { resolveStoredMediaSlots } from '../utils/mediaSlots';
import { loadProjectMedia, type ProjectMediaPreview } from '../utils/projectMediaStore';
import { formatTime } from '../utils/sinhala';
import type { AppView, CapifyUser, Project } from '../types/capify';

interface ProjectsViewProps {
  projects: Project[];
  user: CapifyUser | null;
  mediaPreviews: Record<string, ProjectMediaPreview>;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onNavigate: (view: AppView) => void;
  onUploadMedia: (file: File) => void;
  onOpenGmailSignIn: () => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  user,
  mediaPreviews,
  onOpenProject,
  onDeleteProject,
  onNavigate,
  onUploadMedia,
  onOpenGmailSignIn,
}) => {
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewKind, setPreviewKind] = useState<'video' | 'audio'>('video');
  const activeUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  const toggleInlineMediaPreview = async (projectId: string) => {
    if (previewingId === projectId) {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
      setPreviewingId(null);
      setPreviewUrl(null);
      return;
    }

    const media = await loadProjectMedia(projectId);
    const slots = resolveStoredMediaSlots(media);
    const target = slots.video || slots.audio;
    if (!target?.blob) return;

    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    const nextUrl = URL.createObjectURL(target.blob);
    activeUrlRef.current = nextUrl;
    setPreviewKind(slots.video ? 'video' : 'audio');
    setPreviewUrl(nextUrl);
    setPreviewingId(projectId);
  };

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
            + New video / audio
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
          const media = mediaPreviews[p.id];
          const durSec = computeProjectDuration(p.lines, media?.durationSec || 0);
          const isPlayingPreview = previewingId === p.id && Boolean(previewUrl);
          const sampleCaptionText = p.lines[0]?.words
            .slice(0, 5)
            .map((w) => normalizeSinhalaText(w.text))
            .join(' ');
          const hasUploadedThumb = Boolean(media?.thumbnailDataUrl);
          const isAudioOnly = Boolean(media?.hasAudio && !media?.hasVideo);
          const badgeLabel = media
            ? media.hasVideo && media.hasAudio
              ? `Video + Audio · ${media.videoFileName || media.fileName}`
              : isAudioOnly
                ? `Audio only · ${media.audioFileName || media.fileName}`
                : `Saved video · ${media.fileName}`
            : null;

          return (
            <div
              key={p.id}
              data-testid={`project-card-${p.id}`}
              className="glass rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#c8f53b]/40 transition group"
            >
              {/* Video / Audio Thumbnail Preview */}
              <div className="relative aspect-video bg-zinc-950 border-b border-white/10 overflow-hidden">
                {isPlayingPreview && previewUrl && previewKind === 'video' ? (
                  <video
                    src={previewUrl}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : isPlayingPreview && previewUrl && previewKind === 'audio' ? (
                  <div
                    className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center"
                    style={{
                      background: `radial-gradient(circle at 50% 45%, ${p.style?.activeColor || '#c8f53b'}28, #09090b 75%)`,
                    }}
                  >
                    <audio src={previewUrl} autoPlay loop />
                    <AudioLines className="w-8 h-8 text-[#c8f53b] animate-pulse" />
                  </div>
                ) : hasUploadedThumb ? (
                  <img
                    src={media.thumbnailDataUrl}
                    alt={`${p.name} video preview`}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : isAudioOnly ? (
                  <div
                    className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center"
                    style={{
                      background: `radial-gradient(circle at 50% 35%, ${p.style?.activeColor || '#c8f53b'}24, #09090b 75%)`,
                    }}
                  >
                    <AudioLines className="w-8 h-8 text-[#c8f53b]/80" />
                    <span className="text-[11px] text-zinc-400">
                      Audio track ready · Add video in Editor
                    </span>
                  </div>
                ) : p.name === DEFAULT_SAMPLE_PROJECT_NAME ? (
                  <img
                    src={SITE_MEDIA.heroKitchen.webp}
                    alt={p.name}
                    loading="lazy"
                    className="w-full h-full object-cover opacity-85 transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center px-4 text-center"
                    style={{
                      background: `radial-gradient(circle at 50% 35%, ${p.style?.activeColor || '#c8f53b'}22, #09090b 75%)`,
                    }}
                  >
                    <Film className="w-8 h-8 text-zinc-700" />
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/20 pointer-events-none" />

                {/* Top row: Saved media badge + delete */}
                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                  {badgeLabel ? (
                    <span className="px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px] font-semibold text-[#c8f53b] truncate max-w-[75%]">
                      {badgeLabel}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-black/65 border border-white/10 text-[10px] font-mono text-zinc-300">
                      {p.aspectRatio}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    aria-label={`Delete project ${p.name}`}
                    className="p-1.5 rounded-lg bg-black/70 hover:bg-red-500/80 text-zinc-300 hover:text-white transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Inline Media Play/Pause Preview Toggle */}
                {media && (
                  <button
                    type="button"
                    onClick={() => void toggleInlineMediaPreview(p.id)}
                    aria-label={
                      isPlayingPreview
                        ? `Stop media preview for ${p.name}`
                        : `Play media preview for ${p.name}`
                    }
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/70 hover:bg-[#c8f53b] text-white hover:text-black border border-white/25 flex items-center justify-center transition shadow-lg"
                  >
                    {isPlayingPreview ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                )}

                {/* Bottom row: Caption snippet + Duration */}
                <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2 pointer-events-none">
                  <div className="min-w-0">
                    {sampleCaptionText && (
                      <p
                        className="text-xs font-bold sinhala-text truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                        style={{ color: p.style?.activeColor || '#c8f53b' }}
                      >
                        {sampleCaptionText}
                      </p>
                    )}
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-black/80 border border-white/15 font-mono text-[10px] text-white tabular-nums shrink-0">
                    {formatTime(durSec)}
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                <div>
                  <h2 className="text-base font-bold text-white truncate">{p.name}</h2>
                  <p className="text-xs font-mono text-zinc-400 mt-1">
                    {p.aspectRatio} · {p.lines.length} lines · {wordCount} words
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className="w-full py-2.5 rounded-xl bg-[#c8f53b] text-black font-bold text-sm hover:brightness-105 transition"
                >
                  Open in Editor
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
};
