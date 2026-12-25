import { html, raw, uid, lcFirst } from '../util.js';
import { t, weekdayNames } from '../i18n.js';
import { state, put, batch, settings, saveSettings } from '../store.js';
import { newHabit, identities, habits, COLORS, EMOJIS, ALL_DAYS, suggestEmoji } from '../domain.js';
import { icon, emojiPicker, colorPicker, toast, bigCelebration } from '../ui.js';
import { LAWS } from '../principles.js';

let draft = null;
let draftKey = '';
let step = 0;
let preset = null;
let extra = { newIdentity: '', pact: false };

/** Pre-fill the next wizard (used by onboarding and the scorecard). */
export function presetWizard(patch, opts = {}) {
  preset = patch;
  extra = { newIdentity: '', pact: false, ...opts };
  draftKey = '';
}

const BUILD_STEPS = ['type', 'identity', 'obvious', 'attractive', 'easy', 'satisfying', 'summary'];
const BREAK_STEPS = ['type', 'identity', 'cue', 'invisible', 'unattractive', 'difficult', 'unsatisfying', 'summary'];
const STEP_LAW = { obvious: 1, attractive: 2, easy: 3, satisfying: 4, invisible: 1, unattractive: 2, difficult: 3, unsatisfying: 4 };

function steps() {
  const s = draft.kind === 'break' ? BREAK_STEPS : BUILD_STEPS;
  return draft._editing ? s.filter((x) => x !== 'type') : s;
}

const getPath = (o, p) => p.split('.').reduce((a, k) => (a ? a[k] : undefined), o);
function setPath(o, p, v) {
  const ks = p.split('.');
  let cur = o;
  ks.slice(0, -1).forEach((k) => { cur[k] = cur[k] && typeof cur[k] === 'object' ? cur[k] : {}; cur = cur[k]; });
  cur[ks[ks.length - 1]] = v;
}

function field(path, { label, ph = '', hint = '', type = 'text', rows = 0, required = false, list } = {}) {
  const v = getPath(draft, path) ?? '';
  const common = raw(`name="${path}" data-oninput="f" data-path="${path}" ${required ? 'required' : ''}`);
  return html`
    <label class="field">
      <span>${label}${required ? html` <i class="req">*</i>` : ''}</span>
      ${rows ? html`<textarea ${common} rows="${rows}" placeholder="${ph}">${v}</textarea>`
        : html`<input ${common} type="${type}" value="${v}" placeholder="${ph}" ${list ? raw(`list="${list}"`) : ''} autocomplete="off">`}
      ${hint ? html`<small class="muted">${hint}</small>` : ''}
    </label>`;
}

function lawHeader(s) {
  const n = STEP_LAW[s];
  if (!n) return '';
  const law = LAWS[n - 1];
  const inv = draft.kind === 'break';
  return html`
    <div class="law-head" style="--c:${law.color}">
      <span class="law-badge">${icon(law.icon, 18)}</span>
      <div><span class="eyebrow">${t('wizard.law', { n })}${inv ? ' · ' + t('wizard.inverted') : ''}</span>
      <h2>${t(inv ? `wizard.inv.${law.key}.title` : `law.${law.key}.title`)}</h2></div>
    </div>
    <p class="muted lead">${t(inv ? `wizard.inv.${law.key}.lead` : `wizard.${law.key}.lead`)}</p>`;
}

function sentence() {
  const name = lcFirst(draft.name) || t('wizard.yourHabit');
  const out = [];
  if (draft.kind === 'break') {
    if (draft.cue.afterText) out.push(t('wizard.breakSentence', { trigger: draft.cue.afterText, replace: draft.invert.replace || '…' }));
    return out;
  }
  if (draft.cue.time || draft.cue.place) out.push(t('wizard.intention', { x: name, time: draft.cue.time || '…', place: draft.cue.place || '…' }));
  const after = draft.cue.afterHabitId ? state.habits[draft.cue.afterHabitId]?.name : draft.cue.afterText;
  if (after) out.push(t('wizard.stack', { after, x: name }));
  return out;
}

