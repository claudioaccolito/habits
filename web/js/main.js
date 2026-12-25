import { html, raw, todayKey, nowHM } from './util.js';
import { t, setLang, detectLang, lang } from './i18n.js';
import * as store from './store.js';
import { get, ApiError } from './api.js';
import { icon, toast } from './ui.js';
import { habits, getCheck, isScheduled, isSuccess } from './domain.js';

import authView from './views/auth.js';
import onboardingView from './views/onboarding.js';
import todayView from './views/today.js';
import habitsView from './views/habits.js';
import habitView from './views/habit.js';
import wizardView from './views/wizard.js';
import identitiesView from './views/identities.js';
import insightsView from './views/insights.js';
import scorecardView from './views/scorecard.js';
import reviewView from './views/review.js';
import pactView from './views/pact.js';
import settingsView from './views/settings.js';
import learnView from './views/learn.js';
import moreView from './views/more.js';

const routes = [
  ['today', todayView],
  ['habits', habitsView],
  ['habit/:id', habitView],
  ['new', wizardView],
  ['new/:kind', wizardView],
  ['edit/:id', wizardView],
  ['you', identitiesView],
  ['insights', insightsView],
  ['scorecard', scorecardView],
  ['review', reviewView],
  ['review/:kind', reviewView],
  ['pact/:id', pactView],
  ['settings', settingsView],
  ['learn', learnView],
  ['more', moreView],
  ['welcome', onboardingView],
];

const NAV = [
  ['today', 'today', 'nav.today'],
  ['habits', 'list', 'nav.habits'],
  ['insights', 'chart', 'nav.insights'],
  ['you', 'user', 'nav.you'],
  ['more', 'more', 'nav.more'],
];
const SIDE_EXTRA = [
  ['scorecard', 'clipboard', 'nav.scorecard'],
  ['review', 'mirror', 'nav.review'],
  ['learn', 'book', 'nav.learn'],
  ['settings', 'settings', 'nav.settings'],
];

export const app = {
  status: null,
  view: null,
  params: {},
  path: '',
  flash: {}, // one-shot data for the next render (e.g. which card just completed)
  rerender: () => render(),
  go: (path) => { if (location.hash === '#/' + path) render(); else location.hash = '#/' + path; },
  back: (fallback = 'today') => { if (history.length > 1 && app.prevPath) history.back(); else app.go(fallback); },
};

const root = document.getElementById('app');

function match(path) {
  const parts = path.split('/').filter(Boolean);
  for (const [pattern, view] of routes) {
    const pp = pattern.split('/');
    if (pp.length !== parts.length) continue;
    const params = {};
    let ok = true;
    pp.forEach((p, i) => {
      if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(parts[i]);
      else if (p !== parts[i]) ok = false;
    });
    if (ok) return { view, params };
  }
  return null;
}

