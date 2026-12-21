// Shared UI: icons, toasts, sheets, dialogs, celebrations.
import { html, raw, prefersReducedMotion } from './util.js';
import { t } from './i18n.js';

const P = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  today: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 5-5.5"/>',
  list: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h10M7 17h6"/>',
  chart: '<path d="M3 20h18"/><path d="M5 16c3-1 4-6 7-7s5 2 7-4"/><circle cx="19" cy="5" r="1.5" fill="currentColor"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  flame: '<path d="M12 22c4 0 7-2.7 7-7 0-4-3-6.5-4-10-2 2-2.5 4-2.5 5.5C11 9 9.5 7.5 9.5 5 6.5 7.5 5 11 5 15c0 4.3 3 7 7 7z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v9h14v-9M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M15 8l2 2"/>',
  download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  upload: '<path d="M12 21V9m0 0-4 4m4-4 4 4M4 7V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6"/>',
  archive: '<rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9M10 13h4"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  mirror: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/><path d="M3.5 9.5 1 8M22.5 8 20 9.5"/>',
  pen: '<path d="M3 21c3-1 5-3 7-6l7-7a2.8 2.8 0 0 0-4-4l-7 7c-3 2-5 4-6 7z"/><path d="m14 5 5 5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  sparkle: '<path d="M12 3 14 10l7 2-7 2-2 7-2-7-7-2 7-2z"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  minus: '<path d="M5 12h14"/>',
  equal: '<path d="M5 9h14M5 15h14"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sunset: '<path d="M12 10V2M4.9 10.9l1.4 1.4M2 18h2M20 18h2M17.7 12.3l1.4-1.4M22 22H2M16 18a4 4 0 0 0-8 0"/>',
  infinity: '<path d="M6 16c-2.2 0-4-1.8-4-4s1.8-4 4-4c4 0 8 8 12 8 2.2 0 4-1.8 4-4s-1.8-4-4-4c-4 0-8 8-12 8z"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  cloudOff: '<path d="m2 2 20 20M5.8 5.8A7 7 0 0 0 7 19h10M19.4 15.4A4.5 4.5 0 0 0 17 9h-.7A7 7 0 0 0 10 5"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  fingerprint: '<path d="M12 11v3a8 8 0 0 1-1.5 4.7M8 11a4 4 0 0 1 8 0v1.5M5 13a7 7 0 0 1 0-2 7 7 0 0 1 14 0v3a12 12 0 0 1-.6 3.5M15.5 20a14 14 0 0 0 .5-3.5M8 15a12 12 0 0 1-1.6 5"/>',
  printer: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  grip: '<circle cx="9" cy="6" r="1.4" fill="currentColor"/><circle cx="15" cy="6" r="1.4" fill="currentColor"/><circle cx="9" cy="12" r="1.4" fill="currentColor"/><circle cx="15" cy="12" r="1.4" fill="currentColor"/><circle cx="9" cy="18" r="1.4" fill="currentColor"/><circle cx="15" cy="18" r="1.4" fill="currentColor"/>',
};

export function icon(name, size = 20, cls = '') {
  return raw(`<svg class="i ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`);
}

// ---- toasts ----
export function toast(message, { action, onAction, timeout = 3500, kind = '' } = {}) {
  const host = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', 'status');
  el.innerHTML = html`<span>${message}</span>${action ? html`<button class="toast-btn">${action}</button>` : ''}`.toString();
  host.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); };
  el.querySelector('.toast-btn')?.addEventListener('click', () => { onAction?.(); close(); });
  setTimeout(close, timeout);
}

// ---- sheets & dialogs ----
let sheetStack = [];

/**
 * Opens a bottom sheet (mobile) / centered dialog (desktop).
 * `actions` maps data-sheet-act names to handlers; return true to keep it open.
 */