function stepBody(s) {
  switch (s) {
    case 'type':
      return html`
        <h2>${t('wizard.typeTitle')}</h2>
        <p class="muted lead">${t('wizard.typeLead')}</p>
        <div class="choice-grid">
          <button type="button" class="choice ${draft.kind === 'build' ? 'on' : ''}" data-act="kind" data-v="build">
            <span class="choice-icon grad">${icon('plus', 20)}</span><strong>${t('wizard.build')}</strong><small>${t('wizard.buildSub')}</small></button>
          <button type="button" class="choice ${draft.kind === 'break' ? 'on' : ''}" data-act="kind" data-v="break">
            <span class="choice-icon warm">${icon('shield', 20)}</span><strong>${t('wizard.break')}</strong><small>${t('wizard.breakSub')}</small></button>
        </div>`;
    case 'identity': {
      const ids = identities();
      const sugg = t('wizard.identitySuggestions').split('|');
      return html`
        <div class="law-head" style="--c:var(--accent)"><span class="law-badge">${icon('user', 18)}</span><div><span class="eyebrow">${t('wizard.identityEyebrow')}</span><h2>${t('wizard.identityTitle')}</h2></div></div>
        <p class="muted lead">${draft.kind === 'break' ? t('wizard.identityLeadBreak') : t('wizard.identityLead')}</p>
        ${ids.length ? html`<div class="id-pick">${ids.map((i) => html`
          <button type="button" class="id-opt ${draft.identityId === i.id ? 'on' : ''}" data-act="pick-id" data-id="${i.id}" style="--c:${i.color || 'var(--accent)'}">
            ${i.emoji ? html`<span>${i.emoji}</span>` : html`<span class="id-dot" style="--c:${i.color}"></span>`}<strong>${i.statement}</strong>${draft.identityId === i.id ? icon('check', 18) : ''}</button>`)}</div>
          <div class="or"><span>${t('wizard.orNew')}</span></div>` : ''}
        <label class="field"><span>${t('wizard.newIdentity')}</span>
          <input data-oninput="newid" value="${extra.newIdentity}" placeholder="${t('wizard.identityPh')}" autocomplete="off"></label>
        <div class="chips">${sugg.map((x) => html`<button type="button" class="chip" data-act="sugg-id" data-v="${x}">${x}</button>`)}</div>`;
    }
    case 'obvious':
      return html`
        ${lawHeader(s)}
        ${field('name', { label: t('wizard.name'), ph: t('wizard.namePh'), required: true })}
        <div class="field"><span>${t('wizard.look')}</span>
          <details class="picker"><summary><span class="hemoji big" style="--c:${draft.color}">${draft.emoji}</span> ${t('wizard.pickLook')}</summary>
          ${emojiPicker(EMOJIS, draft.emoji)}${colorPicker(COLORS, draft.color)}</details></div>
        <div class="subcard">
          <h4>${icon('target', 16)} ${t('wizard.intentionTitle')}</h4>
          <p class="muted small">${t('wizard.intentionHint')}</p>
          <div class="grid2">${field('cue.time', { label: t('wizard.time'), type: 'time' })}${field('cue.place', { label: t('wizard.place'), ph: t('wizard.placePh') })}</div>
        </div>
        <div class="subcard">
          <h4>${icon('link', 16)} ${t('wizard.stackTitle')}</h4>
          <p class="muted small">${t('wizard.stackHint')}</p>
          ${stackPicker()}
        </div>
        ${preview()}`;
    case 'attractive':
      return html`
        ${lawHeader(s)}
        ${field('attractive.bundle', { label: t('wizard.bundle'), ph: t('wizard.bundlePh'), hint: t('wizard.bundleHint'), rows: 2 })}
        ${field('attractive.reframe', { label: t('wizard.reframe'), ph: t('wizard.reframePh'), hint: t('wizard.reframeHint'), rows: 2 })}
        ${field('attractive.why', { label: t('wizard.why'), ph: t('wizard.whyPh'), rows: 2 })}`;
    case 'easy':
      return html`
        ${lawHeader(s)}
        ${field('easy.twoMin', { label: t('wizard.twoMin'), ph: t('wizard.twoMinPh'), hint: t('wizard.twoMinHint'), required: true })}
        ${field('easy.full', { label: t('wizard.full'), ph: t('wizard.fullPh'), hint: t('wizard.fullHint') })}
        ${field('easy.prep', { label: t('wizard.prep'), ph: t('wizard.prepPh'), hint: t('wizard.prepHint'), rows: 2 })}
        ${daysPicker()}`;
    case 'satisfying':
      return html`
        ${lawHeader(s)}
        ${field('satisfying.reward', { label: t('wizard.reward'), ph: t('wizard.rewardPh'), hint: t('wizard.rewardHint'), rows: 2 })}
        <div class="subcard row gap">
          <span class="law-badge" style="--c:var(--ok)">${icon('check', 18)}</span>
          <p class="small">${t('wizard.trackerNote')}</p>
        </div>
        <label class="toggle-row"><input type="checkbox" data-onchange="pact" ${extra.pact ? 'checked' : ''}><span class="switch"></span><span><strong>${t('wizard.pactToggle')}</strong><small class="muted">${t('wizard.pactToggleSub')}</small></span></label>`;
    case 'cue':
      return html`
        <div class="law-head" style="--c:var(--bad)"><span class="law-badge">${icon('shield', 18)}</span><div><span class="eyebrow">${t('wizard.break')}</span><h2>${t('wizard.cueTitle')}</h2></div></div>
        <p class="muted lead">${t('wizard.cueLead')}</p>
        ${field('name', { label: t('wizard.breakName'), ph: t('wizard.breakNamePh'), required: true })}
        <div class="field"><span>${t('wizard.look')}</span>
          <details class="picker"><summary><span class="hemoji big">${draft.emoji}</span> ${t('wizard.pickLook')}</summary>
          ${emojiPicker(EMOJIS, draft.emoji)}${colorPicker(COLORS, draft.color)}</details></div>
        ${field('cue.afterText', { label: t('wizard.trigger'), ph: t('wizard.triggerPh'), hint: t('wizard.triggerHint') })}
        ${field('invert.replace', { label: t('wizard.replace'), ph: t('wizard.replacePh'), hint: t('wizard.replaceHint') })}
        ${preview()}`;
    case 'invisible':
      return html`${lawHeader(s)}${field('invert.invisible', { label: t('wizard.inv.obvious.field'), ph: t('wizard.inv.obvious.ph'), rows: 3 })}`;
    case 'unattractive':
      return html`${lawHeader(s)}${field('invert.unattractive', { label: t('wizard.inv.attractive.field'), ph: t('wizard.inv.attractive.ph'), rows: 3 })}`;
    case 'difficult':
      return html`${lawHeader(s)}${field('invert.difficult', { label: t('wizard.inv.easy.field'), ph: t('wizard.inv.easy.ph'), rows: 3 })}${daysPicker()}`;
    case 'unsatisfying':
      return html`${lawHeader(s)}${field('invert.unsatisfying', { label: t('wizard.inv.satisfying.field'), ph: t('wizard.inv.satisfying.ph'), rows: 3 })}
        <label class="toggle-row"><input type="checkbox" data-onchange="pact" ${extra.pact ? 'checked' : ''}><span class="switch"></span><span><strong>${t('wizard.pactToggle')}</strong><small class="muted">${t('wizard.pactToggleSubBreak')}</small></span></label>`;
    case 'summary':
      return summary();
  }
  return '';
}

