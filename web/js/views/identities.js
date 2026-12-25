import { html, todayKey, addDays, uid } from '../util.js';
import { t } from '../i18n.js';
import { state, put } from '../store.js';
import { identities, habitsOf, votesFor, totalVotes, isSuccess, getCheck, deleteIdentity, COLORS, EMOJIS } from '../domain.js';
import { arch } from '../charts.js';
import { icon, sheet, confirmDialog, toast, countUp, emojiPicker, colorPicker } from '../ui.js';

function votesPerDay(identityId, days, today) {
  const hs = habitsOf(identityId);
  return Array.from({ length: days }, (_, i) => {
    const k = addDays(today, i - days + 1);
    return hs.reduce((n, h) => n + (isSuccess(getCheck(h.id, k)) ? 1 : 0), 0);
  });
}

function editSheet(idn, app) {
  const cur = idn || { id: uid('i'), statement: '', emoji: '', color: COLORS[identities().length % COLORS.length], createdAt: new Date().toISOString() };
  let emoji = cur.emoji, color = cur.color;
  const sugg = t('wizard.identitySuggestions').split('|');
  sheet(html`
    <form>
      <h3 class="sheet-title">${idn ? t('you.edit') : t('you.add')}</h3>
      <p class="muted small">${t('wizard.identityLead')}</p>
      <label class="field"><span>${t('you.statement')}</span><input name="statement" required value="${cur.statement}" placeholder="${t('wizard.identityPh')}" autofocus autocomplete="off"></label>
      <div class="chips">${sugg.map((x) => html`<button type="button" class="chip" data-sheet-act="sugg" data-v="${x}">${x}</button>`)}</div>
      <label class="field"><span>${t('you.evidence')}</span><textarea name="why" rows="2" placeholder="${t('you.evidencePh')}">${cur.why || ''}</textarea></label>
      <div class="field"><span>${t('wizard.look')}</span><div class="emoji-host">${emojiPicker(['', ...EMOJIS.slice(0, 23)], emoji)}</div><div class="color-host">${colorPicker(COLORS, color)}</div></div>
      <div class="sheet-actions">
        <button type="button" class="btn ghost" data-sheet-act="close">${t('common.cancel')}</button>
        <button class="btn primary" type="submit">${t('common.save')}</button>
      </div>
    </form>`.toString(), {
    onMount: (s) => {
      s.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'pick-emoji') { emoji = b.dataset.v; s.querySelectorAll('.emoji-opt').forEach((x) => x.classList.toggle('on', x === b)); }
        if (b.dataset.act === 'pick-color') { color = b.dataset.v; s.querySelectorAll('.color-opt').forEach((x) => x.classList.toggle('on', x === b)); }
      });
    },
    actions: {
      sugg: (b, s) => { s.querySelector('[name=statement]').value = b.dataset.v; return true; },
      submit: (form) => {
        const statement = form.statement.value.trim();
        if (!statement) return true;
        put('identities', { ...cur, statement, why: form.why.value.trim(), emoji, color });
        toast(t('common.saved'));
      },
    },
  });
}

export default {
  tab: 'you',
  title: () => t('nav.you'),
  render() {
    const today = todayKey();
    const ids = identities();
    const total = totalVotes();
    return html`
      <header class="page-head">
        <div><span class="eyebrow">${t('you.eyebrow')}</span><h1>${t('you.title')}</h1></div>
        <button class="btn primary" data-act="add">${icon('plus', 18)} <span>${t('you.add')}</span></button>
      </header>
      <section class="votes-hero">
        <div class="votes-arch">${arch()}<div class="votes-n" data-count="${total}">${total}</div></div>
        <div class="votes-l">${t('you.totalVotes')}</div>
        <p class="muted">${t('you.lead')}</p>
      </section>
      ${!ids.length ? html`<div class="empty"><div class="empty-icon">${icon('user', 30)}</div><p class="muted">${t('you.none')}</p><button class="btn primary" data-act="add">${icon('plus', 18)} ${t('you.add')}</button></div>` : ''}
      <div class="id-grid">
        ${ids.map((i) => {
          const v = votesFor(i.id);
          const hs = habitsOf(i.id);
          const per = votesPerDay(i.id, 30, today);
          const max = Math.max(1, ...per);
          return html`
            <article class="id-card" style="--c:${i.color || 'var(--accent)'}">
              <div class="id-card-top">
                <span class="id-emoji ${i.emoji ? '' : 'dot'}">${i.emoji}</span>
                <button class="icon-btn" data-act="menu" data-id="${i.id}" aria-label="${t('common.more')}">${icon('more', 18)}</button>
              </div>
              <h3>${i.statement}</h3>
              ${i.why ? html`<p class="muted small">${i.why}</p>` : ''}
              <div class="id-votes"><b>${v}</b> <span>${t('you.votes', { n: v })}</span></div>
              <div class="vote-bars" aria-hidden="true">${per.map((n) => html`<i style="--h:${n / max}" class="${n ? 'on' : ''}"></i>`)}</div>
              <div class="muted small">${t('you.last30')}</div>
              <div class="chips">${hs.map((h) => html`<a class="chip" href="#/habit/${h.id}">${h.emoji} ${h.name}</a>`)}
                <a class="chip add" href="#/new" data-act="new-for" data-id="${i.id}">${icon('plus', 14)} ${t('you.addHabit')}</a></div>
            </article>`;
        })}
      </div>
      <div class="callout">${icon('user', 18)}<p><strong>${t('learn.identity.title')}.</strong> ${t('learn.identity.body')}</p></div>`;
  },
  mount(root, p, app) {
    if (app.flash.enter) root.querySelectorAll('[data-count]').forEach((n) => countUp(n, Number(n.dataset.count), 1200));
  },
  actions: {
    add(el, e, app) { editSheet(null, app); },
    async 'new-for'(el, e, app) {
      e.preventDefault();
      const { presetWizard } = await import('./wizard.js');
      presetWizard({ identityId: el.dataset.id });
      app.go('new');
    },
    menu(el, e, app) {
      const i = state.identities[el.dataset.id];
      sheet(html`
        <h3 class="sheet-title">${i.statement}</h3>
        <div class="menu">
          <button class="menu-item" data-sheet-act="edit">${icon('edit', 20)}<span><strong>${t('common.edit')}</strong></span></button>
          <button class="menu-item danger" data-sheet-act="del">${icon('trash', 20)}<span><strong>${t('common.delete')}</strong><small>${t('you.deleteSub')}</small></span></button>
        </div>`.toString(), {
        actions: {
          edit: () => { setTimeout(() => editSheet(i, app), 330); },
          del: () => {
            setTimeout(async () => {
              if (await confirmDialog({ title: t('you.deleteTitle'), body: t('you.deleteSub'), confirm: t('common.delete'), danger: true })) deleteIdentity(i);
            }, 330);
          },
        },
      });
    },
  },
};
