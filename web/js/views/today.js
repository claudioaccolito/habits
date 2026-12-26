import { html, raw, todayKey, addDays, parseKey, startOfWeek, daysBetween } from '../util.js';
import { t, fmtDate, lang } from '../i18n.js';
import { state, settings, saveSettings, put } from '../store.js';
import {
  habits, scheduledOn, orderForDay, timeBucket, dayResult, setCheck, getCheck, streak,
  dayProgress, votesOnDay, perfectDayStreak, missedInARow, goldilocks, isSuccess,
} from '../domain.js';
import { icon, sheet, celebrate, bigCelebration, toast, countUp, haptic } from '../ui.js';
import { ring, arches, arch } from '../charts.js';
import { principleOfTheDay } from '../principles.js';
import { LOCAL } from '../mode.js';
import { backupDue, exportBackup } from '../backup.js';

let selected = null; // date key, null = today

const sel = () => selected || todayKey();

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? t('today.night') : h < 12 ? t('today.morning') : h < 18 ? t('today.afternoon') : t('today.evening');
}

function intentionLine(h) {
  const bits = [];
  if (h.cue?.time) bits.push(html`<span>${icon('clock', 13)} ${h.cue.time}</span>`);
  if (h.cue?.place) bits.push(html`<span>${icon('pin', 13)} ${h.cue.place}</span>`);
  const after = h.cue?.afterHabitId ? state.habits[h.cue.afterHabitId]?.name : h.cue?.afterText;
  if (after) bits.push(html`<span>${icon('link', 13)} ${t('today.after', { x: after })}</span>`);
  return bits;
}

function card(h, depth, key, today) {
  const r = dayResult(h, key, today);
  const c = getCheck(h.id, key);
  const isBreak = h.kind === 'break';
  const st = streak(h, today);
  const stateCls = r === 'success' ? 'done' : r === 'min' ? 'done min' : r === 'skip' ? 'skipped' : r === 'fail' && c ? 'failed' : '';
  const sub = r === 'min' ? html`<span class="tag">${icon('zap', 12)} ${t('today.didTwoMin')}</span>`
    : r === 'skip' ? html`<span class="tag">${icon('moon', 12)} ${t('today.rest')}</span>`
      : c?.status === 'slip' ? html`<span class="tag bad">${t('today.slipped')}</span>` : '';
  return html`
    <div class="hcard ${stateCls} ${isBreak ? 'break' : ''}" style="--c:${h.color}" data-id="${h.id}" ${depth ? raw(`data-depth="${Math.min(depth, 3)}"`) : ''}>
      ${depth ? raw('<span class="stack-line" aria-hidden="true"></span>') : ''}
      <button class="hcheck" data-act="toggle" data-longpress="menu" data-id="${h.id}" aria-pressed="${String(r === 'success' || r === 'min')}" aria-label="${isBreak ? t('today.resisted') : t('today.markDone')}: ${h.name}">
        <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
          <circle cx="22" cy="22" r="19" class="hc-track"/>
          <circle cx="22" cy="22" r="19" class="hc-fill"/>
          ${isBreak ? raw('<path d="M22 12.5s7 2.2 7 3.5v6c0 5-7 8.5-7 8.5s-7-3.5-7-8.5v-6c0-1.3 7-3.5 7-3.5z" class="hc-icon" pathLength="30"/>') : raw('<path d="M14 22.5l5.5 5.5L30.5 17" class="hc-icon" pathLength="30"/>')}
        </svg>
      </button>
      <a class="hbody" href="#/habit/${h.id}">
        <div class="htitle"><span class="hemoji">${h.emoji}</span><span class="hname">${h.name}</span></div>
        <div class="hmeta">${sub || intentionLine(h)}</div>
        ${r === 'pending' && h.easy?.twoMin && !isBreak ? html`<div class="htwo">${icon('zap', 12)} ${t('today.twoMinShort')}: ${h.easy.twoMin}</div>` : ''}
      </a>
      <div class="hside">
        ${st > 0 ? html`<span class="streak ${st >= 7 ? 'hot' : ''}" title="${t('habit.streak')}">${icon('flame', 14)}${st}</span>` : ''}
        <button class="icon-btn" data-act="menu" data-id="${h.id}" aria-label="${t('common.more')}">${icon('more', 18)}</button>
      </div>
    </div>`;
}