function applyTheme() {
  const s = store.settings();
  const theme = s.theme || 'auto';
  const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#141311' : '#F3F0E8');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

function shell(content, active) {
  const syncBadge = store.sync.status === 'offline'
    ? html`<span class="sync-badge off" title="${t('sync.offline')}">${icon('cloudOff', 14)} ${t('sync.offlineShort')}${store.sync.pending ? ` · ${store.sync.pending}` : ''}</span>`
    : store.sync.status === 'syncing' ? html`<span class="sync-badge">${icon('refresh', 14, 'spin')}</span>` : '';
  const navItem = ([p, ic, label]) => html`<a href="#/${p}" class="nav-item ${active === p ? 'on' : ''}" ${active === p ? raw('aria-current="page"') : ''}>${icon(ic, 22)}<span>${t(label)}</span></a>`;
  return html`
    <aside class="sidebar">
      <a class="brand" href="#/today"><span class="brand-mark">${raw(logo)}</span><span>Habits</span></a>
      <nav>${NAV.slice(0, 4).map(navItem)}<div class="nav-sep"></div>${SIDE_EXTRA.map(navItem)}</nav>
      <div class="sidebar-foot">${syncBadge}<span class="muted">${icon('lock', 13)} ${t('privacy.short')}</span></div>
    </aside>
    <main class="main" id="main">
      <div class="topbar-sync">${syncBadge}</div>
      <div class="view ${app.flash.enter ? 'enter' : ''}" id="view">${content}</div>
    </main>
    <nav class="tabbar">${NAV.map(navItem)}</nav>`;
}

// The mark: a tally of five, the simplest habit tracker there is.
const TALLY = '<path d="M10.2 9.4 9.9 22.6M14.1 9 13.9 23M18 9.5l.2 13.2M21.8 9.2l.3 13.6" stroke="var(--on-ink)" stroke-width="2.3" stroke-linecap="round" pathLength="1"/><path d="M6.8 19.6 25.4 12.2" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" pathLength="1"/>';
const logo = `<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><rect width="32" height="32" rx="8" fill="var(--ink)"/>${TALLY}</svg>`;
export const logoSVG = logo;

let lastPath = null;
function render() {
  const path = location.hash.replace(/^#\/?/, '') || 'today';
  const m = match(path) || match('today');
  const navChanged = path !== lastPath;
  if (navChanged) app.prevPath = lastPath;
  lastPath = path;
  app.view = m.view;
  app.params = m.params;
  app.path = path;
  const active = (NAV.concat(SIDE_EXTRA).find(([p]) => path === p || path.startsWith(p + '/')) || [m.view.tab || ''])[0] || m.view.tab;
  const content = m.view.render(m.params, app);
  document.title = (m.view.title ? m.view.title(m.params) + ' · ' : '') + 'Habits';
  app.flash.enter = navChanged;
  const doRender = () => {
    const scroll = navChanged ? 0 : scrollY;
    if (m.view.bare) root.innerHTML = html`<div class="bare">${content}</div>`.toString();
    else root.innerHTML = shell(content, m.view.tab || active).toString();
    root.classList.toggle('is-bare', !!m.view.bare);
    scrollTo(0, scroll);
    m.view.mount?.(root.querySelector('#view') || root, m.params, app);
    app.flash = {};
  };
  if (navChanged && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches && lastRenderDone) {
    const vt = document.startViewTransition(doRender);
    [vt.ready, vt.finished, vt.updateCallbackDone].forEach((pr) => pr?.catch(() => {}));
  } else doRender();
  lastRenderDone = true;
}
let lastRenderDone = false;

// ---- event delegation: views expose actions[name](el, event) ----
function delegate(type) {
  root.addEventListener(type, (e) => {
    const el = e.target.closest(`[data-${type === 'click' ? 'act' : 'on' + type}]`);
    if (!el || !root.contains(el)) return;
    const name = type === 'click' ? el.dataset.act : el.dataset['on' + type];
    const fn = app.view?.actions?.[name];
    if (fn) {
      if (type === 'submit') e.preventDefault();
      fn.call(app.view.actions, el, e, app);
    }
  });
}
['click', 'input', 'change', 'submit'].forEach(delegate);

// Long press → contextual action (data-longpress)
let lpTimer = null, lpFired = false;
root.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-longpress]');
  if (!el) return;
  lpFired = false;
  lpTimer = setTimeout(() => {
    lpFired = true;
    app.view?.actions?.[el.dataset.longpress]?.call(app.view.actions, el, e, app);
  }, 480);
});
['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach((ev) => root.addEventListener(ev, (e) => {
  if (ev === 'pointermove' && Math.abs(e.movementX) + Math.abs(e.movementY) < 4) return;
  clearTimeout(lpTimer);
}));
root.addEventListener('click', (e) => { if (lpFired) { e.stopPropagation(); e.preventDefault(); lpFired = false; } }, true);
root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-longpress]')) e.preventDefault(); });

