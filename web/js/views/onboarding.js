import { html, raw, uid } from '../util.js';
import { t } from '../i18n.js';
import { put, settings, saveSettings, batch } from '../store.js';
import { icon } from '../ui.js';
import { LAWS } from '../principles.js';
import { COLORS } from '../domain.js';
import { presetWizard } from './wizard.js';

let step = 0;
let name = '';
let identity = '';

const curve = raw(`<svg class="ob-curve" viewBox="0 0 320 180" width="100%">
  <defs><linearGradient id="obg" x1="0" x2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent2)"/></linearGradient>
  <linearGradient id="oba" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
  <path d="M10 150 L310 150" class="baseline"/>
  <path d="M10 150 C 120 150, 170 148, 215 130 S 285 60, 310 12 L310 170 L10 170 Z" fill="url(#oba)" class="fade-in"/>
  <path d="M10 150 C 120 150, 170 148, 215 130 S 285 60, 310 12" stroke="url(#obg)" stroke-width="5" fill="none" stroke-linecap="round" class="draw slow"/>
  <path d="M10 150 C 120 150, 200 155, 310 168" class="ideal down"/>
  <circle cx="310" cy="12" r="6" fill="var(--accent2)" class="pop-in"/>
</svg>`);

export default {
  bare: true,
  live: false,
  title: () => t('ob.title'),
  render() {
    const dots = html`<div class="ob-dots">${[0, 1, 2, 3].map((i) => html`<i class="${i === step ? 'on' : ''}"></i>`)}</div>`;
    let body;
    if (step === 0) {
      body = html`
        <div class="ob-art">${curve}</div>
        <span class="eyebrow">${t('ob.eyebrow')}</span>
        <h1 class="ob-h">${t('ob.h1a')} <span class="grad-text">${t('ob.h1b')}</span></h1>
        <p class="muted lead">${t('ob.p1')}</p>
        <div class="ob-math"><div><b>1.01<sup>365</sup></b><span>≈ 37.8×</span></div><div class="vs">vs</div><div class="neg"><b>0.99<sup>365</sup></b><span>≈ 0.03×</span></div></div>`;
    } else if (step === 1) {
      body = html`
        <span class="eyebrow">${t('ob.lawsEyebrow')}</span>
        <h1 class="ob-h">${t('ob.lawsTitle')}</h1>
        <p class="muted lead">${t('ob.lawsLead')}</p>
        <div class="ob-laws">${LAWS.map((l, i) => html`<div class="law-pill rise" style="--c:${l.color};--d:${i * 90}ms"><span class="law-badge sm">${icon(l.icon, 14)}</span><div><strong>${t(`law.${l.key}.title`)}</strong><small class="muted">${t(`law.${l.key}.short`)}</small></div></div>`)}</div>`;
    } else if (step === 2) {
      body = html`
        <div class="ob-emoji">👋</div>
        <h1 class="ob-h">${t('ob.nameTitle')}</h1>
        <p class="muted lead">${t('ob.nameLead')}</p>
        <label class="field big"><input data-oninput="name" value="${name}" placeholder="${t('settings.namePh')}" autocomplete="given-name" maxlength="40" autofocus></label>`;
    } else {
      body = html`
        <div class="ob-emoji">🪞</div>
        <span class="eyebrow">${t('wizard.identityEyebrow')}</span>
        <h1 class="ob-h">${t('ob.idTitle')}</h1>
        <p class="muted lead">${t('ob.idLead')}</p>
        <label class="field big"><input data-oninput="identity" value="${identity}" placeholder="${t('wizard.identityPh')}" autocomplete="off" autofocus></label>
        <div class="chips center">${t('wizard.identitySuggestions').split('|').map((x) => html`<button class="chip ${x === identity ? 'on' : ''}" data-act="sugg" data-v="${x}">${x}</button>`)}</div>`;
    }
    return html`
      <div class="onboarding">
        <div class="auth-glow"></div>
        <header class="ob-top">${dots}<button class="link" data-act="skip">${t('ob.skip')}</button></header>
        <div class="ob-body" data-step="${step}">${body}</div>
        <footer class="ob-foot">
          ${step > 0 ? html`<button class="btn ghost lg" data-act="back">${icon('left', 18)}</button>` : ''}
          <button class="btn primary lg grow" data-act="next">${step === 3 ? html`${t('ob.createFirst')} ${icon('right', 18)}` : html`${t('common.next')} ${icon('right', 18)}`}</button>
        </footer>
      </div>`;
  },
  actions: {
    name(el) { name = el.value; },
    identity(el) { identity = el.value; document.querySelectorAll('.chip.on').forEach((c) => c.classList.remove('on')); },
    sugg(el, e, app) { identity = el.dataset.v; app.rerender(); },
    back(el, e, app) { step = Math.max(0, step - 1); app.rerender(); },
    next(el, e, app) {
      if (step < 3) { step++; app.rerender(); return; }
      let identityId = '';
      batch(() => {
        if (name.trim()) saveSettings({ name: name.trim() });
        if (identity.trim()) {
          identityId = uid('i');
          put('identities', { id: identityId, statement: identity.trim(), emoji: '✨', color: COLORS[0], createdAt: new Date().toISOString() });
        }
      });
      presetWizard({ identityId });
      step = 0;
      app.go('new');
    },
    skip(el, e, app) {
      if (name.trim()) saveSettings({ name: name.trim(), onboarded: true });
      else saveSettings({ onboarded: true });
      step = 0;
      app.go('today');
    },
  },
};

export function onboardingNeeded() { return !settings().onboarded; }
