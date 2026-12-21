import { html, todayKey, addDays, isoWeek, startOfWeek } from '../util.js';
import { t, fmtDate } from '../i18n.js';
import { state, put, settings } from '../store.js';
import { dayProgress, habits, rate } from '../domain.js';
import { icon, toast } from '../ui.js';

const PROMPTS = {
  week: ['wins', 'misses', 'learned', 'identity', 'easier'],
  year: ['wins', 'misses', 'learned', 'values', 'integrity', 'standard'],
};

function weekStats(today) {
  const ws = settings().weekStart ?? 1;
  const start = startOfWeek(today, ws);
  let done = 0, total = 0, votes = 0;
  for (let i = 0; i < 7; i++) {
    const k = addDays(start, i);
    if (k > today) break;
    const p = dayProgress(k, today);
    done += p.done; total += p.total; votes += p.done;
  }
  return { pct: total ? done / total : null, votes, start };
}

function yearStats(today) {
  const y = today.slice(0, 4);
  let done = 0, total = 0;
  for (let k = `${y}-01-01`; k <= today; k = addDays(k, 1)) { const p = dayProgress(k, today); done += p.done; total += p.total; }
  return { pct: total ? done / total : null, votes: done };
}

export default {
  tab: 'more',
  live: false,
  title: () => t('nav.review'),
  render({ kind = 'week' }) {
    const today = todayKey();
    const isYear = kind === 'year';
    const period = isYear ? today.slice(0, 4) : isoWeek(today);
    const id = `${isYear ? 'y' : 'w'}_${period}`;
    const doc = state.reviews[id] || {};
    const st = isYear ? yearStats(today) : weekStats(today);
    const best = habits().map((h) => [h, rate(h, isYear ? 365 : 7, today)]).filter(([, r]) => r !== null).sort((a, b) => b[1] - a[1])[0];
    const history = Object.values(state.reviews).filter((r) => r.kind === kind && r.id !== id).sort((a, b) => b.period.localeCompare(a.period));
    return html`
      <header class="page-head"><div><span class="eyebrow">${t('learn.review.title')}</span><h1>${t('nav.review')}</h1></div></header>
      <div class="seg">
        <a class="${!isYear ? 'on' : ''}" href="#/review/week">${t('review.weekly')}</a>
        <a class="${isYear ? 'on' : ''}" href="#/review/year">${t('review.yearly')}</a>
      </div>
      <p class="muted lead">${isYear ? t('review.yearLead') : t('review.weekLead')}</p>
      <section class="tiles three">
        <div class="tile"><span class="tile-n">${st.pct === null ? '–' : Math.round(st.pct * 100) + '%'}</span><span class="tile-l">${t('review.completion')}</span></div>
        <div class="tile"><span class="tile-n">${st.votes}</span><span class="tile-l">${t('insights.votes')}</span></div>
        <div class="tile"><span class="tile-n small">${best ? `${best[0].emoji} ${Math.round(best[1] * 100)}%` : '–'}</span><span class="tile-l">${best ? best[0].name : t('review.best')}</span></div>
      </section>
      <form class="card pad review-form" data-onsubmit="save" data-id="${id}" data-kind="${kind}" data-period="${period}">
        <div class="card-head"><h3>${isYear ? t('review.yearOf', { y: period }) : t('review.weekOf', { d: fmtDate(weekStats(today).start, { day: 'numeric', month: 'long' }) })}</h3>
          ${doc.updatedAt ? html`<span class="muted small">${icon('check', 14)} ${t('review.savedAt', { d: fmtDate(doc.updatedAt.slice(0, 10), { day: 'numeric', month: 'short' }) })}</span>` : ''}</div>
        ${isYear ? html`<h4 class="sub-h">${t('review.annual')}</h4>` : ''}
        ${PROMPTS[kind].map((q, i) => html`
          ${isYear && i === 3 ? html`<h4 class="sub-h">${t('review.integrity')}</h4><p class="muted small">${t('review.integrityLead')}</p>` : ''}
          <label class="field"><span>${t(`review.q.${q}`)}</span><textarea name="${q}" rows="3" placeholder="${t(`review.ph.${q}`)}">${doc.answers?.[q] || ''}</textarea></label>`)}
        <button class="btn primary lg block" type="submit">${icon('check', 18)} ${t('common.save')}</button>
      </form>
      ${history.length ? html`
        <h3 class="section-title">${t('review.history')}</h3>
        ${history.map((r) => html`
          <details class="card pad past">
            <summary><strong>${r.kind === 'year' ? r.period : r.period.replace('-W', ' · ' + t('review.weekShort') + ' ')}</strong>${icon('down', 18)}</summary>
            ${PROMPTS[r.kind].filter((q) => r.answers?.[q]).map((q) => html`<div class="past-a"><span class="eyebrow">${t(`review.q.${q}`)}</span><p>${r.answers[q]}</p></div>`)}
          </details>`)}` : ''}`;
  },
  actions: {
    save(form, e, app) {
      const answers = {};
      for (const [k, v] of new FormData(form)) answers[k] = String(v).trim();
      put('reviews', { id: form.dataset.id, kind: form.dataset.kind, period: form.dataset.period, answers, createdAt: state.reviews[form.dataset.id]?.createdAt || new Date().toISOString() });
      toast(t('review.saved'));
      app.rerender();
    },
  },
};