function stackPicker() {
  const others = habits().filter((h) => h.id !== draft.id && h.kind !== 'break');
  return html`
    ${others.length ? html`<div class="chips">${others.map((h) => html`<button type="button" class="chip ${draft.cue.afterHabitId === h.id ? 'on' : ''}" data-act="stack" data-id="${h.id}">${h.emoji} ${h.name}</button>`)}</div>` : ''}
    ${field('cue.afterText', { label: others.length ? t('wizard.stackOther') : t('wizard.stackCurrent'), ph: t('wizard.stackPh') })}`;
}

function daysPicker() {
  const names = weekdayNames('short');
  const ws = settings().weekStart ?? 1;
  const order = ALL_DAYS.map((i) => (i + ws) % 7);
  return html`
    <div class="field"><span>${t('wizard.days')}</span>
      <div class="days">${order.map((d) => html`<button type="button" class="dayb ${draft.days.includes(d) ? 'on' : ''}" data-act="day" data-d="${d}">${names[d]}</button>`)}</div>
      <small class="muted">${draft.days.length === 7 ? t('wizard.everyDay') : t('wizard.nDays', { n: draft.days.length })}</small>
    </div>`;
}

function preview() {
  const lines = sentence();
  if (!lines.length) return '';
  return html`<div class="sentence">${lines.map((l) => html`<p>“${l}”</p>`)}</div>`;
}

