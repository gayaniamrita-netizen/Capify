let sharedAudioCtx: AudioContext | null = null;
let musicInterval: number | null = null;
let musicStep = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (Ctor) {
      sharedAudioCtx = new Ctor();
    }
  }
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playSynthCue(
  type: 'none' | 'pop' | 'click' | 'whoosh',
  volume = 0.8,
  muted = false
) {
  if (!type || type === 'none' || muted) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type === 'pop' ? 'sine' : type === 'click' ? 'triangle' : 'sine';
    osc.frequency.value = type === 'pop' ? 520 : type === 'click' ? 880 : 340;
    gain.gain.setValueAtTime(0.08 * volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
    osc.start();
    osc.stop(ctx.currentTime + 0.085);
  } catch {
    // ignore audio policy restrictions
  }
}

export function startBackgroundMusicLoop(
  track: 'none' | 'lofi' | 'upbeat',
  volume = 0.8,
  muted = false
) {
  stopBackgroundMusicLoop();
  if (track === 'none' || muted) return;

  const notes =
    track === 'lofi'
      ? [220, 261.63, 293.66, 329.63]
      : [261.63, 329.63, 392.0, 523.25];
  const tempoMs = track === 'lofi' ? 650 : 380;

  musicInterval = window.setInterval(() => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = track === 'lofi' ? 'sine' : 'triangle';
      osc.frequency.value = notes[musicStep % notes.length];
      musicStep++;
      gain.gain.setValueAtTime(0.025 * volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.34);
    } catch {
      // ignore
    }
  }, tempoMs);
}

export function stopBackgroundMusicLoop() {
  if (musicInterval !== null) {
    clearInterval(musicInterval);
    musicInterval = null;
  }
}

export function speakWord(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /[\u0D80-\u0DFF]/.test(text) ? 'si-LK' : 'en-US';
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore
  }
}
