import { html, todayKey, addDays, startOfWeek, parseKey } from '../util.js';
import { t, weekdayNames, lang, fmtDate } from '../i18n.js';
import { settings } from '../store.js';
import { habits, compoundSeries, totalVotes, perfectDayStreak, weekdayRates, rate, dayProgress, streak, firstDay } from '../domain.js';
import { icon, countUp } from '../ui.js';
import { compoundChart, bars, heatmap, plateauChart } from '../charts.js';
import { daysBetween } from '../util.js';

function overallHeat(today) {
  const ws = settings().weekStart ?? 1;
  const weeks = 26;
  const start = startOfWeek(addDays(today, -(weeks - 1) * 7), ws);
  const cells = [];
  const months = [];
  let lm = -1;
  for (let i = 0; i < weeks * 7; i++) {
    const k = addDays(start, i);
    if (i % 7 === 0) { const m = parseKey(k).getMonth(); if (m !== lm) { months.push({ col: i / 7, label: parseKey(k).toLocaleDateString(lang(), { month: 'short' }) }); lm = m; } }
    if (k > today) { cells.push({ key: k, v: 'future' }); continue; }
    const p = dayProgress(k, today);
    cells.push({ key: k, v: p.total ? p.pct : 'off', today: k === today, title: `${fmtDate(k, { day: 'numeric', month: 'short' })} · ${p.done}/${p.total}` });
  }
  return heatmap(cells, { monthLabels: months });
}

export default {
  tab: 'insights',
  title: () => t('nav.insights'),
  render() {
    const today = todayKey();
    const hs = habits();
    if (!hs.length) {
      return html`<header class="page-head"><div><h1>${t('nav.insights')}</h1></div></header>
        <div class="empty"><div class="empty-icon">${icon('chart', 30)}</div><p class="muted">${t('insights.empty')}</p><a class="btn primary" href="#/new">${t('habits.new')}</a></div>`;
    }
    const series = compoundSeries(today);
    const cur = series[series.length - 1]?.v ?? 1;
    const days = daysBetween(firstDay(), today) + 1;
    const ideal = Math.pow(1.01, Math.max(0, days - 1));
    const wr = weekdayRates(today);
    const ws = settings().weekStart ?? 1;
    const order = [0, 1, 2, 3, 4, 5, 6].map((i) => (i + ws) % 7);
    const names = weekdayNames('short');
    const best = wr.reduce((bi, v, i) => (v !== null && (bi < 0 || v > wr[bi]) ? i : bi), -1);
    const r30 = (() => { let ok = 0, n = 0; for (let i = 1; i <= 30; i++) { const p = dayProgress(addDays(today, -i), today); ok += p.done; n += p.total; } return n ? ok / n : null; })();
    const ranked = hs.map((h) => ({ h, r: rate(h, 30, today), s: streak(h, today) })).sort((a, b) => (b.r ?? -1) - (a.r ?? -1));
    const yearProj = Math.pow(1.01, 365);
    return html`
      <header class="page-head"><div><span class="eyebrow">${t('insights.eyebrow')}</span><h1>${t('nav.insights')}</h1></div></header>

      <section class="tiles">
        <div class="tile"><span class="tile-n" data-count="${totalVotes()}">${totalVotes()}</span><span class="tile-l">${t('insights.votes')}</span></div>
        <div class="tile"><span class="tile-n">${r30 === null ? '–' : Math.round(r30 * 100) + '%'}</span><span class="tile-l">${t('insights.consistency')}</span></div>
        <div class="tile"><span class="tile-n">${perfectDayStreak(today)}</span><span class="tile-l">${t('insights.perfectStreak')}</span></div>
        <div class="tile"><span class="tile-n">${cur >= 1 ? '+' : ''}${((cur - 1) * 100).toFixed(1)}%</span><span class="tile-l">${t('insights.compound')}</span></div>
      </section>

      <section class="card pad">
        <div class="card-head"><div><h3>${t('insights.curveTitle')}</h3><p class="muted small">${t('insights.curveSub', { d: days })}</p></div></div>
        ${compoundChart(series, { labels: { up: t('insights.up', { x: ideal.toFixed(2) }), down: t('insights.down') } })}
        <p class="muted small">${t('insights.curveBody', { x: yearProj.toFixed(1) })}</p>
      </section>

      <div class="grid-2">
        <section class="card pad">
          <h3>${t('insights.weekday')}</h3>
          ${bars(order.map((i) => wr[i]), order.map((i) => names[i]), { highlight: order.indexOf(best) })}
          <p class="muted small">${best >= 0 ? t('insights.bestDay', { d: weekdayNames('long')[best] }) : t('insights.notEnough')}</p>
        </section>
        <section class="card pad">
          <h3>${t('learn.plateau.title')}</h3>
          ${plateauChart({ labels: { valley: t('insights.valley'), results: t('insights.results'), expect: t('insights.expect') } })}
          <p class="muted small">${t('learn.plateau.body')}</p>
        </section>
      </div>

      <section class="card pad">
        <div class="card-head"><h3>${t('insights.heatTitle')}</h3><span class="muted small">${t('habit.last26')}</span></div>
        <div class="heat-wrap">${overallHeat(today)}</div>
      </section>

      <section class="card pad">
        <h3>${t('insights.ranking')}</h3>
        <div class="rank">${ranked.map(({ h, r, s }) => html`
          <a class="rank-row" href="#/habit/${h.id}" style="--c:${h.color}">
            <span class="hemoji">${h.emoji}</span>
            <span class="rank-name">${h.name}</span>
            <span class="rank-bar"><i style="width:${Math.round((r ?? 0) * 100)}%"></i></span>
            <span class="rank-v">${r === null ? '–' : Math.round(r * 100) + '%'}</span>
            <span class="streak small ${s >= 7 ? 'hot' : ''}">${icon('flame', 12)}${s}</span>
          </a>`)}</div>
      </section>`;
  },
  mount(root, p, app) {
    root.querySelectorAll('.heat-wrap').forEach((w) => { w.scrollLeft = w.scrollWidth; });
    if (app.flash.enter) root.querySelectorAll('[data-count]').forEach((n) => countUp(n, Number(n.dataset.count)));
  },
  actions: {},
};
