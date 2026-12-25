import { html, todayKey, addDays, startOfWeek, parseKey, download, lcFirst } from '../util.js';
import { t, fmtDate, lang, weekdayNames } from '../i18n.js';
import { state, put, settings } from '../store.js';
import { streak, bestStreak, reps, rate, dayResult, goldilocks, deleteHabit, pactFor, habitICS, ALL_DAYS } from '../domain.js';
import { icon, confirmDialog, toast, countUp } from '../ui.js';
import { heatmap, habitLine } from '../charts.js';
import { LAWS } from '../principles.js';

function heat(h, today) {
  const ws = settings().weekStart ?? 1;
  const weeks = 26;
  const start = startOfWeek(addDays(today, -(weeks - 1) * 7), ws);
  const cells = [];
  const months = [];
  let lastMonth = -1;
  for (let i = 0; i < weeks * 7; i++) {
    const k = addDays(start, i);
    if (i % 7 === 0) {
      const m = parseKey(k).getMonth();
      if (m !== lastMonth) { months.push({ col: i / 7, label: parseKey(k).toLocaleDateString(lang(), { month: 'short' }) }); lastMonth = m; }
    }
    if (k > today) { cells.push({ key: k, v: 'future' }); continue; }
    const r = dayResult(h, k, today);
    const v = r === 'success' ? 1 : r === 'min' ? 0.55 : r === 'skip' ? 'skip' : r === 'off' ? 'off' : 0;
    cells.push({ key: k, v, today: k === today, title: `${fmtDate(k, { day: 'numeric', month: 'short' })} · ${t('result.' + r)}` });
  }
  return heatmap(cells, { color: h.color, monthLabels: months });
}

function lawCards(h) {
  const isBreak = h.kind === 'break';
  const after = h.cue?.afterHabitId ? state.habits[h.cue.afterHabitId]?.name : h.cue?.afterText;
  const items = isBreak ? [
    [LAWS[0], h.invert?.invisible, after && t('wizard.trigger') + ': ' + after],
    [LAWS[1], h.invert?.unattractive, h.invert?.replace && t('wizard.replace') + ': ' + h.invert.replace],
    [LAWS[2], h.invert?.difficult],
    [LAWS[3], h.invert?.unsatisfying],
  ] : [
    [LAWS[0], [h.cue?.time && t('wizard.intention', { x: lcFirst(h.name), time: h.cue.time, place: h.cue.place || '…' }), after && t('wizard.stack', { after, x: lcFirst(h.name) })].filter(Boolean).join(' '), h.easy?.prep && `${t('wizard.prep')}: ${h.easy.prep}`],
    [LAWS[1], h.attractive?.bundle, [h.attractive?.reframe, h.attractive?.why].filter(Boolean).join(' · ')],
    [LAWS[2], h.easy?.twoMin && `${t('wizard.twoMinShort')}: ${h.easy.twoMin}`, h.easy?.full && `${t('wizard.full')}: ${h.easy.full}`],
    [LAWS[3], h.satisfying?.reward, t('habit.trackerAlways')],
  ];
  return html`<div class="laws">${items.map(([law, main, sub]) => html`
    <div class="law-card ${main ? '' : 'empty'}" style="--c:${law.color}">
      <div class="law-card-head"><span class="law-badge sm">${icon(law.icon, 14)}</span><span class="eyebrow">${t('wizard.law', { n: law.n })}</span></div>
      <strong>${t(isBreak ? `wizard.inv.${law.key}.title` : `law.${law.key}.title`)}</strong>
      <p>${main || html`<a href="#/edit/${h.id}" class="link">${t('habit.addLaw')}</a>`}</p>
      ${sub ? html`<small class="muted">${sub}</small>` : ''}
    </div>`)}</div>`;
}