export function sheet(content, { actions = {}, onClose, className = '', onMount } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop"></div><div class="sheet ${className}" role="dialog" aria-modal="true"><div class="sheet-handle"></div>${content}</div>`;
  document.body.append(wrap);
  const prevFocus = document.activeElement;
  const s = wrap.querySelector('.sheet');
  requestAnimationFrame(() => wrap.classList.add('open'));
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    sheetStack = sheetStack.filter((x) => x !== close);
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 320);
    prevFocus?.focus?.({ preventScroll: true });
    onClose?.();
  };
  sheetStack.push(close);
  wrap.querySelector('.sheet-backdrop').addEventListener('click', close);
  wrap.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sheet-act]');
    if (!b) return;
    const fn = actions[b.dataset.sheetAct];
    if (b.dataset.sheetAct === 'close') return close();
    if (fn) { const keep = await fn(b, s, close); if (!keep) close(); }
  });
  wrap.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fn = actions.submit;
    if (fn) { const keep = await fn(e.target, s, close); if (!keep) close(); }
  });
  // Drag the handle down to dismiss (mobile).
  let y0 = null;
  const handle = wrap.querySelector('.sheet-handle');
  s.addEventListener('pointerdown', (e) => { if (e.target === handle || (e.target === s && e.offsetY < 28)) { y0 = e.clientY; s.setPointerCapture(e.pointerId); } });
  s.addEventListener('pointermove', (e) => { if (y0 !== null) s.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  s.addEventListener('pointerup', (e) => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; s.style.transform = ''; if (d > 90) close(); });
  onMount?.(s, close);
  setTimeout(() => s.querySelector('[autofocus]')?.focus(), 50);
  return close;
}

addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetStack.length) sheetStack[sheetStack.length - 1](); });

export function confirmDialog({ title, body = '', confirm = t('common.confirm'), danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    sheet(html`
      <h3 class="sheet-title">${title}</h3>
      ${body ? html`<p class="muted">${body}</p>` : ''}
      <div class="sheet-actions">
        <button class="btn ghost" data-sheet-act="close">${t('common.cancel')}</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-sheet-act="ok" autofocus>${confirm}</button>
      </div>`.toString(), { actions: { ok: () => { result = true; } }, onClose: () => resolve(result) });
  });
}

// ---- feedback ----
export function haptic(pattern = 12) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

let confettiCanvas;
export function confetti(x = innerWidth / 2, y = innerHeight / 2, { count = 36, colors, spread = 1 } = {}) {
  if (prefersReducedMotion()) return;
  if (!confettiCanvas) {
    confettiCanvas = document.createElement('canvas');
    confettiCanvas.className = 'confetti';
    document.body.append(confettiCanvas);
  }
  const c = confettiCanvas;
  const dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pal = colors || ['#8b5cf6', '#22d3ee', '#34d399', '#fbbf24', '#fb7185', '#ffffff'];
  const parts = Array.from({ length: count }, () => {
    const a = Math.random() * Math.PI * 2;
    const v = (3 + Math.random() * 6) * spread;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4 * spread, r: 3 + Math.random() * 4, c: pal[(Math.random() * pal.length) | 0], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, life: 1, shape: Math.random() > 0.5 };
  });
  const tick = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    for (const p of parts) {
      if (p.life <= 0) continue;
      alive++;
      p.vy += 0.22; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= 0.012;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.5));
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      if (p.shape) ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      else { ctx.beginPath(); ctx.arc(0, 0, p.r / 1.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    if (alive) requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  requestAnimationFrame(tick);
}

export function celebrate(el, color) {
  const r = el?.getBoundingClientRect?.();
  const x = r ? r.left + r.width / 2 : innerWidth / 2;
  const y = r ? r.top + r.height / 2 : innerHeight / 2;
  confetti(x, y, { count: 28, colors: color ? [color, '#ffffff', '#fbbf24'] : undefined, spread: 0.8 });
  haptic([8, 30, 14]);
}

export function bigCelebration() {
  confetti(innerWidth * 0.25, innerHeight * 0.6, { count: 70, spread: 1.4 });
  setTimeout(() => confetti(innerWidth * 0.75, innerHeight * 0.6, { count: 70, spread: 1.4 }), 180);
  haptic([20, 60, 20, 60, 40]);
}

/** Animated number counter. */
export function countUp(el, to, ms = 900) {
  if (!el) return;
  if (prefersReducedMotion()) { el.textContent = to.toLocaleString(); return; }
  const from = 0;
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(from + (to - from) * e).toLocaleString();
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function emojiPicker(list, current) {
  return html`<div class="emoji-grid">${list.map((e) => html`<button type="button" class="emoji-opt ${e === current ? 'on' : ''}" data-act="pick-emoji" data-v="${e}">${e}</button>`)}</div>`;
}

export function colorPicker(list, current) {
  return html`<div class="color-row">${list.map((c) => html`<button type="button" class="color-opt ${c === current ? 'on' : ''}" data-act="pick-color" data-v="${c}" style="--c:${c}" aria-label="${c}"></button>`)}</div>`;
}
