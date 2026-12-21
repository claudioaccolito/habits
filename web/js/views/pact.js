import { html, raw, uid, lcFirst } from '../util.js';
import { t, fmtDate } from '../i18n.js';
import { state, put, remove, settings } from '../store.js';
import { pactFor } from '../domain.js';
import { icon, toast, confirmDialog, bigCelebration } from '../ui.js';

let strokes = [];

function defaultText(h) {
  const name = settings().name || t('pact.me');
  if (h.kind === 'break') return t('pact.defaultBreak', { me: name, x: lcFirst(h.name) });
  const when = [h.cue?.time && t('pact.at', { x: h.cue.time }), h.cue?.place && t('pact.in', { x: h.cue.place })].filter(Boolean).join(', ');
  return t('pact.defaultBuild', { me: name, x: lcFirst(h.name), when: when ? ' ' + when : '', two: h.easy?.twoMin || h.name });
}

const pathData = (ss) => ss.map((s) => s.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')).join('');

export default {
  tab: 'habits',
  live: false,
  title: () => t('pact.title'),
  render({ id }) {
    const h = state.habits[id];
    if (!h) return html`<div class="empty"><p>${t('habit.notFound')}</p></div>`;
    const p = pactFor(id);
    if (p) {
      return html`
        <header class="detail-top"><a class="icon-btn" href="#/habit/${id}">${icon('left', 22)}</a>
          <div class="row gap"><button class="icon-btn" data-act="print" aria-label="${t('pact.print')}">${icon('printer', 20)}</button>
          <button class="icon-btn" data-act="tear" aria-label="${t('pact.tear')}">${icon('trash', 20)}</button></div></header>
        <article class="pact-doc" style="--c:${h.color}">
          <div class="pact-seal">${h.emoji}</div>
          <span class="eyebrow">${t('pact.title')}</span>
          <h1>${h.name}</h1>
          <p class="pact-text">${p.text}</p>
          ${p.consequence ? html`<div class="pact-cons"><span class="eyebrow">${t('pact.consequence')}</span><p>${p.consequence}</p></div>` : ''}
          <div class="pact-sign">
            <div class="sig-box">${raw(`<svg viewBox="0 0 ${Number(p.w) || 600} ${Number(p.h) || 200}" class="sig" preserveAspectRatio="xMidYMid meet"><path d="${p.signature.replace(/[^MLml0-9.,\s-]/g, '')}"/></svg>`)}</div>
            <div class="sig-meta"><strong>${p.signer || ''}</strong><span class="muted small">${fmtDate(p.signedAt.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
            ${p.witness ? html`<div class="sig-meta"><span class="eyebrow">${t('pact.witness')}</span><strong>${p.witness}</strong></div>` : ''}
          </div>
        </article>
        <p class="muted small center">${t('pact.privateNote')}</p>`;
    }
    strokes = [];
    return html`
      <header class="detail-top"><a class="icon-btn" href="#/habit/${id}">${icon('left', 22)}</a></header>
      <header class="page-head"><div><span class="eyebrow">${h.emoji} ${h.name}</span><h1>${t('pact.title')}</h1></div></header>
      <p class="muted lead">${t('pact.lead')}</p>
      <form class="card pad" data-onsubmit="sign" data-id="${id}">
        <label class="field"><span>${t('pact.text')}</span><textarea name="text" rows="4" required>${defaultText(h)}</textarea></label>
        <label class="field"><span>${t('pact.consequence')}</span><textarea name="consequence" rows="2" placeholder="${t('pact.consequencePh')}"></textarea><small class="muted">${t('pact.consequenceHint')}</small></label>
        <div class="grid2">
          <label class="field"><span>${t('pact.signer')}</span><input name="signer" value="${settings().name || ''}" autocomplete="off"></label>
          <label class="field"><span>${t('pact.witness')}</span><input name="witness" placeholder="${t('pact.witnessPh')}" autocomplete="off"></label>
        </div>
        <div class="field"><span>${t('pact.signHere')}</span>
          <div class="sig-pad"><canvas width="600" height="200" aria-label="${t('pact.signHere')}"></canvas>
            <button type="button" class="btn sm ghost sig-clear" data-act="clear">${icon('undo', 14)} ${t('pact.clear')}</button>
            <span class="sig-line"></span></div>
        </div>
        <p class="form-error" role="alert"></p>
        <button class="btn primary lg block" type="submit">${icon('pen', 18)} ${t('pact.sign')}</button>
      </form>`;
  },
  mount(root) {
    const c = root.querySelector('.sig-pad canvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    const color = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#fff';
    const pos = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)]; };
    let drawing = false;
    const redraw = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.strokeStyle = color; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const s of strokes) { ctx.beginPath(); s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
    };
    c.addEventListener('pointerdown', (e) => { drawing = true; c.setPointerCapture(e.pointerId); strokes.push([pos(e)]); e.preventDefault(); });
    c.addEventListener('pointermove', (e) => { if (!drawing) return; strokes[strokes.length - 1].push(pos(e)); redraw(); });
    ['pointerup', 'pointercancel'].forEach((ev) => c.addEventListener(ev, () => { drawing = false; }));
    root.querySelector('.sig-pad').__redraw = redraw;
  },
  actions: {
    clear() { strokes = []; document.querySelector('.sig-pad').__redraw?.(); },
    sign(form, e, app) {
      const err = form.querySelector('.form-error');
      if (!strokes.length || strokes.flat().length < 6) { err.textContent = t('pact.needSignature'); return; }
      const f = new FormData(form);
      put('pacts', {
        id: uid('p'), habitId: form.dataset.id,
        text: String(f.get('text')).trim(), consequence: String(f.get('consequence')).trim(),
        signer: String(f.get('signer')).trim(), witness: String(f.get('witness')).trim(),
        signature: pathData(strokes), w: 600, h: 200, signedAt: new Date().toISOString(),
      });
      strokes = [];
      bigCelebration();
      toast(t('pact.signed'));
      app.rerender();
    },
    print() { window.print(); },
    async tear(el, e, app) {
      const p = pactFor(app.params.id);
      if (p && await confirmDialog({ title: t('pact.tearTitle'), body: t('pact.tearBody'), confirm: t('pact.tear'), danger: true })) {
        remove('pacts', p.id);
        app.rerender();
      }
    },
  },
};
