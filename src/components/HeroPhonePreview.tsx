import React, { useEffect, useRef, useState } from 'react';
import { CircleDot, Dices, Flame, Sparkles, Type, Zap } from 'lucide-react';
import { SITE_MEDIA } from '../constants/mediaAssets';
import { drawHeroCookingScene, drawHeroProgressiveCaption } from '../utils/canvasRenderer';
import {
  HERO_LOOK_PRESETS,
  HERO_PREVIEW_DURATION_SEC,
  HERO_STRIP_WORDS,
  formatHeroClock,
  formatHeroRangeTime,
  getHeroPreviewState,
  type HeroLookId,
} from '../utils/heroPreviewTimeline';

const WAVE_BAR_HEIGHTS = [
  0.38, 0.56, 0.85, 0.62, 0.94, 0.72, 0.48, 0.88, 1.0,
  0.76, 0.52, 0.82, 0.64, 0.9, 0.58, 0.44, 0.7, 0.42,
];

function renderLookIcon(id: HeroLookId) {
  const cls = 'w-3.5 h-3.5 shrink-0';
  switch (id) {
    case 'lime-star-pop':
      return <Sparkles className={cls} />;
    case 'gradient-type-box':
      return <Type className={cls} />;
    case 'one-word-zoom':
      return <Zap className={cls} />;
    case 'hot-letter-type':
      return <Flame className={cls} />;
    case 'peach-word-pill':
      return <CircleDot className={cls} />;
  }
}

