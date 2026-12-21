import { html, raw } from '../util.js';
import { t, setLang, lang } from '../i18n.js';
import { post, ApiError } from '../api.js';
import { icon, toast } from '../ui.js';
import { passkeysSupported, loginWithPasskey } from '../webauthn.js';
import { startApp, logoSVG } from '../main.js';
import { clearLocal } from '../store.js';

function strength(pw) {
  let s = 0;
  if (pw.length >= 10) s++;
  if (pw.length >= 14) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

function errMsg(e) {
  if (e instanceof ApiError) {
    if (e.status === 429) return t('auth.tooMany');
    if (e.status === 401) return e.message.includes('setup') ? t('auth.badCode') : t('auth.badPassword');
    if (e.status === 0) return t('error.unreachable');
    return e.message;
  }
  if (e?.name === 'NotAllowedError') return t('auth.passkeyCancelled');
  return e?.message || String(e);
}

export default {
  bare: true,
  title: () => t('auth.title'),
  render({ mode }, app) {
    const setup = mode === 'setup';
    const pk = !setup && app.status?.passkeys && passkeysSupported();
    return html`
      <div class="auth">
        <div class="auth-glow"></div>
        <form class="auth-card" data-onsubmit="${setup ? 'setup' : 'login'}" data-mode="${mode}">
          <div class="auth-logo">${raw(logoSVG.replace('width="28" height="28"', 'width="64" height="64"'))}</div>
          <h1>${setup ? t('auth.welcome') : t('auth.welcomeBack')}</h1>
          <p class="muted">${setup ? t('auth.setupIntro') : t('auth.loginIntro')}</p>
          ${setup ? html`
            <label class="field"><span>${t('auth.setupCode')}</span>
              <input name="code" required autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" class="mono">
              <small class="muted">${t('auth.setupCodeHint')}</small>
            </label>` : ''}
          <input type="text" name="username" autocomplete="username" value="habits" hidden>
          <label class="field"><span>${setup ? t('auth.newPassword') : t('auth.password')}</span>
            <div class="pw-wrap">
              <input name="password" type="password" required minlength="${setup ? 10 : 1}" autocomplete="${setup ? 'new-password' : 'current-password'}" ${setup ? '' : raw('autofocus')} data-oninput="pw">
              <button type="button" class="icon-btn" data-act="toggle-pw" aria-label="${t('auth.show')}">${icon('eye', 18)}</button>
            </div>
            ${setup ? html`<div class="meter" data-s="0"><i></i><i></i><i></i><i></i></div><small class="muted">${t('auth.passwordHint')}</small>` : ''}
          </label>
          ${setup ? html`<label class="field"><span>${t('auth.confirmPassword')}</span><input name="confirm" type="password" required autocomplete="new-password"></label>` : ''}
          <p class="form-error" role="alert"></p>
          <button class="btn primary lg block" type="submit">${setup ? t('auth.create') : t('auth.login')}</button>
          ${pk ? html`<div class="or"><span>${t('common.or')}</span></div>
            <button type="button" class="btn ghost lg block" data-act="passkey">${icon('fingerprint', 20)} ${t('auth.withPasskey')}</button>` : ''}
          <div class="auth-foot">
            <span class="muted small">${icon('lock', 14)} ${t('privacy.short')}</span>
            <button type="button" class="link small" data-act="lang">${lang() === 'it' ? 'English' : 'Italiano'}</button>
          </div>
        </form>
      </div>`;
  },
  actions: {
    pw(el) {
      const m = el.closest('form').querySelector('.meter');
      if (m) m.dataset.s = el.value ? strength(el.value) : 0;
    },
    'toggle-pw'(el) {
      const input = el.parentElement.querySelector('input');
      input.type = input.type === 'password' ? 'text' : 'password';
      el.innerHTML = icon(input.type === 'password' ? 'eye' : 'eyeOff', 18).toString();
    },
    async lang(el) {
      setLang(lang() === 'it' ? 'en' : 'it');
      const { showAuth } = await import('../main.js');
      showAuth(el.closest('form').dataset.mode);
    },
    async setup(form) {
      const err = form.querySelector('.form-error');
      const f = new FormData(form);
      if (f.get('password') !== f.get('confirm')) { err.textContent = t('auth.mismatch'); return; }
      busy(form, true);
      try {
        await post('/api/auth/setup', { code: f.get('code'), password: f.get('password') });
        clearLocal();
        await enter(true);
      } catch (e) { err.textContent = errMsg(e); busy(form, false); }
    },
    async login(form) {
      const err = form.querySelector('.form-error');
      const password = form.querySelector('[name=password]').value;
      busy(form, true);
      try {
        await post('/api/auth/login', { password });
        await enter();
      } catch (e) { err.textContent = errMsg(e); busy(form, false); form.querySelector('[name=password]').select(); }
    },
    async passkey(el) {
      const form = el.closest('form');
      const err = form.querySelector('.form-error');
      try {
        await loginWithPasskey();
        await enter();
      } catch (e) { err.textContent = errMsg(e); }
    },
  },
};

function busy(form, on) {
  form.querySelectorAll('button, input').forEach((x) => { x.disabled = on; });
  form.classList.toggle('busy', on);
}

async function enter(first = false) {
  const { app } = await import('../main.js');
  app.status = { ...(app.status || {}), authed: true, needsSetup: false };
  if (location.hash.startsWith('#/welcome')) location.hash = '';
  await startApp();
  if (!first) toast(t('auth.hello'));
}
