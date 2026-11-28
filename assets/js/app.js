import { CONFIG } from './config.js';
import { db, session, refresh, isDemo, login, logout, changePassword, loadCached, savedLocally, clearCache } from './store.js';
import { esc } from './logic.js';
import { $, toast, modal, closeModal, icon } from './ui.js';
import * as home from './views/home.js';
import * as order from './views/order.js';
import * as calendar from './views/calendar.js';
import * as library from './views/library.js';
import * as week from './views/week.js';
import * as requests from './views/requests.js';
import * as prep from './views/prep.js';
import * as inventory from './views/inventory.js';
import * as admin from './views/admin.js';

const ROUTES = { home, calendar, order, library, week, requests, prep, inventory, admin };
/** Pages each role may open. Anything else sends them to their own home page. */
const ALLOWED = {
  teacher: ['home', 'calendar', 'order', 'library', 'requests', 'inventory'],
  technician: ['week', 'requests', 'prep', 'inventory', 'library', 'order'],
  admin: Object.keys(ROUTES)
};
const NAV = {
  teacher: [['home', 'Home'], ['calendar', 'My calendar'], ['library', 'Practical library'], ['order', 'Order a practical'], ['requests', 'My requests'], ['inventory', 'Inventory', '(view)']],
  technician: [['requests', 'Request queue'], ['week', 'Week board'], ['inventory', 'Inventory'], ['library', 'Practical library'], ['order', 'Order for a teacher']],
  admin: [['admin', 'Overview'], ['requests', 'Request queue'], ['week', 'Week board'], ['admin/people', 'People & roles'], ['admin/settings', 'Rules & lead times'], ['inventory', 'Inventory & hazards'], ['library', 'Practical library'], ['order', 'Order a practical'], ['admin/data', 'Import & export']]
};
const ROLE_LABEL = { teacher: 'Teacher', technician: 'Lab technician', admin: 'Head of department' };
const THEMES = [['teal', 'Clean teal'], ['cobalt', 'Ink and cobalt'], ['dark', 'Dark prep room']];

export function go(hash) { location.hash = hash; }
const home_ = () => ({ teacher: 'home', technician: 'week', admin: 'admin' }[session.me.role] || 'home');

function applyTheme() {
  let t = 'teal'; try { t = localStorage.getItem('sp_theme_' + (session.me?.email || '')) || 'teal'; } catch (e) {}
  document.documentElement.dataset.theme = t; try { localStorage.setItem('sp_last_theme', t); } catch (e) {}
}

export function themePicker() {
  const cur = document.documentElement.dataset.theme || 'teal';
  return `<div class="themes" role="group" aria-label="Colour scheme">${THEMES.map(([k, l]) => `<button class="sw sw-${k}" data-theme-pick="${k}" aria-pressed="${k === cur}" aria-label="${esc(l)}" title="${esc(l)}"></button>`).join('')}</div>`;
}
export function wireThemes(root = document) {
  root.querySelectorAll('[data-theme-pick]').forEach(b => b.onclick = () => {
    try { localStorage.setItem('sp_theme_' + session.me.email, b.dataset.themePick); } catch (e) {}
    applyTheme(); document.querySelectorAll('[data-theme-pick]').forEach(x => x.setAttribute('aria-pressed', x.dataset.themePick === document.documentElement.dataset.theme));
  });
}

/* Panels the user can hide: the menu (nav), and the left / right panels a page may have (.pane-l / .pane-r).
   Remembered in this browser; shown as data-hide-* on <html> so the CSS does the hiding. */
const PANES = { nav: 'data-hide-nav', l: 'data-hide-l', r: 'data-hide-r' };
const paneKey = k => 'sp_hide_' + k;
function applyPanes() { Object.entries(PANES).forEach(([k, a]) => { let h = false; try { h = localStorage.getItem(paneKey(k)) === '1'; } catch (e) {}
  document.documentElement.toggleAttribute(a, h); }); }
