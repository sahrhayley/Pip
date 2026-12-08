type VoiceState = 'idle' | 'loading' | 'playing' | 'error';
type VoiceListener = (state: VoiceState) => void;
let context: AudioContext | null = null,
  request: AbortController | null = null,
  source: AudioBufferSourceNode | null = null;
let listener: VoiceListener | undefined;
function audioContext() {
  if (!context) {
    const Audio =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) throw new Error('Audio unavailable');
    context = new Audio();
  }
  return context;
}
function unlock() {
  try {
    const ctx = audioContext();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {}
}
document.addEventListener('pointerdown', unlock, { passive: true });
document.addEventListener('keydown', unlock);
export function stopSpeaking() {
  request?.abort();
  request = null;
  const old = source;
  source = null;
  if (old) {
    try {
      old.stop();
    } catch {}
    old.disconnect();
  }
  listener?.('idle');
  listener = undefined;
  schedulePreload();
}
function chunks(text: string) {
  const clean = text.trim();
  if (clean.length <= 240) return [clean];
  const result: string[] = [];
  let rest = clean;
  while (rest.length > 240) {
    const slice = rest.slice(0, 241);
    const sentence = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('? '),
    );
    const space = slice.lastIndexOf(' ');
    const cut = sentence > 80 ? sentence + 1 : space > 0 ? space : 240;
    result.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) result.push(rest);
  return result;
}
// Cache WAV bytes in memory only; exact text changes automatically miss the cache.
const cache = new Map<string, ArrayBuffer>(),
  pending = new Map<string, Promise<ArrayBuffer>>();
let cacheBytes = 0,
  epoch = 0,
  preloading = false,
  preloadTimer: ReturnType<typeof setTimeout> | undefined;
const queue = new Map<string, number>();
function getAudio(part: string): Promise<ArrayBuffer> {
  const existing = cache.get(part);
  if (existing) {
    cache.delete(part);
    cache.set(part, existing);
    return Promise.resolve(existing);
  }
  const active = pending.get(part);
  if (active) return active;
  const generation = epoch;
  const task = (async () => {
    const response = await fetch('/api/speech', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: part }),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new Error(detail?.error || 'Voice request failed: ' + response.status);
    }
    const bytes = await response.arrayBuffer();
    if (generation === epoch && bytes.byteLength <= 16 * 1024 * 1024) {
      while (
        cache.size &&
        (cacheBytes + bytes.byteLength > 16 * 1024 * 1024 || cache.size >= 100)
      ) {
        const key = cache.keys().next().value!;
        cacheBytes -= cache.get(key)!.byteLength;
        cache.delete(key);
      }
      cache.set(part, bytes);
      cacheBytes += bytes.byteLength;
    }
    return bytes;
  })().finally(() => {
    if (pending.get(part) === task) pending.delete(part);
  });
  pending.set(part, task);
  return task;
}
function schedulePreload() {
  if (preloadTimer !== undefined || preloading || request || !queue.size) return;
  preloadTimer = setTimeout(() => {
    preloadTimer = undefined;
    void runPreload();
  }, 250);
}
async function runPreload() {
  if (preloading || request) return;
  const part = [...queue.keys()]
    .sort((a, b) => a.length - b.length)
    .find((key) => !cache.has(key) && !pending.has(key));
  if (!part) return;
  queue.delete(part);
  preloading = true;
  try {
    await getAudio(part);
  } catch {
    /* A tap can retry. */
  } finally {
    preloading = false;
    schedulePreload();
  }
}
export function preloadSpeech(text: string) {
  const part = chunks(text)[0];
  if (!part || cache.has(part) || pending.has(part)) return;
  queue.set(part, (queue.get(part) || 0) + 1);
  schedulePreload();
  return () => {
    const count = queue.get(part) || 0;
    if (count <= 1) queue.delete(part);
    else queue.set(part, count - 1);
  };
}
export function clearSpeechCache() {
  epoch++;
  cache.clear();
  pending.clear();
  queue.clear();
  cacheBytes = 0;
}
export async function speak(text: string, onState?: VoiceListener) {
  if (!text.trim()) return;
  stopSpeaking();
  const controller = new AbortController();
  request = controller;
  listener = onState;
  onState?.('loading');
  try {
    const ctx = audioContext();
    if (ctx.state !== 'running') await ctx.resume();
    const parts = chunks(text);
    for (let i = 0; i < parts.length; i++) {
      if (controller.signal.aborted) return;
      onState?.('loading');
      const bytes = await getAudio(parts[i]);
      if (controller.signal.aborted) return;
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      if (controller.signal.aborted) return;
      if (i + 1 < parts.length) void getAudio(parts[i + 1]).catch(() => {});
      const node = ctx.createBufferSource();
      source = node;
      node.buffer = buffer;
      node.connect(ctx.destination);
      onState?.('playing');
      await new Promise<void>((resolve) => {
        node.onended = () => {
          node.disconnect();
          if (source === node) source = null;
          resolve();
        };
        node.start();
      });
    }
    if (request === controller) {
      request = null;
      listener = undefined;
      onState?.('idle');
      schedulePreload();
    }
  } catch (error) {
    if (request === controller) {
      console.error('Pip voice playback failed:', error);
      request = null;
      listener = undefined;
      onState?.('error');
      schedulePreload();
    }
  }
}