function summary() {
  const idn = draft.identityId ? state.identities[draft.identityId]?.statement : extra.newIdentity;
  const isBreak = draft.kind === 'break';
  const row = (law, value) => value ? html`<div class="sum-row" style="--c:${law.color}"><span class="law-badge sm">${icon(law.icon, 14)}</span><div><span class="eyebrow">${t(isBreak ? `wizard.inv.${law.key}.title` : `law.${law.key}.title`)}</span><p>${value}</p></div></div>` : '';
  const after = draft.cue.afterHabitId ? state.habits[draft.cue.afterHabitId]?.name : draft.cue.afterText;
  return html`
    <div class="summary-card" style="--c:${draft.color}">
      <div class="summary-top"><span class="hemoji xl">${draft.emoji}</span>
        <div><h2>${draft.name}</h2>${idn ? html`<span class="id-chip">${icon('user', 13)} ${idn}</span>` : ''}</div></div>
      ${preview()}
      ${isBreak ? [
        row(LAWS[0], draft.invert.invisible), row(LAWS[1], draft.invert.unattractive),
        row(LAWS[2], draft.invert.difficult), row(LAWS[3], draft.invert.unsatisfying),
      ] : [
        row(LAWS[0], [draft.cue.time && `${draft.cue.time}`, draft.cue.place, after && t('today.after', { x: after })].filter(Boolean).join(' · ')),
        row(LAWS[1], [draft.attractive.bundle, draft.attractive.reframe].filter(Boolean).join(' — ')),
        row(LAWS[2], [draft.easy.twoMin && `${t('wizard.twoMinShort')}: ${draft.easy.twoMin}`, draft.easy.prep].filter(Boolean).join(' · ')),
        row(LAWS[3], draft.satisfying.reward),
      ]}
    </div>
    <p class="muted center small">${t('wizard.summaryHint')}</p>`;
}

function validate(s) {
  if ((s === 'obvious' || s === 'cue') && !draft.name.trim()) return t('wizard.errName');
  if (s === 'easy' && !draft.easy.twoMin.trim()) return t('wizard.errTwoMin');
  if ((s === 'easy' || s === 'difficult') && !draft.days.length) return t('wizard.errDays');
  return '';
}

function init(params, app) {
  const key = app.path;
  if (draft && draftKey === key) return;
  draftKey = key;
  step = 0;
  if (params.id && state.habits[params.id]) {
    draft = structuredClone(newHabit());
    const h = structuredClone(state.habits[params.id]);
    draft = { ...draft, ...h, _emojiTouched: true, cue: { ...draft.cue, ...h.cue }, attractive: { ...draft.attractive, ...h.attractive }, easy: { ...draft.easy, ...h.easy }, satisfying: { ...draft.satisfying, ...h.satisfying }, invert: { ...draft.invert, ...h.invert }, _editing: true };
    extra = { newIdentity: '', pact: false };
    return;
  }
  draft = newHabit({ kind: params.kind === 'break' ? 'break' : 'build', ...(preset || {}) });
  if (draft.kind === 'break') draft.emoji = preset?.emoji || '🛑';
  if (preset) step = preset.identityId ? 2 : 1;
  if (!preset) extra = { newIdentity: '', pact: false };
  if (!draft.identityId && identities().length === 1 && !extra.newIdentity) draft.identityId = identities()[0].id;
  preset = null;
}