export function setPane(k, show) {
  try { localStorage.setItem(paneKey(k), show ? '0' : '1'); } catch (e) {}
  document.documentElement.toggleAttribute(PANES[k], !show);
  const b = document.querySelector(`[data-pane="${k}"]`); if (b) b.setAttribute('aria-pressed', String(show));
}
const paneShown = k => !document.documentElement.hasAttribute(PANES[k]);
const narrow = () => matchMedia('(max-width: 900px)').matches;

function shell(active) {
  const nav = NAV[session.me.role] || NAV.teacher;
  const top = active.split('/')[0];
  const isOn = k => k === active || (!nav.some(([x]) => x === active) && k === top);
  const cur = nav.find(([k]) => isOn(k));
  applyPanes();
  $('#app').innerHTML = `<div class="shell">
  <aside class="sidebar" id="sidebar">
    <a class="brand" href="#/${home_()}"><span class="brand-mark" aria-hidden="true">SP</span>Science Practicals</a>
    <nav aria-label="Main">${nav.map(([k, l, s]) => `<a href="#/${k}"${isOn(k) ? ' aria-current="page"' : ''}>${esc(l)}${s ? ` <small>${esc(s)}</small>` : ''}</a>`).join('')}</nav>
    <div class="side-foot">
      <div class="who"><strong>${esc(session.me.name)}</strong><br>${esc(ROLE_LABEL[session.me.role] || session.me.role)}</div>
      <div class="row between">${themePicker()}${session.me.hasPassword ? '<button class="linkbtn xs" id="chpw">Password</button>' : ''}</div>
      <button class="btn small block" id="signout">Sign out</button>
    </div>
  </aside>
  <div class="scrim" id="scrim"></div>
  <div class="main">
    <div class="topbar">
      <button class="tb-btn" data-pane="nav" aria-pressed="${paneShown('nav')}" aria-controls="sidebar" title="Show or hide the menu">${icon('nav')}</button>
      <span class="crumb">${cur ? `<b>${esc(cur[1])}</b>` : ''}</span>
      <span class="sp"></span>
      <button class="tb-btn tg-l" data-pane="l" aria-pressed="${paneShown('l')}" title="Show or hide the left panel">${icon('paneL')}<span>Left panel</span></button>
      <button class="tb-btn tg-r" data-pane="r" aria-pressed="${paneShown('r')}" title="Show or hide the right panel">${icon('paneR')}<span>Right panel</span></button>
    </div>
    <main id="view" tabindex="-1"></main>
  </div></div>`;
  $('#signout').onclick = async () => { await logout(); saveSession(); go('#/login'); render(); };
  const cp = $('#chpw'); if (cp) cp.onclick = () => passwordDialog();
  document.querySelectorAll('[data-pane]').forEach(b => b.onclick = () => {
    const k = b.dataset.pane;
    if (k === 'nav' && narrow()) { $('#sidebar').classList.toggle('open'); return; } // phones: the menu slides in over the page
    setPane(k, !paneShown(k));
  });
  $('#scrim').onclick = () => $('#sidebar').classList.remove('open');
  wireThemes();
}

const saveSession = () => { try { if (session.me) sessionStorage.setItem('sp_session', JSON.stringify(session)); else sessionStorage.removeItem('sp_session'); } catch (e) {} };
const AUTH_ERR = {
  bad_login: 'That username and password don’t match. Check them, or ask the HOD to reset your password.',
  too_many_attempts: 'Too many wrong tries. Wait 10 minutes, or ask the HOD to reset your password.',
  password_too_short: 'Use at least 8 characters.', wrong_current_password: 'Your current password isn’t right.',
  same_password: 'Choose a password that’s different from the temporary one.'
};
const authMsg = e => AUTH_ERR[e.message] || (/not_registered/.test(e.message) ? 'Your account isn’t on the staff list yet. Ask the HOD to add you in People & roles.' : 'Sign-in failed: ' + e.message);

