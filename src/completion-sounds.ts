// Lightweight synthesized celebration sounds. No audio assets or APIs.
export const COMPLETION_SOUNDS = [
  { id: 'ta-da', label: 'Ta-da' },
  { id: 'level-up', label: 'Level up' },
  { id: 'bubble-party', label: 'Bubble party' },
  { id: 'woo-hoo', label: 'Woo-hoo slide' },
] as const;
export type CompletionSound = (typeof COMPLETION_SOUNDS)[number]['id'];

// start (s), length (s), from (Hz), to (Hz), loudness, wave
type Note = [number, number, number, number, number, OscillatorType?];
const [C5, E5, G5, C6, E6, G6, C7] = [523, 659, 784, 1047, 1319, 1568, 2093];
const note = (
  start: number,
  length: number,
  hz: number,
  loud: number,
  wave: OscillatorType = 'sine',
): Note => [start, length, hz, hz, loud, wave];
const melodies: Record<CompletionSound, Note[]> = {
  'ta-da': [
    ...[0, 0.11, 0.22].map((at) => note(at, 0.11, G5, 0.5, 'triangle')),
    note(0.36, 0.95, C5, 0.35, 'triangle'),
    note(0.36, 0.95, E5, 0.3, 'triangle'),
    note(0.36, 0.95, G5, 0.3, 'triangle'),
    note(0.36, 0.95, C6, 0.5, 'triangle'),
    ...[E6, G6, C7].map((hz, i) => note(0.52 + i * 0.09, 0.35, hz, 0.15)),
  ],
  'level-up': [
    ...[C5, E5, G5, C6, E6, G6].map((hz, i) => note(i * 0.07, 0.22, hz, 0.45, 'triangle')),
    note(0.44, 0.8, C7, 0.35),
    note(0.44, 0.8, C6, 0.35, 'triangle'),
    ...[G6, C7, E6, C7, G6].map(
      (hz, i): Note => [0.62 + i * 0.1, 0.2, hz, hz * 1.02, 0.14],
    ),
  ],
  'bubble-party': [
    ...[
      [0, 300],
      [0.1, 380],
      [0.2, 460],
      [0.29, 560],
      [0.37, 680],
      [0.45, 820],
    ].map(([at, hz]): Note => [at, 0.13, hz, hz * 2.1, 0.55]),
    note(0.62, 0.7, C6, 0.4),
    note(0.62, 0.7, E6, 0.3),
    note(0.62, 0.7, G6, 0.25),
  ],
  'woo-hoo': [
    [0, 0.45, 350, 1400, 0.45, 'triangle'],
    ...(
      [
        [0.46, C6, 0.2],
        [0.62, G5, 0.2],
        [0.74, C6, 0.2],
        [0.9, E6, 0.5],
      ] as const
    ).flatMap(([at, hz, length]) => [
      note(at, length, hz, 0.45, 'triangle'),
      note(at, 0.3, hz * 2, 0.1),
    ]),
  ],
};
// Evens out the four so none of them clips or sounds much quieter than the rest.
const level: Record<CompletionSound, number> = {
  'ta-da': 0.8,
  'level-up': 1.55,
  'bubble-party': 1.13,
  'woo-hoo': 1.9,
};
// A quick attack, then a fade to silence.
const fade = (loud: number) =>
  Float32Array.from({ length: 64 }, (_, i) => {
    const x = i / 63;
    return loud * Math.exp(-4.5 * x) * (1 - x) ** 0.3;
  });

export function playCompletionSound(
  context: BaseAudioContext,
  selection: CompletionSound,
  volume: number,
): void {
  const amount = Math.max(0, Math.min(1, volume / 100));
  if (!amount) return;
  const sound = melodies[selection] ? selection : 'level-up';
  // Square-root curve: the default 50% slider setting is still a clear celebration.
  const master = context.createGain();
  master.gain.value = Math.sqrt(amount) * level[sound];
  master.connect(context.destination);
  const now = context.currentTime;
  for (const [start, length, from, to, loud, wave = 'sine'] of melodies[sound]) {
    const osc = context.createOscillator(),
      gain = context.createGain();
    const begin = now + start,
      end = begin + length;
    osc.type = wave;
    osc.frequency.setValueAtTime(from, begin);
    osc.frequency.exponentialRampToValueAtTime(to, end);
    gain.gain.setValueAtTime(0.00001, begin);
    gain.gain.exponentialRampToValueAtTime(loud, begin + 0.012);
    gain.gain.setValueCurveAtTime(fade(loud), begin + 0.013, length - 0.013);
    osc.connect(gain);
    gain.connect(master);
    osc.start(begin);
    osc.stop(end + 0.015);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
}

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
export function playPipCompletionSound(
  prepared: Promise<AudioContext | null>,
  selection: CompletionSound,
  volume: number,
): void {
  void prepared
    .then((context) => {
      if (context?.state === 'running') playCompletionSound(context, selection, volume);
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
