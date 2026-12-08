// Adapted from Uiverse.io by marcelodolza (user-provided SVG/CSS).
// Shared click effects are bounded; only the traveling outline is cleared on dialog changes.
const splashPaths = [
  [
    'M54.1054 99.7837C54.1054 99.7837 40.0984 90.7874 26.6893 97.6362C13.2802 104.485 1.5 97.6362 1.5 97.6362',
    1,
  ],
  [
    'M285.273 99.7841C285.273 99.7841 299.28 90.7879 312.689 97.6367C326.098 104.486 340.105 95.4893 340.105 95.4893',
    1,
  ],
  [
    'M281.133 64.9917C281.133 64.9917 287.96 49.8089 302.934 48.2295C317.908 46.6501 319.712 36.5272 319.712 36.5272',
    0.3,
  ],
  [
    'M281.133 138.984C281.133 138.984 287.96 154.167 302.934 155.746C317.908 157.326 319.712 167.449 319.712 167.449',
    0.3,
  ],
  [
    'M230.578 57.4476C230.578 57.4476 225.785 41.5051 236.061 30.4998C246.337 19.4945 244.686 12.9998 244.686 12.9998',
    1,
  ],
  [
    'M230.578 150.528C230.578 150.528 225.785 166.471 236.061 177.476C246.337 188.481 244.686 194.976 244.686 194.976',
    1,
  ],
  [
    'M170.392 57.0278C170.392 57.0278 173.89 42.1322 169.571 29.54C165.252 16.9478 168.751 2.05227 168.751 2.05227',
    0.3,
  ],
  [
    'M170.392 150.948C170.392 150.948 173.89 165.844 169.571 178.436C165.252 191.028 168.751 205.924 168.751 205.924',
    0.3,
  ],
  [
    'M112.609 57.4476C112.609 57.4476 117.401 41.5051 107.125 30.4998C96.8492 19.4945 98.5 12.9998 98.5 12.9998',
    1,
  ],
  [
    'M112.609 150.528C112.609 150.528 117.401 166.471 107.125 177.476C96.8492 188.481 98.5 194.976 98.5 194.976',
    1,
  ],
  [
    'M62.2941 64.9917C62.2941 64.9917 55.4671 49.8089 40.4932 48.2295C25.5194 46.6501 23.7159 36.5272 23.7159 36.5272',
    0.3,
  ],
  [
    'M62.2941 145.984C62.2941 145.984 55.4671 161.167 40.4932 162.746C25.5194 164.326 23.7159 174.449 23.7159 174.449',
    0.3,
  ],
] as const;

const NS = 'http://www.w3.org/2000/svg';
const selector =
  'button, [role="button"], a[href], select, summary, input:not([type="hidden"]), textarea';
const noTrace =
  '[aria-haspopup="dialog"], [role="dialog"], .modal-shade, .close-modal, .pip-select-trigger, select, [role="combobox"]';