function weekStrip(key, today) {
  const ws = settings().weekStart ?? 1;
  const start = startOfWeek(key, ws);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const canNext = addDays(start, 7) <= today;
  return html`
    <div class="weekstrip">
      <button class="icon-btn" data-act="week" data-d="-7" aria-label="${t('common.prev')}">${icon('left', 18)}</button>
      ${days.map((k) => {
        const future = k > today;
        const p = future ? { pct: 0, total: 0 } : dayProgress(k, today);
        const d = parseKey(k);
        return html`<button class="wday ${k === key ? 'on' : ''} ${k === today ? 'is-today' : ''} ${p.total && p.pct === 1 ? 'perfect' : ''}" data-act="day" data-k="${k}" ${future ? raw('disabled') : ''}>
          <span class="wd">${d.toLocaleDateString(lang(), { weekday: 'narrow' })}</span>
          <span class="wnum">${p.total && !future ? (p.pct === 1 ? arch() : ring(p.pct, { size: 38, stroke: 2.5, color: 'var(--accent)' })) : ''}<b>${d.getDate()}</b></span>
        </button>`;
      })}
      <button class="icon-btn" data-act="week" data-d="7" ${canNext ? '' : raw('disabled')} aria-label="${t('common.next')}">${icon('right', 18)}</button>
    </div>`;
}

function banners(key, today) {
  if (key !== today) return '';
  const out = [];
  const missed = habits().filter((h) => missedInARow(h, today) >= 1 && dayResult(h, today, today) === 'pending');
  if (missed.length) {
    const two = missed.filter((h) => missedInARow(h, today) >= 2);
    out.push(html`
      <div class="banner ${two.length ? 'warn' : ''}">
        <div class="banner-icon">${icon('flame', 20)}</div>
        <div>
          <strong>${two.length ? t('today.missTwoTitle') : t('today.missOnceTitle')}</strong>
          <p>${t('today.missBody', { list: missed.map((h) => h.name).join(', ') })}</p>
        </div>
      </div>`);
  }
  if (LOCAL && backupDue()) {
    out.push(html`
      <div class="banner">
        <div class="banner-icon">${icon('download', 20)}</div>
        <div>
          <strong>${t('local.backupTitle')}</strong>
          <p>${t('local.backupBody')}</p>
          <div class="banner-actions">
            <button class="btn sm primary" data-act="backup">${t('settings.export')}</button>
            <button class="btn sm ghost" data-act="backup-later">${t('local.later')}</button>
          </div>
        </div>
      </div>`);
  }
  const g = habits().map((h) => [h, goldilocks(h, today)]).find(([, v]) => v);
  if (g) {
    const [h, dir] = g;
    out.push(html`
      <div class="banner info">
        <div class="banner-icon">${icon('target', 20)}</div>
        <div>
          <strong>${dir === 'up' ? t('gold.upTitle', { x: h.name }) : t('gold.downTitle', { x: h.name })}</strong>
          <p>${dir === 'up' ? t('gold.upBody') : t('gold.downBody')}</p>
          <div class="banner-actions">
            <a class="btn sm primary" href="#/edit/${h.id}">${dir === 'up' ? t('gold.levelUp') : t('gold.makeEasier')}</a>
            <button class="btn sm ghost" data-act="gold-dismiss" data-id="${h.id}">${t('gold.notNow')}</button>
          </div>
        </div>
      </div>`);
  }
  return out;
}

function tipCard(today) {
  const s = settings();
  if (s.tipDismissed === today) return '';
  const idx = daysBetween('2024-01-01', today);
  const p = principleOfTheDay(idx);
  return html`
    <div class="tip">
      <div class="tip-icon">${icon(p.icon, 18)}</div>
      <div class="tip-body"><span class="eyebrow">${t('today.tip')}</span><strong>${t(`learn.${p.id}.title`)}</strong><p>${t(`learn.${p.id}.body`)}</p></div>
      <button class="icon-btn" data-act="tip-dismiss" aria-label="${t('common.close')}">${icon('x', 16)}</button>
    </div>`;
}