addEventListener('hashchange', render);
store.subscribe((kind) => {
  if (kind === 'sync') {
    root.querySelectorAll('.topbar-sync, .sidebar-foot').forEach(() => {});
    if (app.view && !app.view.bare) {
      // Only refresh the sync badges, not the whole view.
      const tmp = document.createElement('div');
      tmp.innerHTML = shell('', '').toString();
      const newBadge = tmp.querySelector('.topbar-sync')?.innerHTML || '';
      root.querySelectorAll('.topbar-sync').forEach((n) => { n.innerHTML = newBadge; });
      const foot = tmp.querySelector('.sidebar-foot')?.innerHTML || '';
      root.querySelectorAll('.sidebar-foot').forEach((n) => { n.innerHTML = foot; });
    }
    if (store.sync.status === 'auth') showAuth('login');
    return;
  }
  applyTheme();
  const s = store.settings();
  if (s.lang && s.lang !== lang()) setLang(s.lang);
  if (app.view?.live === false && kind === 'change') return;
  if (app.view && app.status?.authed) render();
});

addEventListener('habits:unauthorized', () => { store.forgetCache(); showAuth('login'); });

export function showAuth(mode) {
  if (app.status) app.status.authed = false;
  app.view = authView;
  root.classList.add('is-bare');
  root.innerHTML = html`<div class="bare">${authView.render({ mode }, app)}</div>`.toString();
  root.querySelector('[autofocus]')?.focus();
}

export async function startApp() {
  await store.load();
  const s = store.settings();
  if (s.lang) setLang(s.lang);
  applyTheme();
  app.status.authed = true;
  if (!s.onboarded && !Object.keys(store.state.habits).length && !location.hash.startsWith('#/welcome')) {
    location.hash = '#/welcome';
  }
  render();
  startReminders();
}

async function boot() {
  setLang(detectLang());
  applyTheme();
  try {
    app.status = await get('/api/auth/status');
  } catch (e) {
    // Offline start: use the cached data if we have it.
    if (localStorage.getItem('habits.cache.v1')) {
      app.status = { authed: true, offline: true };
      await store.load().catch(() => {});
      const s = store.settings();
      if (s.lang) setLang(s.lang);
      applyTheme();
      render();
      return;
    }
    root.innerHTML = html`<div class="bare"><div class="auth-card"><h2>${t('error.unreachable')}</h2><p class="muted">${String(e.message || e)}</p><button class="btn primary" onclick="location.reload()">${t('common.retry')}</button></div></div>`.toString();
    return;
  }
  if (app.status.needsSetup) return showAuth('setup');
  if (!app.status.authed) return showAuth('login');
  try {
    await startApp();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) showAuth('login');
    else throw e;
  }
}

// ---- local reminders (no push servers: only while the app is open) ----
let reminderTimer;
const notified = new Set();
function startReminders() {
  clearInterval(reminderTimer);
  reminderTimer = setInterval(checkReminders, 30000);
  checkReminders();
}
async function checkReminders() {
  const s = store.settings();
  if (!s.reminders || !('Notification' in window) || Notification.permission !== 'granted') return;
  const k = todayKey();
  const now = nowHM();
  for (const h of habits()) {
    if (!h.cue?.time || h.cue.time !== now || !isScheduled(h, k) || isSuccess(getCheck(h.id, k))) continue;
    const tag = `${h.id}_${k}`;
    if (notified.has(tag)) continue;
    notified.add(tag);
    const body = [h.cue.place, h.easy?.twoMin && `${t('today.twoMin')}: ${h.easy.twoMin}`].filter(Boolean).join(' · ');
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: '/#/today' } };
    if (reg) reg.showNotification(`${h.emoji || ''} ${h.name}`.trim(), opts);
    else new Notification(`${h.emoji || ''} ${h.name}`.trim(), opts);
  }
}

// ---- service worker (offline app shell) ----
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast(t('update.ready'), { action: t('update.reload'), onAction: () => location.reload(), timeout: 15000 });
        }
      });
    });
  }).catch(() => {});
}

boot();
