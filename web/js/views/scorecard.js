import { html, uid } from '../util.js';
import { t } from '../i18n.js';
import { state, put, remove, batch } from '../store.js';
import { icon, sheet, toast } from '../ui.js';

const items = () => Object.values(state.scorecard).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

export default {
  tab: 'more',
  title: () => t('nav.scorecard'),
  render() {
    const list = items();
    const count = (r) => list.filter((i) => i.rating === r).length;
    return html`
      <header class="page-head"><div><span class="eyebrow">${t('learn.scorecard.title')}</span><h1>${t('nav.scorecard')}</h1></div></header>
      <p class="muted lead">${t('score.lead')}</p>
      <form class="add-row" data-onsubmit="add">
        <input name="text" placeholder="${t('score.ph')}" autocomplete="off" maxlength="140" required>
        <button class="btn primary" type="submit">${icon('plus', 18)}<span class="hide-sm">${t('common.add')}</span></button>
      </form>
      ${list.length ? html`
        <div class="score-summary">
          <span class="pill good">${icon('plus', 14)} ${count('+')}</span>
          <span class="pill">${icon('equal', 14)} ${count('=')}</span>
          <span class="pill bad">${icon('minus', 14)} ${count('-')}</span>
        </div>
        <ol class="card list score-list">${list.map((i, idx) => html`
          <li class="score-row r${i.rating === '+' ? 'p' : i.rating === '-' ? 'm' : 'e'}">
            <span class="score-n">${idx + 1}</span>
            <button class="score-text" data-act="edit" data-id="${i.id}">${i.text}</button>
            <div class="tri" role="group" aria-label="${t('score.rate')}">
              <button class="${i.rating === '+' ? 'on' : ''}" data-act="rate" data-id="${i.id}" data-v="+" aria-label="${t('score.good')}">${icon('plus', 16)}</button>
              <button class="${i.rating === '=' ? 'on' : ''}" data-act="rate" data-id="${i.id}" data-v="=" aria-label="${t('score.neutral')}">${icon('equal', 16)}</button>
              <button class="${i.rating === '-' ? 'on' : ''}" data-act="rate" data-id="${i.id}" data-v="-" aria-label="${t('score.bad')}">${icon('minus', 16)}</button>
            </div>
            <button class="icon-btn" data-act="menu" data-id="${i.id}" aria-label="${t('common.more')}">${icon('more', 18)}</button>
          </li>`)}</ol>
        <p class="muted small">${t('score.hint')}</p>` : html`
        <div class="empty"><div class="empty-icon">${icon('clipboard', 30)}</div><p class="muted">${t('score.empty')}</p>
          <div class="chips center">${t('score.examples').split('|').map((x) => html`<button class="chip" data-act="example" data-v="${x}">${x}</button>`)}</div></div>`}`;
  },
  mount(root) {
    if (matchMedia('(pointer: fine)').matches) root.querySelector('.add-row input')?.focus({ preventScroll: true });
  },
  actions: {
    add(form) {
      const text = form.text.value.trim();
      if (!text) return;
      put('scorecard', { id: uid('s'), text, rating: '=', order: Date.now() });
      requestAnimationFrame(() => document.querySelector('.add-row input')?.focus());
    },
    example(el) { put('scorecard', { id: uid('s'), text: el.dataset.v, rating: '=', order: Date.now() }); },
    rate(el) {
      const i = state.scorecard[el.dataset.id];
      put('scorecard', { ...i, rating: el.dataset.v });
    },
    edit(el) {
      const i = state.scorecard[el.dataset.id];
      sheet(html`<form><h3 class="sheet-title">${t('common.edit')}</h3>
        <label class="field"><input name="text" value="${i.text}" autofocus maxlength="140"></label>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-sheet-act="close">${t('common.cancel')}</button><button class="btn primary">${t('common.save')}</button></div></form>`.toString(),
      { actions: { submit: (f) => { const v = f.text.value.trim(); if (v) put('scorecard', { ...i, text: v }); } } });
    },
    menu(el, e, app) {
      const i = state.scorecard[el.dataset.id];
      const list = items();
      const idx = list.findIndex((x) => x.id === i.id);
      const swap = (j) => {
        const o = list[j];
        if (!o) return;
        batch(() => { put('scorecard', { ...i, order: o.order }); put('scorecard', { ...o, order: i.order }); });
      };
      sheet(html`<h3 class="sheet-title">${i.text}</h3><div class="menu">
        ${i.rating === '-' ? html`<button class="menu-item" data-sheet-act="break">${icon('shield', 20)}<span><strong>${t('score.toBreak')}</strong><small>${t('score.toBreakSub')}</small></span></button>` : ''}
        ${i.rating !== '-' ? html`<button class="menu-item" data-sheet-act="stack">${icon('link', 20)}<span><strong>${t('score.toStack')}</strong><small>${t('score.toStackSub')}</small></span></button>` : ''}
        ${idx > 0 ? html`<button class="menu-item" data-sheet-act="up">${icon('arrowUp', 20)}<span><strong>${t('common.moveUp')}</strong></span></button>` : ''}
        ${idx < list.length - 1 ? html`<button class="menu-item" data-sheet-act="down">${icon('arrowDown', 20)}<span><strong>${t('common.moveDown')}</strong></span></button>` : ''}
        <button class="menu-item danger" data-sheet-act="del">${icon('trash', 20)}<span><strong>${t('common.delete')}</strong></span></button></div>`.toString(), {
        actions: {
          up: () => swap(idx - 1),
          down: () => swap(idx + 1),
          del: () => { remove('scorecard', i.id); toast(t('common.deleted')); },
          break: async () => { const { presetWizard } = await import('./wizard.js'); presetWizard({ kind: 'break', name: i.text }); app.go('new/break'); },
          stack: async () => { const { presetWizard } = await import('./wizard.js'); presetWizard({ cue: { time: '', place: '', afterHabitId: '', afterText: i.text } }); app.go('new'); },
        },
      });
    },
  },
};
