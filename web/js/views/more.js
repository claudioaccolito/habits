import { html } from '../util.js';
import { t } from '../i18n.js';
import { icon } from '../ui.js';
import { settings } from '../store.js';

const ITEMS = [
  ['scorecard', 'clipboard', 'nav.scorecard', 'more.scorecardSub'],
  ['review', 'mirror', 'nav.review', 'more.reviewSub'],
  ['learn', 'book', 'nav.learn', 'more.learnSub'],
  ['new/break', 'shield', 'habits.newBreak', 'more.breakSub'],
  ['settings', 'settings', 'nav.settings', 'more.settingsSub'],
];

export default {
  tab: 'more',
  title: () => t('nav.more'),
  render() {
    const s = settings();
    return html`
      <header class="page-head"><div><span class="eyebrow">${s.name || 'Habits'}</span><h1>${t('nav.more')}</h1></div></header>
      <div class="card list more-list">
        ${ITEMS.map(([p, ic, l, sub]) => html`
          <a class="more-item" href="#/${p}"><span class="more-icon">${icon(ic, 20)}</span><span class="grow"><strong>${t(l)}</strong><small class="muted">${t(sub)}</small></span>${icon('right', 18, 'muted')}</a>`)}
      </div>
      <p class="muted small center">${icon('lock', 14)} ${t('privacy.short')}</p>`;
  },
  actions: {},
};
