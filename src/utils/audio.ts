let audioCtx: AudioContext | null = null;
let isMuted = false;

export function getMuted(): boolean {
  return isMuted;
}

export function setMuted(muted: boolean): void {
  isMuted = muted;
}

export function initAudio(): void {
  if (typeof window === 'undefined') return;
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}

export function playTone(
  freq = 440,
  duration = 0.08,
  type: OscillatorType = 'sine',
  volume = 0.06
): void {
  if (isMuted) return;
  initAudio();
  if (!audioCtx || audioCtx.state !== 'running') return;
  const safeFreq = Number.isFinite(freq) ? Math.max(20, Math.min(20000, freq)) : 440;
  const safeDuration = Number.isFinite(duration) ? Math.max(0.02, Math.min(2, duration)) : 0.08;
  const safeVolume = Number.isFinite(volume) ? Math.max(0.002, Math.min(0.4, volume)) : 0.06;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const now = audioCtx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(safeFreq, now);
    gain.gain.setValueAtTime(safeVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + safeDuration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore disconnect errors on already torn down nodes
      }
    };
    osc.start(now);
    osc.stop(now + safeDuration);
  } catch {
    // Ignore audio context errors in restricted environments
  }
}