let installed = false;
function svg(
  width: number,
  height: number,
  left: number,
  top: number,
  viewBox: string,
  className: string,
) {
  const el = document.createElementNS(NS, 'svg');
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('preserveAspectRatio', 'none');
  el.setAttribute('class', className);
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, {
    width: width + 'px',
    height: height + 'px',
    left: left + 'px',
    top: top + 'px',
  });
  return el;
}
function path(parent: SVGSVGElement, d: string, opacity = 1) {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  p.setAttribute('stroke-opacity', String(opacity));
  p.setAttribute('vector-effect', 'non-scaling-stroke');
  parent.append(p);
  return p;
}
function tracePath(w: number, h: number, r: number) {
  // The same open-top rounded outline as the original 221x42 SVG,
  // measured to the real control instead of stretching its corner radii.
  const l = 2,
    t = 2,
    right = w - 2,
    bottom = h - 2;
  const radius = Math.max(1, Math.min(r, (right - l) / 2, (bottom - t) / 2));
  const start = Math.min(right - radius, w * 0.83),
    end = Math.max(l + radius, w * 0.217);
  return (
    'M' +
    start +
    ' ' +
    t +
    ' H' +
    (right - radius) +
    ' Q' +
    right +
    ' ' +
    t +
    ' ' +
    right +
    ' ' +
    (t + radius) +
    ' V' +
    (bottom - radius) +
    ' Q' +
    right +
    ' ' +
    bottom +
    ' ' +
    (right - radius) +
    ' ' +
    bottom +
    ' H' +
    (l + radius) +
    ' Q' +
    l +
    ' ' +
    bottom +
    ' ' +
    l +
    ' ' +
    (bottom - radius) +
    ' V' +
    (t + radius) +
    ' Q' +
    l +
    ' ' +
    t +
    ' ' +
    (l + radius) +
    ' ' +
    t +
    ' H' +
    end
  );
}
function launch(control: Element, layer: HTMLDivElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const face =
    (control.classList.contains('chore-flip-surface')
      ? control.closest('.chore-flip-back')
      : null) ||
    control.querySelector(':scope > .pip-action-wrap') ||
    control;
  const rect = face.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return;
  const computed = getComputedStyle(face),
    controlStyle = getComputedStyle(control);
  const rawRadius = computed.borderTopLeftRadius;
  const radius = rawRadius.endsWith('%')
    ? (Math.min(rect.width, rect.height) * parseFloat(rawRadius)) / 100
    : parseFloat(rawRadius) || 6;
  const accent =
    controlStyle.getPropertyValue('--pip-control-color').trim() ||
    getComputedStyle(document.documentElement).getPropertyValue('--pip-primary').trim() ||
    '#8250b8';
  const effect = document.createElement('div');
  effect.className = 'pip-interaction-burst';
  effect.style.setProperty('--pip-effect-color', accent);
  const width = rect.width + 4,
    height = rect.height + 4;
  const outline = svg(
    width,
    height,
    rect.left - 2,
    rect.top - 2,
    '0 0 ' + width + ' ' + height,
    'pip-interaction-trace',
  );
  const line = path(outline, tracePath(width, height, radius + 1));
  line.setAttribute('pathLength', '630');
  const sw = Math.max(48, rect.width * 1.55),
    sh = Math.max(48, rect.height * 2.15);
  const splash = svg(
    sw,
    sh,
    rect.left + (rect.width - sw) / 2,
    rect.top + (rect.height - sh) / 2,
    '0 0 342 208',
    'pip-interaction-splash',
  );
  const isDumpling = control.classList.contains('pip-rainbow-dumpling');
  const rainbow = [
    '#ff3b75',
    '#ff8b28',
    '#f2ca13',
    '#22c76a',
    '#16bce8',
    '#4b7cff',
    '#a45cf5',
    '#ef55b7',
    '#ff6249',
    '#29c9a0',
    '#9964ff',
    '#ffb82b',
  ];
  splashPaths.forEach(([d, opacity], i) => {
    const ray = path(splash, d, opacity);
    if (isDumpling) ray.style.stroke = rainbow[i % rainbow.length];
  });
  // Popup, dropdown and dumpling controls retain the splash without the traveling outline.
  effect.append(splash);
  if (!isDumpling && !control.closest(noTrace)) effect.append(outline);
  layer.append(effect);
  // Bound the number of overlays during rapid taps; no interaction is delayed.
  while (layer.childElementCount > 10) layer.firstElementChild?.remove();
  window.setTimeout(() => effect.remove(), 2000);
}
export function installInteractionEffects() {
  if (installed) return;
  installed = true;
  const layer = document.createElement('div');
  layer.className = 'pip-interaction-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  // Remove only the circling traces when a dialog mounts or closes.
  // Outward splash lines remain until their original animation finishes.
  let dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
  const observer = new MutationObserver(() => {
    const next = document.querySelector('[role="dialog"][aria-modal="true"]');
    if (next !== dialog) {
      dialog = next;
      layer.querySelectorAll('.pip-interaction-trace').forEach((trace) => trace.remove());
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const control = event.target.closest(selector);
      if (!control || control.closest(':disabled,[aria-disabled="true"],[inert]')) return;
      // Options disappear immediately after selection; do not leave a detached SVG behind.
      if (control.closest('.pip-select-menu, [role="option"], .card-delete')) return;
      launch(control, layer);
    },
    true,
  );
}