export default {
  tab: 'habits',
  title: (p) => state.habits[p.id]?.name || '',
  render({ id }) {
    const h = state.habits[id];
    if (!h) return html`<div class="empty"><p>${t('habit.notFound')}</p><a class="btn" href="#/habits">${t('nav.habits')}</a></div>`;
    const today = todayKey();
    const idn = state.identities[h.identityId];
    const st = streak(h, today), best = bestStreak(h, today), n = reps(h), r30 = rate(h, 30, today);
    const g = goldilocks(h, today);
    const pact = pactFor(h.id);
    const notes = Object.values(state.checkins).filter((c) => c.habitId === h.id && c.note).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    const names = weekdayNames('short');
    const days = h.days?.length ? h.days : ALL_DAYS;
    return html`
      <div class="detail" style="--c:${h.color}">
        <header class="detail-top">
          <a class="icon-btn" href="#/habits" aria-label="${t('common.back')}">${icon('left', 22)}</a>
          <div class="row gap">
            <a class="icon-btn" href="#/edit/${h.id}" aria-label="${t('common.edit')}">${icon('edit', 20)}</a>
            <button class="icon-btn" data-act="more" aria-label="${t('common.more')}">${icon('more', 20)}</button>
          </div>
        </header>
        <section class="detail-hero">
          <div class="detail-title"><div class="detail-emoji">${h.emoji}</div><h1>${h.name}</h1></div>
          <div class="row gap wrap">
            ${idn ? html`<a class="id-chip" href="#/you">${icon('user', 13)} ${idn.statement}</a>` : ''}
            ${h.kind === 'break' ? html`<span class="tag bad">${t('habits.breaking')}</span>` : ''}
            ${h.archived ? html`<span class="tag">${t('habits.archivedOne')}</span>` : ''}
            <span class="tag">${days.length === 7 ? t('wizard.everyDay') : days.map((d) => names[d]).join(' ')}</span>
          </div>
        </section>

        <section class="stat-grid">
          <div class="stat"><span class="stat-n">${icon('flame', 18)}<b data-count="${st}">${st}</b></span><span class="stat-l">${t('habit.streak')}</span></div>
          <div class="stat"><span class="stat-n"><b data-count="${best}">${best}</b></span><span class="stat-l">${t('habit.best')}</span></div>
          <div class="stat"><span class="stat-n"><b data-count="${n}">${n}</b></span><span class="stat-l">${h.kind === 'break' ? t('habit.cleanDays') : t('habit.votes')}</span></div>
          <div class="stat"><span class="stat-n"><b>${r30 === null ? '–' : Math.round(r30 * 100) + '%'}</b></span><span class="stat-l">${t('habit.rate30')}</span></div>
        </section>

        ${g ? html`<div class="banner info"><div class="banner-icon">${icon('target', 20)}</div><div><strong>${g === 'up' ? t('gold.upTitle', { x: h.name }) : t('gold.downTitle', { x: h.name })}</strong><p>${g === 'up' ? t('gold.upBody') : t('gold.downBody')}</p><div class="banner-actions"><a class="btn sm primary" href="#/edit/${h.id}">${g === 'up' ? t('gold.levelUp') : t('gold.makeEasier')}</a></div></div></div>` : ''}

        <section class="card pad">
          <div class="card-head"><h3>${t('habit.history')}</h3><span class="muted small">${t('habit.last26')}</span></div>
          <div class="heat-wrap">${heat(h, today)}</div>
          <div class="legend small muted"><span><i class="lg-box" style="background:var(--c)"></i>${t('result.success')}</span><span><i class="lg-box" style="background:color-mix(in srgb, var(--c) 50%, var(--track))"></i>${t('result.min')}</span><span><i class="lg-box skip"></i>${t('result.skip')}</span><span><i class="lg-box miss"></i>${t('result.fail')}</span></div>
        </section>

        ${h.kind !== 'break' ? html`
        <section class="card pad">
          <div class="card-head"><h3>${t('habit.lineTitle')}</h3><span class="muted small">${t('habit.reps', { n })}</span></div>
          ${habitLine(n, { label: t('habit.lineThreshold') })}
          <p class="muted small">${t('habit.lineBody')}</p>
        </section>` : ''}

        <h3 class="section-title">${h.kind === 'break' ? t('habit.lawsBreak') : t('habit.laws')}</h3>
        ${lawCards(h)}

        <section class="card pad pact-cta">
          ${pact ? html`
            <div class="row gap"><span class="law-badge" style="--c:var(--ok)">${icon('pen', 18)}</span>
              <div class="grow"><strong>${t('pact.signedOn', { d: fmtDate(pact.signedAt.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' }) })}</strong><p class="muted small">${pact.text}</p></div>
              <a class="btn sm ghost" href="#/pact/${h.id}">${t('pact.view')}</a></div>` : html`
            <div class="row gap"><span class="law-badge" style="--c:var(--accent)">${icon('pen', 18)}</span>
              <div class="grow"><strong>${t('pact.ctaTitle')}</strong><p class="muted small">${t('pact.ctaBody')}</p></div>
              <a class="btn sm primary" href="#/pact/${h.id}">${t('pact.sign')}</a></div>`}
        </section>

        ${notes.length ? html`
          <section class="card pad">
            <h3>${t('habit.notes')}</h3>
            <ul class="notes">${notes.map((c) => html`<li><span class="muted small">${fmtDate(c.date, { day: 'numeric', month: 'short' })}</span><p>${c.note}</p></li>`)}</ul>
          </section>` : ''}

        <div class="detail-actions">
          ${h.cue?.time ? html`<button class="btn ghost" data-act="ics">${icon('calendar', 18)} ${t('habit.calendar')}</button>` : ''}
          <a class="btn ghost" href="#/edit/${h.id}">${icon('edit', 18)} ${t('common.edit')}</a>
        </div>
        <p class="muted small center">${t('habit.since', { d: fmtDate(h.startDate, { day: 'numeric', month: 'long', year: 'numeric' }) })}</p>
      </div>`;
  },
  mount(root, params, app) {
    root.querySelectorAll('.heat-wrap').forEach((w) => { w.scrollLeft = w.scrollWidth; });
    if (app.flash.enter) root.querySelectorAll('[data-count]').forEach((n) => countUp(n, Number(n.dataset.count), 700));
  },
  actions: {
    ics(el, e, app) {
      const h = state.habits[app.params.id];
      const desc = [h.cue?.place && `${t('wizard.place')}: ${h.cue.place}`, h.easy?.twoMin && `${t('wizard.twoMinShort')}: ${h.easy.twoMin}`].filter(Boolean).join('\n');
      download(`${h.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'habit'}.ics`, habitICS(h, `${h.emoji} ${h.name}`, desc), 'text/calendar');
      toast(t('habit.calendarDone'));
    },
    async more(el, e, app) {
      const h = state.habits[app.params.id];
      const { sheet } = await import('../ui.js');
      sheet(html`
        <div class="sheet-head"><span class="hemoji big">${h.emoji}</span><h3 class="sheet-title">${h.name}</h3></div>
        <div class="menu">
          <button class="menu-item" data-sheet-act="edit">${icon('edit', 20)}<span><strong>${t('common.edit')}</strong></span></button>
          ${h.cue?.time ? html`<button class="menu-item" data-sheet-act="ics">${icon('calendar', 20)}<span><strong>${t('habit.calendar')}</strong><small>${t('habit.calendarSub')}</small></span></button>` : ''}
          <button class="menu-item" data-sheet-act="pact">${icon('pen', 20)}<span><strong>${t('pact.title')}</strong></span></button>
          <button class="menu-item" data-sheet-act="archive">${icon('archive', 20)}<span><strong>${h.archived ? t('habit.unarchive') : t('habit.archive')}</strong><small>${t('habit.archiveSub')}</small></span></button>
          <button class="menu-item danger" data-sheet-act="delete">${icon('trash', 20)}<span><strong>${t('common.delete')}</strong><small>${t('habit.deleteSub')}</small></span></button>
        </div>`.toString(), {
        actions: {
          edit: () => app.go(`edit/${h.id}`),
          ics: () => this.ics(el, e, app),
          pact: () => app.go(`pact/${h.id}`),
          archive: () => { put('habits', { ...h, archived: !h.archived }); toast(h.archived ? t('habit.unarchived') : t('habit.archived')); },
          delete: async () => {
            setTimeout(async () => {
              if (await confirmDialog({ title: t('habit.deleteTitle', { x: h.name }), body: t('habit.deleteBody'), confirm: t('common.delete'), danger: true })) {
                deleteHabit(h);
                toast(t('habit.deleted'));
                app.go('habits');
              }
            }, 330);
          },
        },
      });
    },
  },
};
