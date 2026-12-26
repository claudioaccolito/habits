import { html } from '../util.js';
import { t, setLang, fmtDate } from '../i18n.js';
import { settings, saveSettings, clearLocal, load, hasPending, flush, replaceLocal } from '../store.js';
import { LOCAL } from '../mode.js';
import { exportBackup, importBackup } from '../backup.js';
import { get, post, del, api } from '../api.js';
import { icon, toast, sheet, confirmDialog } from '../ui.js';
import { passkeysSupported, registerPasskey, deviceName } from '../webauthn.js';

let securityInfo = null;

async function loadSecurity(app) {
  try {
    securityInfo = await get('/api/auth/passkeys');
  } catch { securityInfo = { passkeys: [], sessions: 0, error: true }; }
  const host = document.getElementById('security-list');
  if (host && app.path === 'settings') host.innerHTML = securityList().toString();
}

function securityList() {
  if (!securityInfo) return html`<div class="skeleton"></div>`;
  const pk = securityInfo.passkeys || [];
  return html`
    ${pk.length ? html`<ul class="pk-list">${pk.map((p) => html`
      <li><span class="law-badge sm" style="--c:var(--accent)">${icon('fingerprint', 14)}</span>
        <div class="grow"><strong>${p.name}</strong><small class="muted">${t('settings.pkCreated', { d: fmtDate(p.createdAt.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' }) })}${p.lastUsed && !p.lastUsed.startsWith('0001') ? ' · ' + t('settings.pkUsed', { d: fmtDate(p.lastUsed.slice(0, 10), { day: 'numeric', month: 'short' }) }) : ''}</small></div>
        <button class="icon-btn" data-act="pk-del" data-id="${p.id}" data-name="${p.name}" aria-label="${t('common.delete')}">${icon('trash', 18)}</button></li>`)}</ul>` : html`<p class="muted small">${t('settings.pkNone')}</p>`}
    ${passkeysSupported() ? html`<button class="btn ghost" data-act="pk-add">${icon('fingerprint', 18)} ${t('settings.pkAdd')}</button>`
      : html`<p class="callout small">${icon('lock', 16)} <span>${t('settings.pkNeedsHttps')}</span></p>`}
    <p class="muted small">${t('settings.sessions', { n: securityInfo.sessions || 0 })}</p>`;
}

const opt = (name, value, cur, label) => html`<button class="${cur === value ? 'on' : ''}" data-act="set" data-k="${name}" data-v="${value}">${label}</button>`;

