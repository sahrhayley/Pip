// User-supplied Mellau click, bundled locally. Use Web Audio exclusively so
// platforms that ignore HTMLAudioElement.volume cannot bypass the slider.
const clickUrl = new URL('./assets/button-click.mp3', import.meta.url).href;
let installed = false,
  volume = 50,
  context: AudioContext | null = null,
  buffer: AudioBuffer | null = null;
let bytes: Promise<ArrayBuffer | null> | null = null,
  decoding: Promise<AudioBuffer | null> | null = null;
let sequence = 0;

// Cubic taper gives a much wider quiet range: 30% = 2.7% amplitude,
// 50% = 12.5%, 75% = 42.2%, 100% = full amplitude.
export function buttonGain(value: number) {
  return Math.pow(Math.max(0, Math.min(100, value)) / 100, 3);
}
export function setButtonVolume(value: number) {
  volume = Math.max(0, Math.min(100, value));
  if (volume === 0) sequence++;
}
function preload() {
  if (!bytes)
    bytes = fetch(clickUrl)
      .then((r) => {
        if (!r.ok) throw Error('Click unavailable');
        return r.arrayBuffer();
      })
      .catch(() => {
        bytes = null;
        return null;
      });
  return bytes;
}
function prepare() {
  try {
    const Ctor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!context || context.state === 'closed') {
      context = new Ctor();
      buffer = null;
      decoding = null;
    }
    const ctx = context;
    // Resume synchronously inside the original user gesture.
    const ready = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
    if (!buffer && !decoding)
      decoding = preload()
        .then((data) => (data ? ctx.decodeAudioData(data.slice(0)) : null))
        .then((decoded) => {
          if (context === ctx) buffer = decoded;
          return decoded;
        })
        .catch(() => null)
        .finally(() => {
          if (context === ctx) decoding = null;
        });
    return { ctx, ready, decoded: buffer ? Promise.resolve(buffer) : decoding! };
  } catch {
    return null;
  }
}
export function previewButtonSound(value = volume) {
  const amplitude = buttonGain(value);
  if (amplitude === 0) return;
  const request = ++sequence,
    started = performance.now();
  const prepared = prepare();
  if (!prepared) return;
  const { ctx, ready, decoded } = prepared;
  void Promise.all([ready, decoded])
    .then(([, sample]) => {
      // Do not queue late clicks while a browser is locked or the asset loads.
      if (
        !sample ||
        ctx.state !== 'running' ||
        request !== sequence ||
        performance.now() - started > 300
      )
        return;
      const node = ctx.createBufferSource(),
        gain = ctx.createGain();
      node.buffer = sample;
      gain.gain.value = amplitude;
      node.connect(gain);
      gain.connect(ctx.destination);
      node.onended = () => {
        node.disconnect();
        gain.disconnect();
      };
      node.start();
    })
    .catch(() => {});
}
export function installButtonSounds() {
  if (installed) return;
  installed = true;
  void preload();
  document.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const control = event.target.closest(
        'button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"], select, summary, a[href]',
      );
      if (
        !control ||
        control.closest(':disabled,[aria-disabled="true"],[inert],[data-silent-click]')
      )
        return;
      previewButtonSound();
    },
    true,
  );
}