export default {
  tab: 'today',
  title: () => t('nav.today'),
  render(params, app) {
    const today = todayKey();
    if (selected && selected > today) selected = null;
    const key = sel();
    const list = scheduledOn(key);
    const all = habits();
    const s = settings();
    const p = dayProgress(key, today);
    const votes = votesOnDay(key);
    const pds = perfectDayStreak(today);
    const isToday = key === today;

    if (!all.length) {
      return html`
        <header class="page-head"><div><span class="eyebrow">${fmtDate(key, { weekday: 'long', day: 'numeric', month: 'long' })}</span><h1>${greeting()}${s.name ? `, ${s.name}` : ''}</h1></div></header>
        <div class="empty hero-empty">
          <div class="empty-art">${arches(['#E8512F', '#3D8A5F', '#FFC24B'].map((color) => ({ color, v: 1, pop: true })))}</div>
          <h2>${t('today.emptyTitle')}</h2>
          <p class="muted">${t('today.emptyBody')}</p>
          <div class="row center gap">
            <a class="btn primary lg" href="#/new">${icon('plus', 18)} ${t('today.createFirst')}</a>
            <a class="btn ghost lg" href="#/learn">${icon('book', 18)} ${t('nav.learn')}</a>
          </div>
        </div>`;
    }

    const build = list.filter((h) => h.kind !== 'break');
    const brk = list.filter((h) => h.kind === 'break');
    const buckets = ['morning', 'afternoon', 'evening', 'anytime'];
    const ordered = orderForDay(build);
    const groups = buckets.map((b) => [b, ordered.filter(({ h }) => {
      // Stacked habits follow their parent's bucket.
      let root = h;
      for (let i = 0; i < 10 && root.cue?.afterHabitId && state.habits[root.cue.afterHabitId]; i++) root = state.habits[root.cue.afterHabitId];
      return timeBucket(root) === b;
    })]).filter(([, l]) => l.length);

    return html`
      <header class="page-head">
        <div>
          <span class="eyebrow">${isToday ? fmtDate(key, { weekday: 'long', day: 'numeric', month: 'long' }) : t('today.viewing')}</span>
          <h1>${isToday ? html`${greeting()}${s.name ? `, ${s.name}` : ''}` : fmtDate(key, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
        </div>
        <a class="btn primary round-mobile" href="#/new" aria-label="${t('habits.new')}">${icon('plus', 18)}<span>${t('habits.new')}</span></a>
      </header>

      ${weekStrip(key, today)}

      <section class="daybar ${p.total && p.pct === 1 ? 'perfect' : ''} ${app.flash.perfect ? 'animate' : ''}" aria-label="${p.done}/${p.total}">
        ${p.total ? html`<div class="day-arches">${arches(list.map((h) => { const r = dayResult(h, key, today); return { color: h.color, v: r === 'success' ? 1 : r === 'min' ? 0.5 : 0, pop: app.flash.justDone === h.id }; }))}</div>` : ''}
        <div class="daybar-text">
          ${p.total ? html`<span class="daybar-count">${p.done}<small>/${p.total}</small></span>` : ''}
          <p class="daybar-msg">${p.total === 0 ? t('today.nothing') : p.pct === 1 ? t('today.allDone') : p.done === 0 ? (isToday ? t('today.start') : t('today.pastEmpty')) : t('today.keepGoing', { n: p.total - p.done })}</p>
          <div class="daybar-stats"><span><b data-count="${votes}">${votes}</b>${t('today.votes')}</span><span><b>${pds}</b>${t('today.perfectStreak')}</span></div>
        </div>
      </section>

      ${banners(key, today)}

      ${groups.map(([b, l]) => html`
        <section class="hgroup">
          <h3 class="group-title">${icon(b === 'morning' ? 'sun' : b === 'afternoon' ? 'sunset' : b === 'evening' ? 'moon' : 'infinity', 16)} ${t('today.' + b + 'Group')}</h3>
          <div class="hlist">${l.map(({ h, depth }) => card(h, depth, key, today))}</div>
        </section>`)}

      ${brk.length ? html`
        <section class="hgroup">
          <h3 class="group-title">${icon('shield', 16)} ${t('today.breakGroup')}</h3>
          <div class="hlist">${brk.map((h) => card(h, 0, key, today))}</div>
        </section>` : ''}

      ${!list.length ? html`<div class="empty small"><p class="muted">${t('today.noneScheduled')}</p></div>` : ''}

      ${isToday ? tipCard(today) : ''}
      ${Object.keys(state.checkins).length < 3 ? html`<div class="hint small center">${t('today.hint')}</div>` : ''}`;
  },

  mount(root, params, app) {
    const id = app.flash.justDone;
    if (id) {
      const el = root.querySelector(`.hcard[data-id="${id}"]`);
      el?.classList.add('pop');
      celebrate();
    }
    if (app.flash.perfect) setTimeout(bigCelebration, 300);
    if (app.flash.enter) root.querySelectorAll('[data-count]').forEach((n) => countUp(n, Number(n.dataset.count)));
  },

  actions: {
    toggle(el, e, app) {
      const h = state.habits[el.dataset.id];
      if (!h) return;
      const key = sel();
      const today = todayKey();
      const c = getCheck(h.id, key);
      const before = dayProgress(key, today);
      if (c && (isSuccess(c) || c.status === 'skip' || c.status === 'slip')) {
        setCheck(h, key, null);
        haptic(6);
        return;
      }
      app.flash.justDone = h.id;
      const after = { ...before, done: before.done + 1 };
      if (after.total && after.done === after.total && before.done < before.total) {
        app.flash.perfect = true;
        setCheck(h, key, 'done');
        setTimeout(() => toast(t('today.perfectToast'), { kind: 'vote' }), 700);
        return;
      }
      setCheck(h, key, 'done');
      voteToast(h);
    },
    menu(el, e, app) {
      const h = state.habits[el.dataset.id];
      if (!h) return;
      haptic(10);
      const key = sel();
      const c = getCheck(h.id, key);
      const isBreak = h.kind === 'break';
      const opt = (act, ic, label, sub, on) => html`<button class="menu-item ${on ? 'on' : ''}" data-sheet-act="${act}">${icon(ic, 20)}<span><strong>${label}</strong>${sub ? html`<small>${sub}</small>` : ''}</span>${on ? icon('check', 18, 'ok') : ''}</button>`;
      sheet(html`
        <div class="sheet-head"><span class="hemoji big">${h.emoji}</span><div><h3 class="sheet-title">${h.name}</h3><span class="muted small">${fmtDate(key, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div></div>
        <div class="menu">
          ${isBreak ? [
            opt('done', 'shield', t('today.resisted'), t('today.resistedSub'), c?.status === 'done'),
            opt('slip', 'x', t('today.slipped'), t('today.slippedSub'), c?.status === 'slip'),
          ] : [
            opt('done', 'check', t('today.doneFull'), h.easy?.full || '', c?.status === 'done'),
            opt('min', 'zap', t('today.doneMin'), h.easy?.twoMin || t('today.doneMinSub'), c?.status === 'min'),
            opt('skip', 'moon', t('today.skip'), t('today.skipSub'), c?.status === 'skip'),
          ]}
          ${c ? opt('clear', 'undo', t('today.clear'), '', false) : ''}
        </div>
        <label class="field"><span>${t('today.note')}</span><textarea name="note" rows="2" placeholder="${t('today.notePh')}">${c?.note || ''}</textarea></label>
        <div class="sheet-actions">
          <a class="btn ghost" href="#/habit/${h.id}" data-sheet-act="close">${t('today.openHabit')}</a>
          <button class="btn primary" data-sheet-act="saveNote">${t('common.save')}</button>
        </div>`.toString(), {
        actions: Object.fromEntries(['done', 'min', 'skip', 'slip', 'clear', 'saveNote'].map((st) => [st, (b, s) => {
          const note = s.querySelector('[name=note]').value.trim();
          if (st === 'clear') { setCheck(h, key, null); return; }
          if (st === 'saveNote') {
            const cur = getCheck(h.id, key);
            if (cur) put('checkins', { ...cur, note });
            else if (note) setCheck(h, key, 'done', note);
            return;
          }
          const wasOk = isSuccess(getCheck(h.id, key));
          if ((st === 'done' || st === 'min') && !wasOk) { app.flash.justDone = h.id; voteToast(h); }
          setCheck(h, key, st, note);
        }])),
      });
    },
    day(el, e, app) { selected = el.dataset.k === todayKey() ? null : el.dataset.k; app.rerender(); },
    week(el, e, app) {
      const k = addDays(sel(), Number(el.dataset.d));
      selected = k >= todayKey() ? null : k;
      app.rerender();
    },
    async backup() { await exportBackup(); },
    'backup-later'() { saveSettings({ backupSnooze: addDays(todayKey(), 7) }); },
    'tip-dismiss'() { saveSettings({ tipDismissed: todayKey() }); },
    'gold-dismiss'(el) {
      const h = state.habits[el.dataset.id];
      if (h) put('habits', { ...h, goldilocksDismissed: todayKey() });
    },
  },
};

function voteToast(h) {
  const idn = state.identities[h.identityId];
  if (idn) toast(t('today.voteFor', { x: idn.statement }), { kind: 'vote', timeout: 2200 });
}