export default {
  tab: 'habits',
  live: false,
  title: () => (draft?._editing ? t('wizard.editTitle') : t('wizard.newTitle')),
  render(params, app) {
    init(params, app);
    const ss = steps();
    step = Math.min(step, ss.length - 1);
    const s = ss[step];
    const last = step === ss.length - 1;
    return html`
      <div class="wizard">
        <header class="wiz-top">
          <button class="icon-btn" data-act="cancel" aria-label="${t('common.close')}">${icon('x', 20)}</button>
          <div class="wiz-progress">${ss.map((x, i) => html`<i class="${i < step ? 'done' : i === step ? 'cur' : ''}" style="${STEP_LAW[x] ? `--c:${LAWS[STEP_LAW[x] - 1].color}` : ''}"></i>`)}</div>
          <span class="muted small">${step + 1}/${ss.length}</span>
        </header>
        <form class="wiz-body" data-onsubmit="next" novalidate>
          <div class="wiz-step" data-step="${s}">${stepBody(s)}</div>
          <p class="form-error" role="alert"></p>
          ${s === 'type' ? '' : html`<div class="wiz-foot">
            ${step > 0 ? html`<button type="button" class="btn ghost" data-act="back">${icon('left', 18)} ${t('common.back')}</button>` : html`<span></span>`}
            ${s === 'type' ? '' : html`<button type="submit" class="btn primary lg">${last ? html`${icon('check', 18)} ${draft._editing ? t('common.save') : t('wizard.create')}` : html`${t('common.next')} ${icon('right', 18)}`}</button>`}
          </div>`}
        </form>
      </div>`;
  },
  mount(root) {
    const first = root.querySelector('.wiz-step input:not([type=checkbox]), .wiz-step textarea');
    if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
  },
  actions: {
    f(el) {
      setPath(draft, el.dataset.path, el.value);
      if (el.dataset.path === 'cue.afterText' && el.value) draft.cue.afterHabitId = '';
      if (el.dataset.path === 'name' && !draft._emojiTouched) {
        const e = suggestEmoji(el.value) || (draft.kind === 'break' ? '🛑' : '⭐');
        if (e !== draft.emoji) {
          draft.emoji = e;
          const shown = document.querySelector('.picker summary .hemoji');
          if (shown) { shown.textContent = e; shown.classList.remove('pop'); void shown.offsetWidth; shown.classList.add('pop'); }
        }
      }
      const prev = document.querySelector('.wiz-step .sentence');
      const lines = sentence();
      if (prev) prev.innerHTML = lines.map((l) => html`<p>“${l}”</p>`).join('');
      else if (lines.length) document.querySelector('.wiz-step')?.insertAdjacentHTML('beforeend', html`<div class="sentence">${lines.map((l) => html`<p>“${l}”</p>`)}</div>`.toString());
    },
    newid(el) { extra.newIdentity = el.value; if (el.value) { draft.identityId = ''; document.querySelectorAll('.id-opt.on').forEach((x) => x.classList.remove('on')); } },
    pact(el) { extra.pact = el.checked; },
    kind(el, e, app) { draft.kind = el.dataset.v; if (draft.kind === 'break' && draft.emoji === '⭐') draft.emoji = '🛑'; step = 1; app.rerender(); },
    'pick-id'(el, e, app) { draft.identityId = draft.identityId === el.dataset.id ? '' : el.dataset.id; extra.newIdentity = ''; app.rerender(); },
    'sugg-id'(el, e, app) { extra.newIdentity = el.dataset.v; draft.identityId = ''; app.rerender(); },
    stack(el, e, app) { draft.cue.afterHabitId = draft.cue.afterHabitId === el.dataset.id ? '' : el.dataset.id; if (draft.cue.afterHabitId) draft.cue.afterText = ''; app.rerender(); },
    'pick-emoji'(el, e, app) { draft.emoji = el.dataset.v; draft._emojiTouched = true; app.rerender(); requestAnimationFrame(() => { const d = document.querySelector('.picker'); if (d) d.open = true; }); },
    'pick-color'(el, e, app) { draft.color = el.dataset.v; app.rerender(); requestAnimationFrame(() => { const d = document.querySelector('.picker'); if (d) d.open = true; }); },
    day(el, e, app) {
      const d = Number(el.dataset.d);
      draft.days = draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort();
      app.rerender();
    },
    back(el, e, app) { step = Math.max(0, step - 1); app.rerender(); },
    cancel(el, e, app) {
      const editing = draft?._editing;
      const id = draft?.id;
      draft = null; draftKey = '';
      app.go(editing ? `habit/${id}` : settings().onboarded ? 'habits' : 'today');
    },
    next(el, e, app) {
      const ss = steps();
      const s = ss[step];
      const err = validate(s);
      if (err) { const p = document.querySelector('.form-error'); p.textContent = err; p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); return; }
      if (step < ss.length - 1) { step++; app.rerender(); return; }
      save(app);
    },
  },
};

function save(app) {
  const editing = draft._editing;
  const h = { ...draft };
  delete h._editing;
  delete h._emojiTouched;
  h.name = h.name.trim();
  batch(() => {
    if (!h.identityId && extra.newIdentity.trim()) {
      const idn = { id: uid('i'), statement: extra.newIdentity.trim(), emoji: '', color: h.color, createdAt: new Date().toISOString() };
      put('identities', idn);
      h.identityId = idn.id;
    }
    put('habits', h);
    if (!settings().onboarded) saveSettings({ onboarded: true });
  });
  const wantPact = extra.pact;
  draft = null; draftKey = ''; extra = { newIdentity: '', pact: false };
  if (!editing) {
    bigCelebration();
    toast(t('wizard.created'));
  } else toast(t('common.saved'));
  app.go(wantPact ? `pact/${h.id}` : editing ? `habit/${h.id}` : 'today');
}
