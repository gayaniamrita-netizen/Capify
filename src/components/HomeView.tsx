import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  FileText,
  Film,
  Keyboard,
  Lock,
  Mic,
  Play,
  SlidersHorizontal,
  Subtitles,
  Upload,
  Zap,
} from 'lucide-react';
import { CAPTION_LOOKS, FAQ_DATA, SAMPLE_LINES } from '../constants/looks';
import { drawCaptionLineOnCanvas, drawStylizedScene } from '../utils/canvasRenderer';
import type { AppView, EditorMode } from '../types/capify';

interface HomeViewProps {
  onNavigate: (view: AppView) => void;
  onOpenSample: (mode?: EditorMode, lookId?: string) => void;
  onUploadMedia: (file: File) => void;
}

const HERO_LOOK_IDS = [
  'lime-star-pop',
  'gradient-type-box',
  'cyan-rise',
  'hot-letter-type',
  'peach-word-pill',
];

const TIMING_WORDS = ['අද', 'අපි', 'අලුත්', 'recipe', 'එකක්', 'හදමු'];
const STRIP_WORDS = ['අද', 'අපි', 'අලුත්', 'recipe', 'එකක්', 'හදමු', 'ගෙදර', 'තියෙන'];

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onOpenSample,
  onUploadMedia,
}) => {
  const [heroLookId, setHeroLookId] = useState('lime-star-pop');
  const [timingDemo, setTimingDemo] = useState<'word' | 'line'>('word');
  const [activeTickIdx, setActiveTickIdx] = useState(1);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroLookRef = useRef(heroLookId);
  heroLookRef.current = heroLookId;

  useEffect(() => {
    let tick = 0;
    const timer = window.setInterval(() => {
      tick += 0.05;
      setActiveTickIdx(Math.floor(tick * 2) % TIMING_WORDS.length);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawStylizedScene(ctx, canvas.width, canvas.height, tick, true);
          const look =
            CAPTION_LOOKS.find((l) => l.id === heroLookRef.current) || CAPTION_LOOKS[0];
          const t = (tick % 3.2) + 1.8;
          drawCaptionLineOnCanvas(ctx, canvas.width, canvas.height, SAMPLE_LINES[1].words, t, {
            fontFamily: 'Noto Sans Sinhala',
            fontSize: 28,
            wordSpacing: 8,
            verticalPos: 70,
            textColor: look.text,
            activeColor: look.active,
            bgColor: look.bg,
            bgEnabled: look.pill,
            bgRadius: 10,
            glowEnabled: true,
            glowIntensity: 16,
            strokeWidth: 3,
            behindPerson: false,
            wordTiming: true,
            customText: '',
            customTextPos: 14,
            soundFx: 'none',
            musicTrack: 'none',
            tilt: look.tilt,
            anim: look.anim,
          });
        }
      }
    }, 50);

    return () => clearInterval(timer);
  }, []);

  return (
    <main className="flex-1">
      {/* Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-16 lg:pt-16 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* Left Column */}
          <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
            <p className="text-xs sm:text-sm font-medium text-[#c8f53b]">
              Real-time Sinhala &amp; English speech transcription · Desktop &amp; Mobile
            </p>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl tracking-tight leading-[1.08] text-balance">
              <span className="block sinhala-text font-bold text-white mb-1">
                ඔයාගේ කටහඬ සහ video එකට
              </span>
              <span className="font-medium text-zinc-200">real-time Sinhala captions,</span>
              <span className="font-extrabold text-[#c8f53b] block sm:inline"> on the beat</span>
            </h1>

            <p className="text-zinc-400 text-base sm:text-lg max-w-xl mx-auto lg:mx-0 leading-relaxed">
              Speak into your microphone for instant Sinhala transcription or drop in a video file.
              Capify transcribes every word, times it to the beat, lets you fix words with Singlish
              typing, and exports ready for TikTok, Reels, Shorts, or CapCut.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('live')}
                className="w-full sm:w-auto px-5 py-3 rounded-full bg-[#c8f53b] text-black font-bold text-sm hover:brightness-105 transition lime-glow flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap shrink-0"
              >
                <Mic className="w-4 h-4 shrink-0" />
                <span>Start Live Transcribe</span>
              </button>

              <label className="w-full sm:w-auto cursor-pointer px-5 py-3 rounded-full glass hover:bg-white/10 text-white font-semibold text-sm transition flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4 text-[#c8f53b] shrink-0" />
                <span>Upload media</span>
                <input
                  type="file"
                  accept="video/*,audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadMedia(file);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => onOpenSample('quick')}
                className="w-full sm:w-auto px-4 py-3 rounded-full border border-white/15 hover:bg-white/5 text-zinc-200 font-medium text-sm transition flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 text-[#c8f53b] shrink-0" />
                <span>Try sample</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-4 gap-y-2 text-xs text-zinc-400 pt-1">
              <span>Live Mic + File Transcription</span>
              <span aria-hidden="true">·</span>
              <span>iOS, Android &amp; Desktop</span>
              <span aria-hidden="true">·</span>
              <span>Singlish typing &amp; SRT export</span>
            </div>
          </div>

          {/* Right Column: Interactive Phone Mockup */}
          <div className="lg:col-span-6 relative flex flex-col items-center">
            <div className="relative w-full max-w-[440px] lg:max-w-[520px] flex flex-col items-center">
              {/* Pick a look widget */}
              <div className="w-full mb-4 lg:mb-0 lg:absolute lg:-left-10 lg:top-6 lg:w-44 z-20 glass rounded-2xl p-3 shadow-2xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-zinc-400">Pick a look</span>
                  <span className="text-[10px] text-[#c8f53b] font-mono">Preview</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {HERO_LOOK_IDS.map((id) => {
                    const l = CAPTION_LOOKS.find((x) => x.id === id);
                    if (!l) return null;
                    const active = heroLookId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setHeroLookId(id)}
                        className={`px-2 py-1 rounded-full text-[11px] font-medium transition ${
                          active
                            ? 'bg-[#c8f53b] text-black font-bold'
                            : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {l.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 9:16 Phone Mockup */}
              <div className="relative w-[250px] sm:w-[270px] aspect-[9/16] rounded-[42px] border-[6px] border-zinc-800 bg-zinc-950 shadow-[0_25px_70px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col justify-between">
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-24 h-5 bg-black rounded-full z-20 flex items-center justify-end px-2">
                  <div className="w-2 h-2 rounded-full bg-zinc-800" />
                </div>
                <canvas
                  ref={canvasRef}
                  data-testid="hero-preview-canvas"
                  width={360}
                  height={640}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-10 left-3 right-3 flex items-center justify-between gap-1 text-[10px] text-white/90 z-10 pointer-events-none">
                  <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur font-medium truncate">
                    @yourchannel
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur text-zinc-300 whitespace-nowrap">
                    New recipe · part 2
                  </span>
                </div>
              </div>

              {/* Word Timing + Waveform Card */}
              <div className="w-full mt-4 lg:mt-0 lg:absolute lg:-right-10 lg:top-24 lg:w-48 z-20 glass rounded-2xl p-3.5 shadow-2xl">
                <div className="flex items-center justify-between text-xs mb-1 gap-1">
                  <span className="sinhala-text font-bold text-base text-white">
                    {STRIP_WORDS[activeTickIdx % STRIP_WORDS.length]}
                  </span>
                  <span className="font-mono tabular-nums text-[10px] text-[#c8f53b]">
                    0:07.06 → 0:07.58
                  </span>
                </div>
                <div className="flex items-end gap-1 h-8 mt-2">
                  {[1, 0.8, 0.6, 0.4, 0.85, 1, 0.5, 0.8, 0.6, 0.4, 0.8, 1].map(
                    (hPct, idx) => (
                      <div
                        key={idx}
                        className={`wave-bar w-1.5 rounded-full ${
                          idx % 3 === 0 ? 'bg-zinc-600' : 'bg-[#c8f53b]'
                        }`}
                        style={{
                          height: `${Math.round(hPct * 100)}%`,
                          animationDelay: `${(idx * 0.08).toFixed(2)}s`,
                        }}
                      />
                    )
                  )}
                </div>
              </div>

              {/* Singlish Card */}
              <div className="hidden sm:block lg:absolute lg:-left-10 lg:bottom-24 lg:w-44 z-20 glass rounded-2xl p-3 shadow-2xl mt-3 lg:mt-0 w-full">
                <div className="text-[11px] text-zinc-400 mb-1">Singlish typing</div>
                <div className="flex items-center justify-between bg-black/50 rounded-xl px-3 py-2 border border-white/10">
                  <span className="font-mono text-xs text-zinc-300">niyamai</span>
                  <span className="text-zinc-500 text-xs">→</span>
                  <span className="sinhala-text text-sm font-bold text-[#c8f53b]">නියමයි</span>
                </div>
              </div>

              {/* Words Strip */}
              <div className="w-full mt-3 lg:mt-0 lg:absolute lg:-bottom-6 lg:left-1/2 lg:-translate-x-1/2 lg:w-[112%] z-20 glass rounded-2xl p-2.5 shadow-2xl">
                <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1 mb-1.5">
                  <span className="font-semibold text-zinc-200">Words</span>
                  <span className="font-mono tabular-nums text-[#c8f53b]">00:07.3</span>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {STRIP_WORDS.map((w, i) => (
                    <span
                      key={i}
                      className={`px-2.5 py-1 rounded-lg text-xs sinhala-text whitespace-nowrap transition ${
                        i === activeTickIdx % STRIP_WORDS.length
                          ? 'bg-[#c8f53b] text-black font-bold'
                          : 'bg-white/5 text-zinc-300'
                      }`}
                    >
                      {w}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Platforms & Stats */}
      <section className="border-y border-white/10 bg-black/40 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col lg:flex-row items-center justify-between gap-6">
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm text-zinc-300">
            <span className="text-zinc-500 font-medium mr-1">Ready for</span>
            <span>TikTok</span>
            <span aria-hidden="true">·</span>
            <span>Reels</span>
            <span aria-hidden="true">·</span>
            <span>Shorts</span>
            <span aria-hidden="true">·</span>
            <span>Facebook</span>
            <span aria-hidden="true">·</span>
            <span>CapCut</span>
          </div>
          <div className="grid grid-cols-3 gap-6 sm:gap-10 text-center tabular-nums">
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">634</div>
              <div className="text-xs text-zinc-400">creators</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-[#c8f53b]">315</div>
              <div className="text-xs text-zinc-400">videos exported</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white">128</div>
              <div className="text-xs text-zinc-400">hours spent editing</div>
            </div>
          </div>
        </div>
      </section>

      {/* Looks Marquee */}
      <section className="py-16 sm:py-24 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#c8f53b]">Looks</p>
            <h2 className="text-3xl sm:text-4xl font-bold mt-1">Caption looks that feel alive</h2>
            <p className="text-zinc-400 mt-2 max-w-xl text-sm sm:text-base">
              Every look is built for Sinhala letters first, so conjuncts and vowel signs never
              break. Tap any look to open it in the editor.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('looks')}
            className="self-start sm:self-auto px-4 py-2 rounded-full glass hover:bg-white/10 text-sm font-medium flex items-center gap-2 transition whitespace-nowrap"
          >
            <span>Browse all looks</span>
            <ArrowRight className="w-4 h-4 text-[#c8f53b]" />
          </button>
        </div>

        <div className="relative w-full overflow-hidden">
          <div className="marquee-track gap-4 px-4">
            {[...CAPTION_LOOKS.slice(0, 12), ...CAPTION_LOOKS.slice(0, 12)].map((l, idx) => (
              <button
                key={`${l.id}-${idx}`}
                type="button"
                onClick={() => onOpenSample('quick', l.id)}
                className="w-44 sm:w-52 shrink-0 rounded-2xl glass p-3 text-left hover:border-[#c8f53b]/50 transition group"
              >
                <div className="aspect-[9/14] rounded-xl bg-gradient-to-br from-zinc-900 via-zinc-950 to-black border border-white/10 flex flex-col items-center justify-center p-3 relative overflow-hidden">
                  <div
                    className="absolute inset-0 opacity-25"
                    style={{
                      background: `radial-gradient(circle at 50% 35%, ${l.active}, transparent 70%)`,
                    }}
                  />
                  <div
                    className="relative z-10 text-center sinhala-text font-extrabold text-lg leading-snug"
                    style={{ transform: `rotate(${l.tilt}deg)` }}
                  >
                    <span style={{ color: l.text }}>අද අපි </span>
                    <span
                      className="px-2 py-0.5 rounded-md inline-block"
                      style={{
                        color: l.active,
                        background: l.pill ? l.bg : 'transparent',
                        textShadow: `0 0 14px ${l.glow}`,
                      }}
                    >
                      අලුත්
                    </span>
                    <span className="block mt-0.5" style={{ color: l.text }}>
                      recipe එකක්
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white group-hover:text-[#c8f53b] transition truncate">
                    {l.name}
                  </span>
                  <span className="text-[11px] text-zinc-400 shrink-0">{l.category}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Exact Timing */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="glass rounded-3xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-xs font-semibold text-[#c8f53b]">Exact timing</p>
            <h2 className="text-3xl sm:text-4xl font-bold leading-tight">
              Captions that hit the beat, not just the sentence
            </h2>
            <p className="text-zinc-400 text-sm sm:text-base leading-relaxed">
              Most tools guess when a line starts. Capify measures every single word against the
              audio, so highlights land exactly when each word is spoken.
            </p>
            <ul className="space-y-2.5 text-sm text-zinc-300 pt-2">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#c8f53b] shrink-0" />
                <span>Start and end time for every word</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#c8f53b] shrink-0" />
                <span>Handles Sinhala and English mixed in one sentence</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#c8f53b] shrink-0" />
                <span>Real-time live microphone transcription for Desktop &amp; Mobile</span>
              </li>
            </ul>
          </div>
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2 p-1 rounded-full bg-black/50 border border-white/10 w-fit">
              <button
                type="button"
                onClick={() => setTimingDemo('word')}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                  timingDemo === 'word'
                    ? 'bg-[#c8f53b] text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Word timing
              </button>
              <button
                type="button"
                onClick={() => setTimingDemo('line')}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition ${
                  timingDemo === 'line'
                    ? 'bg-[#c8f53b] text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Line timing
              </button>
            </div>
            <div className="rounded-2xl bg-black/70 border border-white/10 p-6 min-h-[160px] flex flex-col justify-center items-center text-center gap-4">
              <div className="flex flex-wrap justify-center gap-2 text-xl sm:text-2xl font-bold sinhala-text">
                {TIMING_WORDS.map((w, i) =>
                  timingDemo === 'line' ? (
                    <span key={i} className="text-[#c8f53b]">
                      {w}
                    </span>
                  ) : (
                    <span
                      key={i}
                      className={`transition-all ${
                        i === activeTickIdx
                          ? 'text-black bg-[#c8f53b] px-2.5 py-0.5 rounded-lg scale-105'
                          : 'text-zinc-400'
                      }`}
                    >
                      {w}
                    </span>
                  )
                )}
              </div>
              <p className="text-xs text-zinc-400">
                {timingDemo === 'word'
                  ? "Each word lights up the moment it's said."
                  : 'Whole sentence appears at once and lingers.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Quick vs Studio */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="text-xs font-semibold text-[#c8f53b]">Two ways to edit</p>
          <h2 className="text-3xl sm:text-4xl font-bold mt-2">
            Quick when you&apos;re in a hurry. Studio when it matters.
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="glass rounded-3xl p-6 sm:p-8 flex flex-col justify-between hover:border-[#c8f53b]/40 transition">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-semibold text-[#c8f53b]">Quick · Most people</span>
                <Zap className="w-5 h-5 text-[#c8f53b]" />
              </div>
              <h3 className="text-xl font-bold mb-2">Done in a minute</h3>
              <p className="text-zinc-400 text-sm leading-relaxed">
                Your captions, video canvas, looks, and audio tools side by side. Click any word to
                fix it with Singlish typing, tap a look or press Surprise me, and export.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenSample('quick')}
              className="mt-6 w-full py-3 rounded-xl bg-white/10 hover:bg-[#c8f53b] hover:text-black font-semibold text-sm transition"
            >
              Open Quick Mode →
            </button>
          </div>

          <div className="glass rounded-3xl p-6 sm:p-8 flex flex-col justify-between hover:border-[#c8f53b]/40 transition">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-semibold text-white">Studio · Full control</span>
                <SlidersHorizontal className="w-5 h-5 text-[#c8f53b]" />
              </div>
              <h3 className="text-xl font-bold mb-2">Multi-track timeline</h3>
              <p className="text-zinc-400 text-sm leading-relaxed">
                A real timeline with lanes for video, waveform, lines, and words. Split, join,
                undo/redo, stack up to 5 translated caption layers, and fine-tune every word.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenSample('studio')}
              className="mt-6 w-full py-3 rounded-xl bg-white/10 hover:bg-[#c8f53b] hover:text-black font-semibold text-sm transition"
            >
              Open Studio Mode →
            </button>
          </div>
        </div>
      </section>

      {/* Bento */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="mb-8">
          <p className="text-xs font-semibold text-[#c8f53b]">Everything else</p>
          <h2 className="text-3xl sm:text-4xl font-bold mt-2">
            The small things that save you hours
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="glass rounded-3xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#c8f53b]/15 text-[#c8f53b] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold">Script to captions</h3>
            <p className="text-sm text-zinc-400">
              Already wrote a script, or have an SRT, VTT, or TXT file? Paste or import it and
              Capify times every word automatically.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('script')}
              className="text-xs font-semibold text-[#c8f53b] hover:underline"
            >
              Try Script to captions →
            </button>
          </div>

          <div className="glass rounded-3xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#c8f53b]/15 text-[#c8f53b] flex items-center justify-center">
              <Keyboard className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold">Singlish typing</h3>
            <p className="text-sm text-zinc-400">
              Fix a word by typing it the way you&apos;d text it. Type{' '}
              <code className="text-[#c8f53b]">niyamai</code> and pick{' '}
              <span className="sinhala-text text-white font-semibold">නියමයි</span>.
            </p>
          </div>

          <div className="glass rounded-3xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#c8f53b]/15 text-[#c8f53b] flex items-center justify-center">
              <Subtitles className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold">CapCut ready files</h3>
            <p className="text-sm text-zinc-400">
              Export Unicode SRT, legacy FM-Abhaya SRT for older CapCut setups, WebVTT, or plain
              text with global time offset.
            </p>
          </div>

          <div className="glass rounded-3xl p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#c8f53b]/15 text-[#c8f53b] flex items-center justify-center">
              <Film className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold">Export up to 4K</h3>
            <p className="text-sm text-zinc-400">
              Captions burned into video with green screen or blue screen chroma-key support, sound
              FX, and background music.
            </p>
          </div>

          <div className="glass rounded-3xl p-6 space-y-3 md:col-span-2">
            <div className="w-10 h-10 rounded-xl bg-[#c8f53b]/15 text-[#c8f53b] flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold">Built for Desktop &amp; Mobile Browsers</h3>
            <p className="text-sm text-zinc-400">
              Automatic 16kHz audio resampling ensures real-time Sinhala microphone transcription
              works across desktop browsers, iOS Safari, and Android Chrome, with a thumb-friendly
              mobile dock in the editor.
            </p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="mb-10">
          <p className="text-xs font-semibold text-[#c8f53b]">How it works</p>
          <h2 className="text-3xl sm:text-4xl font-bold mt-2">Three steps. About a minute.</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              n: '1',
              title: 'Speak live or upload media',
              desc: 'Use Live Transcribe with your mic in real time, drop in a video/audio file, or paste a script.',
            },
            {
              n: '2',
              title: 'Auto-timed Sinhala & English',
              desc: 'Capify writes Unicode Sinhala and mixed English words with start and end timestamps for every word.',
            },
            {
              n: '3',
              title: 'Pick a look, export',
              desc: 'Fix words with Singlish typing, choose one of 20 styles, add sound FX, and download video or SRT.',
            },
          ].map((step) => (
            <div key={step.n} className="glass rounded-3xl p-6 space-y-3">
              <div className="w-9 h-9 rounded-full bg-[#c8f53b] text-black font-extrabold flex items-center justify-center">
                {step.n}
              </div>
              <h3 className="text-lg font-bold">{step.title}</h3>
              <p className="text-sm text-zinc-400">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="text-center mb-10">
          <p className="text-xs font-semibold text-[#c8f53b]">Questions</p>
          <h2 className="text-3xl sm:text-4xl font-bold mt-2">Good to know</h2>
        </div>
        <div className="space-y-3">
          {FAQ_DATA.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={idx} className="glass rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-white/5 transition"
                >
                  <span className="font-semibold text-sm sm:text-base text-white">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-400 transition-transform shrink-0 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-zinc-400 leading-relaxed">{item.a}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="glass rounded-3xl p-8 sm:p-14 border border-[#c8f53b]/25">
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
            Your next video, <span className="text-[#c8f53b]">captioned properly</span>
          </h2>
          <p className="text-zinc-400 mt-4 max-w-lg mx-auto text-sm sm:text-base">
            Speak Sinhala live or drop in your clip and watch every word land in seconds.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="px-7 py-3.5 rounded-full bg-[#c8f53b] text-black font-bold text-sm sm:text-base hover:brightness-105 transition lime-glow"
            >
              Start Live Transcribe
            </button>
            <button
              type="button"
              onClick={() => onOpenSample('quick')}
              className="px-7 py-3.5 rounded-full glass hover:bg-white/10 text-white font-semibold text-sm sm:text-base transition"
            >
              Try the sample
            </button>
          </div>
        </div>
      </section>
    </main>
  );
};
