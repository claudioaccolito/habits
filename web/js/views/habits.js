import { html, todayKey, addDays } from '../util.js';
import { t } from '../i18n.js';
import { state } from '../store.js';
import { habits, streak, rate, dayResult, identities } from '../domain.js';
import { icon } from '../ui.js';
import { sparkDots } from '../charts.js';

let showArchived = false;

function row(h, today) {
  const st = streak(h, today);
  const r = rate(h, 30, today);
  const last = Array.from({ length: 14 }, (_, i) => dayResult(h, addDays(today, i - 13), today));
  return html`
    <a class="hrow" href="#/habit/${h.id}" style="--c:${h.color}">
      <span class="hemoji">${h.emoji}</span>
      <div class="hrow-main">
        <div class="hrow-title"><strong>${h.name}</strong>${h.kind === 'break' ? html`<span class="tag bad">${t('habits.breaking')}</span>` : ''}</div>
        ${sparkDots(last)}
      </div>
      <div class="hrow-stats">
        <span class="streak ${st >= 7 ? 'hot' : ''}">${icon('flame', 14)}${st}</span>
        <span class="muted small">${r === null ? '–' : Math.round(r * 100) + '%'}</span>
      </div>
      ${icon('right', 18, 'muted')}
    </a>`;
}

export default {
  tab: 'habits',
  title: () => t('nav.habits'),
  render() {
    const today = todayKey();
    const list = habits({ archived: showArchived });
    const archivedCount = habits({ archived: true }).length;
    const ids = identities();
    const groups = [...ids.map((i) => [i, list.filter((h) => h.identityId === i.id)]), [null, list.filter((h) => !h.identityId || !state.identities[h.identityId])]].filter(([, l]) => l.length);
    return html`
      <header class="page-head">
        <div><span class="eyebrow">${t('habits.eyebrow')}</span><h1>${t('nav.habits')}</h1></div>
        <div class="row gap">
          <a class="btn ghost hide-sm" href="#/new/break">${icon('shield', 18)} ${t('habits.newBreak')}</a>
          <a class="btn primary" href="#/new">${icon('plus', 18)} <span>${t('habits.new')}</span></a>
        </div>
      </header>
      <div class="seg">
        <button class="${!showArchived ? 'on' : ''}" data-act="tab" data-v="0">${t('habits.active')}</button>
        <button class="${showArchived ? 'on' : ''}" data-act="tab" data-v="1">${t('habits.archived')}${archivedCount ? ` (${archivedCount})` : ''}</button>
      </div>
      ${!list.length ? html`
        <div class="empty"><div class="empty-icon">${icon(showArchived ? 'archive' : 'sparkle', 30)}</div>
          <p class="muted">${showArchived ? t('habits.noArchived') : t('habits.none')}</p>
          ${showArchived ? '' : html`<a class="btn primary" href="#/new">${icon('plus', 18)} ${t('habits.new')}</a>`}</div>` : ''}
      ${groups.map(([idn, l]) => html`
        <section class="hgroup">
          <h3 class="group-title">${idn ? html`${idn.emoji ? html`<span>${idn.emoji}</span>` : html`<span class="id-dot" style="--c:${idn.color}"></span>`} ${idn.statement}` : html`${icon('layers', 16)} ${t('habits.noIdentity')}`}</h3>
          <div class="card list">${l.map((h) => row(h, today))}</div>
        </section>`)}
      <a class="btn ghost block show-sm" href="#/new/break">${icon('shield', 18)} ${t('habits.newBreak')}</a>
      <div class="callout">
        ${icon('layers', 18)}
        <p><strong>${t('learn.systems.title')}.</strong> ${t('learn.systems.body')}</p>
      </div>`;
  },
  actions: {
    tab(el, e, app) { showArchived = el.dataset.v === '1'; app.rerender(); },
  },
};