async function loginView() {
  document.documentElement.dataset.theme = 'teal';
  const google = !isDemo() && CONFIG.GOOGLE_CLIENT_ID;
  $('#app').innerHTML = `<main class="login">
    <div><span class="brand"><span class="brand-mark" aria-hidden="true">SP</span>Science Practicals</span></div>
    <form id="lf" class="card stack" style="padding:20px">
      <div><h1 class="h1">Sign in</h1><p class="lede">Order, prepare and track the department’s practicals.</p></div>
      <label class="fld">Username<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label class="fld">Password<input name="password" type="password" autocomplete="current-password" required></label>
      <p id="lerr" class="err small" role="alert"></p>
      <button class="btn pri big block">Sign in</button>
      <p class="muted xs">New here? The head of department gives you a username and a temporary password. You choose your own password the first time you sign in.</p>
      ${google ? '<hr><div id="gbtn"></div>' : ''}
    </form>
  </main>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const btn = e.target.querySelector('button'); btn.disabled = true; $('#lerr').textContent = '';
    try { await login(f.get('username'), f.get('password')); saveSession(); history.replaceState(null, '', '#/login'); await afterSignIn(); }
    catch (err) { $('#lerr').textContent = authMsg(err); btn.disabled = false; }
  };
  if (google) {
    try { await loadScript('https://accounts.google.com/gsi/client'); } catch (e) { return; }
    window.google.accounts.id.initialize({ client_id: CONFIG.GOOGLE_CLIENT_ID, hd: CONFIG.SCHOOL_DOMAIN || undefined, callback: async r => {
      Object.assign(session, { idToken: r.credential, token: null });
      try { await refresh(); saveSession(); history.replaceState(null, '', '#/login'); await boot(true); }
      catch (e) { session.idToken = null; $('#lerr').textContent = authMsg(e); }
    } });
    window.google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', text: 'signin_with' });
  }
}

async function afterSignIn() { if (session.me.mustChange) return firstPasswordView(); await boot(); }

/** Shown after signing in with a temporary password. Nothing else works until a new password is set. */
function firstPasswordView() {
  document.documentElement.dataset.theme = 'teal';
  $('#app').innerHTML = `<main class="login">
    <span class="brand"><span class="brand-mark" aria-hidden="true">SP</span>Science Practicals</span>
    <form id="nf" class="card stack" style="padding:20px">
      <h1 class="h1">Choose your password</h1>
      <p class="muted small">Hello ${esc(session.me.name)}. You signed in with a temporary password. Choose your own now — at least 8 characters. Only you will know it.</p>
      <label class="fld">New password<input name="p1" type="password" autocomplete="new-password" minlength="8" required></label>
      <label class="fld">Type it again<input name="p2" type="password" autocomplete="new-password" minlength="8" required></label>
      <p id="nerr" class="err small" role="alert"></p>
      <button class="btn pri big block">Save and continue</button>
      <button type="button" class="linkbtn small" id="cancelNew">Sign out</button>
    </form></main>`;
  $('#nf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    if (f.get('p1') !== f.get('p2')) { $('#nerr').textContent = 'The two passwords don’t match.'; return; }
    try { await changePassword('', f.get('p1')); saveSession(); toast('Password saved'); await boot(); } catch (err) { $('#nerr').textContent = authMsg(err); }
  };
  $('#cancelNew').onclick = async () => { await logout(); saveSession(); render(); };
}

/** Change password from the sidebar. */
function passwordDialog() {
  const d = modal(`<div class="row between"><h2 class="h2">Change password</h2><button class="icon-btn" data-close aria-label="Close">×</button></div>
    <form id="cpf" class="stack">
      <label class="fld">Current password<input name="cur" type="password" autocomplete="current-password" required></label>
      <label class="fld">New password (at least 8 characters)<input name="p1" type="password" autocomplete="new-password" minlength="8" required></label>
      <label class="fld">Type it again<input name="p2" type="password" autocomplete="new-password" minlength="8" required></label>
      <p id="cperr" class="err small" role="alert"></p>
      <div class="row end gap"><button type="button" class="btn" data-close>Cancel</button><button class="btn pri">Save password</button></div></form>`);
  d.querySelector('#cpf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    if (f.get('p1') !== f.get('p2')) { d.querySelector('#cperr').textContent = 'The two new passwords don’t match.'; return; }
    try { await changePassword(f.get('cur'), f.get('p1')); saveSession(); closeModal(); toast('Password changed'); } catch (err) { d.querySelector('#cperr').textContent = authMsg(err); }
  };
}
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });

const signedOutBy = e => /token|not_signed|session_expired|not_registered/.test(e.message);
function signOutHere() { Object.assign(session, { me: null, token: null, idToken: null }); clearCache(); saveSession(); go('#/login'); return render(); }

async function boot(loaded) {
  // Data this person loaded last time shows straight away; fresh data then loads quietly behind it.
  const cached = !loaded && loadCached();
  try { if (!loaded && !cached) await refresh(); }
  catch (e) {
    if (/must_change_password/.test(e.message)) return firstPasswordView();
    if (signedOutBy(e)) return signOutHere();
    toast('Could not load data: ' + e.message, 'bad'); }
  applyTheme();
  if (!location.hash || location.hash === '#/login') go('#/' + home_()); else render();
  if (cached) refreshInBackground();
}

/* Fresh data loaded behind a page already on screen. The page is drawn again only if something changed and the
   person isn't in the middle of something (typing, a pop-up open, or the order form). */
let bgRunning = null, bgAgain = false;
function refreshInBackground() {
  if (bgRunning) { bgAgain = true; return bgRunning; }
  bgRunning = (async () => {
    try {
      const changed = await refresh({ quiet: true });
      if (changed && session.me && safeToRedraw()) await render();
    } catch (e) {
      if (/must_change_password/.test(e.message)) firstPasswordView();
      else if (signedOutBy(e)) signOutHere();
      else console.warn('Background refresh failed:', e.message);
    } finally {
      bgRunning = null;
      if (bgAgain) { bgAgain = false; refreshInBackground(); }
    }
  })();
  return bgRunning;
}
function safeToRedraw() {
  if (document.getElementById('overlay')) return false;
  const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
  return !/^#\/order\b/.test(location.hash);
}

export async function render() {
  if (!session.me) return loginView();
  if (session.me.mustChange) return firstPasswordView();
  const [name, ...rest] = location.hash.replace(/^#\//, '').split('?')[0].split('/');
  if (ROUTES[name] && !(ALLOWED[session.me.role] || ALLOWED.teacher).includes(name)) { go('#/' + home_()); return; }
  const view = ROUTES[name] ? name : home_();
  shell(ROUTES[name] ? [name, ...rest].join('/') : view);
  const el = $('#view');
  try { await ROUTES[view].render(el, rest, new URLSearchParams(location.hash.split('?')[1] || '')); }
  catch (e) { console.error(e); el.innerHTML = `<div class="empty">Something went wrong: ${esc(e.message)}</div>`; }
}
/** Open a page of the app in a new tab, still signed in. window.open (unlike a plain target=_blank link) keeps the
 *  opener, so the browser copies this tab's sessionStorage — where the sign-in lives — into the new tab. */
export function openTab(hash) { const w = window.open(location.pathname + location.search + hash, '_blank'); if (!w) go(hash); }
/** Show the page again after a save. The save is already in the tab's data, so the page updates at once and the
 *  rest (history, logs, other people's changes) loads quietly behind it. */
export async function reload() {
  if (savedLocally()) { await render(); refreshInBackground(); return; }
  await refresh(); await render();
}

window.addEventListener('hashchange', () => { closeModal(); render(); }); // a pop-up never outlives the page it was opened on
(async () => {
  try { const s = JSON.parse(sessionStorage.getItem('sp_session') || 'null'); if (s && s.me && (s.token || s.idToken)) Object.assign(session, s); } catch (e) {}
  if (session.me) await boot(); else render();
})();
