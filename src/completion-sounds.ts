// Lightweight synthesized celebration sounds. No audio assets or APIs.
export type CompletionSound =
  | 'warm-rise'
  | 'cozy-chord'
  | 'wooden-double'
  | 'gentle-bloom'
  | 'none';
export const COMPLETION_SOUNDS: { id: CompletionSound; label: string; description: string }[] = [
  { id: 'warm-rise', label: 'Warm rise', description: 'Two warm notes, a tiny victory' },
  { id: 'cozy-chord', label: 'Cozy chord', description: 'Soft, mellow notes together' },
  { id: 'wooden-double', label: 'Wooden double', description: 'Two gentle, rounded knocks' },
  { id: 'gentle-bloom', label: 'Gentle bloom', description: 'A calm little swell' },
  { id: 'none', label: 'No completion sound', description: 'Keep the confetti, skip the audio' },
];
type Note = {
  start: number;
  duration: number;
  from: number;
  to: number;
  gain: number;
  wave: OscillatorType;
};
const melodies: Record<Exclude<CompletionSound, 'none'>, Note[]> = {
  'warm-rise': [
    { start: 0, duration: 0.27, from: 310, to: 307, gain: 0.37, wave: 'sine' },
    { start: 0.12, duration: 0.32, from: 391, to: 385, gain: 0.38, wave: 'sine' },
  ],
  'cozy-chord': [
    { start: 0, duration: 0.4, from: 220, to: 216, gain: 0.26, wave: 'sine' },
    { start: 0.02, duration: 0.4, from: 277, to: 273, gain: 0.26, wave: 'sine' },
    { start: 0.04, duration: 0.42, from: 330, to: 323, gain: 0.21, wave: 'sine' },
  ],
  'wooden-double': [
    { start: 0, duration: 0.12, from: 225, to: 185, gain: 0.47, wave: 'sine' },
    { start: 0, duration: 0.08, from: 340, to: 282, gain: 0.13, wave: 'triangle' },
    { start: 0.16, duration: 0.14, from: 275, to: 217, gain: 0.49, wave: 'sine' },
    { start: 0.16, duration: 0.075, from: 410, to: 331, gain: 0.13, wave: 'triangle' },
  ],
  'gentle-bloom': [
    { start: 0, duration: 0.48, from: 260, to: 265, gain: 0.31, wave: 'sine' },
    { start: 0.08, duration: 0.44, from: 326, to: 329, gain: 0.32, wave: 'sine' },
    { start: 0.15, duration: 0.42, from: 391, to: 392, gain: 0.2, wave: 'sine' },
  ],
};
export function playCompletionSound(
  context: AudioContext,
  selection: CompletionSound,
  volume: number,
): void {
  if (selection === 'none') return;
  const amount = Math.max(0, Math.min(1, (Number.isFinite(volume) ? volume : 60) / 100));
  if (amount === 0) return;
  const notes = melodies[selection] ?? melodies['warm-rise'];
  const now = context.currentTime;
  for (const note of notes) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    const from = now + note.start,
      to = from + note.duration;
    osc.type = note.wave;
    osc.frequency.setValueAtTime(note.from, from);
    osc.frequency.exponentialRampToValueAtTime(note.to, to);
    gain.gain.setValueAtTime(0.00001, from);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.00002, note.gain * amount), from + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.00001, to);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(from);
    osc.stop(to + 0.015);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
}

// Pip uses Whimble's default completion melody at full volume (rather than 60%).
let completionAudio: AudioContext | null = null;
export function prepareCompletionAudio(): Promise<AudioContext | null> {
  // Unlock in the original button gesture, before awaiting the server.
  try {
    const AudioCtor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return Promise.resolve(null);
    if (!completionAudio || completionAudio.state === 'closed') completionAudio = new AudioCtor();
    const context = completionAudio;
    if (context.state === 'running') return Promise.resolve(context);
    return context.resume().then(
      () => context,
      () => null,
    );
  } catch {
    return Promise.resolve(null);
  }
}
export function playPipCompletionSound(prepared: Promise<AudioContext | null>): void {
  void prepared
    .then((context) => {
      if (context?.state === 'running') playCompletionSound(context, 'warm-rise', 100);
    })
    .catch(() => {});
}

// Bubbly rising "boing-boing-ding" for tapping the child's reward and progress bars.
export function playBarSound(amount: number): void {
  if (amount <= 0) return;
  void prepareCompletionAudio().then((context) => {
    if (context?.state !== 'running') return;
    const now = context.currentTime;
    [
      [0, 260, 520],
      [0.12, 330, 660],
      [0.24, 523, 1046],
    ].forEach(([start, from, to]) => {
      const osc = context.createOscillator(),
        gain = context.createGain();
      const begin = now + start,
        end = begin + 0.16;
      osc.frequency.setValueAtTime(from, begin);
      osc.frequency.exponentialRampToValueAtTime(to, end);
      gain.gain.setValueAtTime(0.00001, begin);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.00002, amount), begin + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.00001, end);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(begin);
      osc.stop(end + 0.02);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    });
  });
}