export default {
  tab: 'more',
  title: () => t('nav.settings'),
  render(p, app) {
    const s = settings();
    const notif = 'Notification' in window;
    return html`
      <header class="page-head"><div><span class="eyebrow">Habits ${app.status?.version || ''}</span><h1>${t('nav.settings')}</h1></div></header>

      <section class="card pad settings-sec">
        <h3>${icon('user', 18)} ${t('settings.profile')}</h3>
        <label class="field"><span>${t('settings.name')}</span><input data-onchange="name" value="${s.name || ''}" placeholder="${t('settings.namePh')}" autocomplete="given-name" maxlength="40"></label>
      </section>

      <section class="card pad settings-sec">
        <h3>${icon('sparkle', 18)} ${t('settings.appearance')}</h3>
        <div class="set-row"><span>${t('settings.language')}</span><div class="seg sm">${opt('lang', 'it', s.lang || document.documentElement.lang, 'Italiano')}${opt('lang', 'en', s.lang || document.documentElement.lang, 'English')}</div></div>
        <div class="set-row"><span>${t('settings.theme')}</span><div class="seg sm">${opt('theme', 'auto', s.theme || 'auto', t('settings.auto'))}${opt('theme', 'dark', s.theme, t('settings.dark'))}${opt('theme', 'light', s.theme, t('settings.light'))}</div></div>
        <div class="set-row"><span>${t('settings.weekStart')}</span><div class="seg sm">${opt('weekStart', '1', String(s.weekStart ?? 1), t('settings.monday'))}${opt('weekStart', '0', String(s.weekStart ?? 1), t('settings.sunday'))}</div></div>
      </section>

      <section class="card pad settings-sec">
        <h3>${icon('bell', 18)} ${t('settings.reminders')}</h3>
        <label class="toggle-row"><input type="checkbox" data-onchange="reminders" ${s.reminders ? 'checked' : ''} ${notif ? '' : 'disabled'}><span class="switch"></span>
          <span><strong>${t('settings.remindersToggle')}</strong><small class="muted">${notif ? t('settings.remindersSub') : t('settings.remindersUnsupported')}</small></span></label>
        <p class="muted small">${t('settings.remindersIcs')}</p>
      </section>

      ${LOCAL ? html`
      <section class="card pad settings-sec">
        <h3>${icon('shield', 18)} ${t('local.title')}</h3>
        <p class="muted small">${t('local.lead')}</p>
        <p class="small" id="persist-state"></p>
      </section>` : html`
      <section class="card pad settings-sec">
        <h3>${icon('shield', 18)} ${t('settings.security')}</h3>
        <div id="security-list">${securityList()}</div>
        <div class="btn-row">
          <button class="btn ghost" data-act="password">${icon('key', 18)} ${t('settings.changePassword')}</button>
          <button class="btn ghost" data-act="logout-others">${icon('logout', 18)} ${t('settings.logoutOthers')}</button>
        </div>
      </section>`}

      <section class="card pad settings-sec">
        <h3>${icon('download', 18)} ${t('settings.data')}</h3>
        <p class="muted small">${t('settings.dataLead')}</p>
        <div class="btn-row">
          ${LOCAL ? html`<button class="btn ghost" data-act="export">${icon('download', 18)} ${t('settings.export')}</button>`
            : html`<a class="btn ghost" href="/api/export" download>${icon('download', 18)} ${t('settings.export')}</a>`}
          <label class="btn ghost">${icon('upload', 18)} ${t('settings.import')}<input type="file" accept="application/json,.json" data-onchange="import" hidden></label>
        </div>
        ${LOCAL ? html`<p class="muted small">${s.lastBackup ? t('local.lastBackup', { d: fmtDate(s.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' }) }) : t('local.neverBackup')}</p>` : ''}
      </section>

      <section class="card pad settings-sec privacy">
        <h3>${icon('lock', 18)} ${t('settings.privacy')}</h3>
        <ul class="checks">
          ${['p1', 'p2', 'p3', 'p4', 'p5'].map((k) => html`<li>${icon('check', 16, 'ok')} ${t('settings.' + k)}</li>`)}
        </ul>
        ${LOCAL ? '' : html`<button class="btn ghost sm" data-act="forget-device">${icon('trash', 16)} ${t('settings.forgetDevice')}</button>`}
      </section>

      ${LOCAL ? html`<button class="btn danger-ghost block lg" data-act="erase">${icon('trash', 18)} ${t('local.erase')}</button>`
        : html`<button class="btn danger-ghost block lg" data-act="logout">${icon('logout', 18)} ${t('settings.logout')}</button>`}

      <p class="muted small center about">${t('settings.about')}</p>`;
  },
  mount(root, p, app) {
    if (!LOCAL) { loadSecurity(app); return; }
    Promise.resolve(navigator.storage?.persisted?.()).catch(() => false).then((ok) => {
      const el = document.getElementById('persist-state');
      if (el) el.textContent = t(ok ? 'local.persisted' : 'local.notPersisted');
    });
  },
  actions: {
    set(el) {
      const k = el.dataset.k;
      let v = el.dataset.v;
      if (k === 'weekStart') v = Number(v);
      if (k === 'lang') setLang(v);
      saveSettings({ [k]: v });
    },
    name(el) { saveSettings({ name: el.value.trim() }); toast(t('common.saved')); },
    async reminders(el) {
      if (el.checked && Notification.permission !== 'granted') {
        const r = await Notification.requestPermission();
        if (r !== 'granted') { el.checked = false; toast(t('settings.remindersDenied')); return; }
      }
      saveSettings({ reminders: el.checked });
    },
    async 'pk-add'(el, e, app) {
      try {
        await registerPasskey(deviceName());
        toast(t('settings.pkAdded'));
        loadSecurity(app);
      } catch (err) {
        if (err?.name === 'NotAllowedError') return;
        toast(err.message || String(err), { kind: 'error' });
      }
    },
    async 'pk-del'(el, e, app) {
      if (!await confirmDialog({ title: t('settings.pkDelTitle', { x: el.dataset.name }), body: t('settings.pkDelBody'), confirm: t('common.delete'), danger: true })) return;
      await del(`/api/auth/passkeys/${encodeURIComponent(el.dataset.id)}`);
      loadSecurity(app);
    },
    password() {
      sheet(html`
        <form>
          <h3 class="sheet-title">${t('settings.changePassword')}</h3>
          <input type="text" name="username" autocomplete="username" value="habits" hidden>
          <label class="field"><span>${t('settings.currentPassword')}</span><input type="password" name="current" required autocomplete="current-password" autofocus></label>
          <label class="field"><span>${t('auth.newPassword')}</span><input type="password" name="next" required minlength="10" autocomplete="new-password"><small class="muted">${t('auth.passwordHint')}</small></label>
          <p class="form-error" role="alert"></p>
          <div class="sheet-actions"><button type="button" class="btn ghost" data-sheet-act="close">${t('common.cancel')}</button><button class="btn primary">${t('common.save')}</button></div>
        </form>`.toString(), {
        actions: {
          submit: async (form) => {
            try {
              await post('/api/auth/password', { current: form.current.value, next: form.next.value });
              toast(t('settings.passwordChanged'));
            } catch (e) {
              form.querySelector('.form-error').textContent = e.status === 401 ? t('auth.badPassword') : e.message;
              return true;
            }
          },
        },
      });
    },
    async 'logout-others'(el, e, app) {
      const r = await post('/api/auth/logout-others');
      toast(t('settings.loggedOutOthers', { n: r.closed }));
      loadSecurity(app);
    },
    async import(el, e, app) {
      const file = el.files?.[0];
      el.value = '';
      if (!file) return;
      if (!await confirmDialog({ title: t('settings.importTitle'), body: t('settings.importBody'), confirm: t('settings.import'), danger: true })) return;
      if (LOCAL) {
        try { await importBackup(await file.text()); } catch (err) {
          console.warn('Import refused:', err.message);
          toast(t('local.badBackup'), { kind: 'error' });
          return;
        }
        const s = settings();
        if (s.lang) setLang(s.lang);
        toast(t('settings.imported'));
        app.rerender();
        return;
      }
      try {
        if (hasPending()) await flush();
        await api('POST', '/api/import', await file.text(), { raw: true });
        clearLocal();
        await load();
        toast(t('settings.imported'));
        app.rerender();
      } catch (err) { toast(err.message, { kind: 'error' }); }
    },
    async export() { await exportBackup(); },
    async erase() {
      if (!await confirmDialog({ title: t('local.eraseTitle'), body: t('local.eraseBody'), confirm: t('local.erase'), danger: true })) return;
      try { await replaceLocal({}); } catch (err) { toast(err.message, { kind: 'error' }); return; }
      location.hash = '';
      location.reload();
    },
    async 'forget-device'() {
      if (!await confirmDialog({ title: t('settings.forgetTitle'), body: t('settings.forgetBody'), confirm: t('settings.forgetDevice') })) return;
      if (hasPending()) await flush().catch(() => {});
      clearLocal();
      await post('/api/auth/logout').catch(() => {});
      location.reload();
    },
    async logout() {
      if (hasPending()) await flush().catch(() => {});
      await post('/api/auth/logout').catch(() => {});
      clearLocal();
      location.hash = '';
      location.reload();
    },
  },
};