export const HeroPhonePreview: React.FC = () => {
  const [heroLookId, setHeroLookId] = useState<HeroLookId>('lime-star-pop');
  const [previewTime, setPreviewTime] = useState(2.45);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const lookIdRef = useRef<HeroLookId>(heroLookId);
  const simTimeRef = useRef<number>(2.45);

  lookIdRef.current = heroLookId;

  useEffect(() => {
    const img = new Image();
    img.decoding = 'async';
    img.onerror = () => {
      if (img.src && !img.src.endsWith(SITE_MEDIA.heroKitchen.fallback)) {
        img.src = SITE_MEDIA.heroKitchen.fallback;
      }
    };
    img.src = SITE_MEDIA.heroKitchen.webp;
    bgImageRef.current = img;

    let rafId = 0;
    let lastTs = performance.now();
    let lastReactPush = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      simTimeRef.current = (simTimeRef.current + dt) % HERO_PREVIEW_DURATION_SEC;
      const t = simTimeRef.current;
      const state = getHeroPreviewState(t);
      const activeLook =
        HERO_LOOK_PRESETS.find((l) => l.id === lookIdRef.current) ||
        HERO_LOOK_PRESETS[0];

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawHeroCookingScene(ctx, canvas.width, canvas.height, t, bgImageRef.current);
          drawHeroProgressiveCaption(ctx, canvas.width, canvas.height, state, activeLook);
        }
      }

      if (now - lastReactPush >= 50) {
        lastReactPush = now;
        setPreviewTime(t);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const state = getHeroPreviewState(previewTime);
  const activeBarCutoff = Math.max(
    1,
    Math.round(state.wordProgress * WAVE_BAR_HEIGHTS.length)
  );

  const cycleRandomLook = () => {
    const others = HERO_LOOK_PRESETS.filter((l) => l.id !== heroLookId);
    const pick = others[Math.floor(Math.random() * others.length)] || HERO_LOOK_PRESETS[0];
    setHeroLookId(pick.id);
  };

  return (
    <div className="lg:col-span-6 relative flex flex-col items-center pt-5 lg:pt-4">
      <div className="relative w-full max-w-[440px] lg:max-w-[520px] flex flex-col items-center">
        {/* Top tilted white callout badge matching reference video */}
        <div className="mb-3 lg:mb-0 lg:absolute lg:-top-5 lg:left-1/2 lg:-translate-x-1/2 z-30 pointer-events-none">
          <span className="inline-block -rotate-2 rounded-full bg-[#f5f5f5] text-black text-[11px] sm:text-xs font-extrabold px-3.5 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.65)] tracking-tight whitespace-nowrap">
            Every word timed
          </span>
        </div>

        {/* Left Floating Glass Card: Vertical Pick a Look list */}
        <div className="w-full mb-4 lg:mb-0 lg:absolute lg:-left-10 lg:top-8 lg:w-52 z-20 rounded-2xl bg-zinc-900/75 backdrop-blur-xl border border-white/15 p-3 shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] font-semibold text-zinc-300">Pick a look</span>
            <button
              type="button"
              onClick={cycleRandomLook}
              title="Random caption look"
              aria-label="Shuffle caption look"
              className="p-1 rounded-md text-zinc-400 hover:text-[#c8f53b] hover:bg-white/10 transition"
            >
              <Dices className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-col gap-0.5">
            {HERO_LOOK_PRESETS.map((look) => {
              const active = heroLookId === look.id;
              return (
                <button
                  key={look.id}
                  type="button"
                  data-testid={`hero-look-${look.id}`}
                  aria-pressed={active}
                  onClick={() => setHeroLookId(look.id)}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center gap-2 transition ${
                    active
                      ? 'bg-white/[0.08] text-[#c8f53b] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.04] font-medium'
                  }`}
                >
                  <span className={active ? 'text-[#c8f53b]' : 'text-zinc-400'}>
                    {renderLookIcon(look.id)}
                  </span>
                  <span className="truncate">{look.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 9:16 Phone Mockup */}
        <div className="relative w-[255px] sm:w-[276px] aspect-[9/16] rounded-[44px] border-[6px] border-zinc-800 bg-zinc-950 shadow-[0_28px_85px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col justify-between">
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
        </div>

        {/* Right Floating Glass Card: Active Word + Timestamp + Progressive Lime Waveform */}
        <div className="w-full mt-4 lg:mt-0 lg:absolute lg:-right-10 lg:top-24 lg:w-56 z-20 rounded-2xl bg-zinc-900/75 backdrop-blur-xl border border-white/15 p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
          <div
            data-testid="hero-active-word"
            className="sinhala-text font-bold text-xl sm:text-2xl text-white leading-tight truncate"
          >
            {state.activeWord.text}
          </div>
          <div className="font-mono tabular-nums text-[11px] text-zinc-300/85 mt-0.5">
            {formatHeroRangeTime(state.activeWord.start)} →{' '}
            {formatHeroRangeTime(state.activeWord.end)}
          </div>
          <div className="flex items-center gap-1 h-7 mt-3">
            {WAVE_BAR_HEIGHTS.map((hRatio, idx) => {
              const lit = idx < activeBarCutoff;
              const liveJitter =
                lit ? 0.85 + Math.abs(Math.sin(previewTime * 9 + idx * 0.7)) * 0.2 : 1;
              const finalPct = Math.min(100, Math.max(20, Math.round(hRatio * liveJitter * 100)));
              return (
                <div
                  key={idx}
                  className={`flex-1 rounded-full transition-colors duration-75 ${
                    lit ? 'bg-[#c8f53b]' : 'bg-white/20'
                  }`}
                  style={{ height: `${finalPct}%` }}
                />
              );
            })}
          </div>
        </div>

        {/* Bottom Floating Glass Card: Words Strip + Live Clock */}
        <div className="w-full mt-3 lg:mt-0 lg:absolute lg:-bottom-6 lg:left-1/2 lg:-translate-x-1/2 lg:w-[108%] z-20 rounded-2xl bg-zinc-900/80 backdrop-blur-xl border border-white/15 p-2.5 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
          <div className="flex items-center justify-between text-[11px] text-zinc-300 px-1 mb-1.5">
            <span className="font-medium text-zinc-300">Words</span>
            <span
              data-testid="hero-strip-clock"
              className="font-mono tabular-nums text-zinc-200"
            >
              {formatHeroClock(state.timeSec)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {HERO_STRIP_WORDS.map((w, i) => {
              const isLit = state.stripActiveWordText === w.text;
              return (
                <button
                  key={`${w.text}-${i}`}
                  type="button"
                  data-testid={`hero-strip-word-${i}`}
                  onClick={() => {
                    simTimeRef.current = w.start + 0.05;
                    setPreviewTime(simTimeRef.current);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs sinhala-text whitespace-nowrap transition shrink-0 ${
                    isLit
                      ? 'bg-[#c8f53b] text-black font-bold shadow-[0_0_12px_rgba(200,245,59,0.45)]'
                      : 'bg-white/[0.06] text-zinc-300 hover:bg-white/15'
                  }`}
                >
                  {w.text}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
