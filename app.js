'use strict';

// Versión de la app (se ve en la pantalla de inicio). Arreglos y ajustes: 0.1.x; novedades: 0.x.0.
const APP_VERSION = '0.5.0';
const DISPLAY_KEY = 'passctrl:display';
const PROFILE_KEY = 'passctrl:profile'; // perfil a la vista en este dispositivo (solo su id)
const FACE_HINT_KEY = 'passctrl:faceHint'; // 'off' = no volver a ofrecer Face ID al entrar
const INSTALL_HINT_KEY = 'passctrl:installHint';
const IDLE_LOCK_MS = 5 * 60 * 1000; // se bloquea sola tras este tiempo sin usarla
const MIN_MASTER = 12;

const ICONS = {
  key: '<circle cx="8" cy="16" r="4.2"/><path d="M11 13l8.5-8.5M16 8l3 3M13.5 10.5l2 2"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.8-4 3.9-6 7.5-6s6.7 2 7.5 6"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
  open: '<path d="M14 4.5h5.5V10M19.5 4.5L11 13"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  face: '<path d="M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2"/><path d="M9 9v1.4M15 9v1.4M12.2 9v3.6h-1M9 15.2c1.8 1.4 4.2 1.4 6 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4.5 19.5l1-4L16 5a2.1 2.1 0 0 1 3 3L8.5 18.5z"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  folder: '<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  sheet: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 9.7h17M3.5 14.3h17M9.2 5v14M14.8 5v14"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.2-1.8-.5-1-.1-2.2 1.1-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".6" fill="currentColor"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.8-1.1 1.5v.4"/><circle cx="12" cy="16.8" r=".6" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.8 1.17V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-2.9-1.08l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.09 14H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.28-2.9l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.8 1.18l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
};
const icon = (name, size = 22) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// Logo de PassCTRL (by OmT Finance), como las demás apps 2.0: una llave blanca sobre un cuadrado redondeado
// con degradado de acero. En la entrada el cuadrado aparece, la llave se dibuja, salen los dientes y un
// brillo lo recorre (clases lg-*, animadas solo dentro de .splash).
// Cada logo lleva sus propios id (puede haber varios en la página).
let logoCount = 0;
function logoSVG(size) {
  const n = logoCount++;
  return `
    <svg class="logo-mark" viewBox="0 0 120 120" width="${size}" height="${size}" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <defs>
        <linearGradient id="pss-bg${n}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#1e293b"/><stop offset=".55" stop-color="#475569"/><stop offset="1" stop-color="#a3b3c9"/>
        </linearGradient>
        <linearGradient id="pss-gl${n}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="pss-sh${n}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="pss-cl${n}"><rect width="120" height="120" rx="26.9"/></clipPath>
      </defs>
      <g class="lg-tile">
        <rect width="120" height="120" rx="26.9" fill="url(#pss-bg${n})"/>
        <rect width="120" height="120" rx="26.9" fill="url(#pss-gl${n})"/>
      </g>
      <g clip-path="url(#pss-cl${n})"><rect class="lg-shine" x="-50" y="-10" width="34" height="140" fill="url(#pss-sh${n})"/></g>
      <g transform="rotate(-45 60 60)" stroke="#fff" stroke-width="7">
        <circle class="lg-doc" pathLength="1" cx="38" cy="60" r="16.5"/>
        <path class="lg-fold" pathLength="1" d="M54.5 60H98"/>
        <path class="lg-dot" d="M82 60v12M96 60v14"/>
      </g>
    </svg>`;
}
document.querySelectorAll('[data-logo]').forEach((el) => { el.innerHTML = logoSVG(Number(el.dataset.logo)); });
document.getElementById('app-version').textContent = `Versión ${APP_VERSION}`;

// ---------- Utilidades ----------

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (_) { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* sin almacenamiento */ } };
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const byName = (a, b) => a.n.localeCompare(b.n, 'es', { numeric: true, sensitivity: 'base' }) || (a.u || '').localeCompare(b.u || '', 'es');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Solo se abren enlaces web: nada de javascript:, data: ni otros esquemas
function webLink(text) {
  const s = String(text || '').trim();
  if (!s) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[\w.-]+:\d+(\/|$)/.test(s) ? s : `https://${s}`);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? url.href : '';
  } catch (_) { return ''; }
}
async function copy(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copiada`.replace('Usuario copiada', 'Usuario copiado'));
  } catch (_) { toast('No se ha podido copiar. Tócala en la lista y cópiala a mano.', { warn: true }); }
}

// ---------- Face ID / Touch ID ----------
// Se ofrece la primera vez que se entra con la clave maestra; desde entonces, la app lo pide sola al abrirse.

const faceName = () => (isIOS ? 'Face ID' : /Macintosh/.test(ua) ? 'Touch ID' : 'la huella o la cara');
const faceReady = (async () => {
  if (!window.PublicKeyCredential || !navigator.credentials?.create) return false;
  const [mine, can] = await Promise.all([
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(),
    PublicKeyCredential.getClientCapabilities?.() || {},
  ]);
  return mine && can['extension:prf'] !== false; // hace falta para descifrar, no solo para reconocer (iOS 18, macOS 15)
})().catch(() => false);

const face = { busy: false, ended: 0 };
// `auto`: la pide la app sin que se haya tocado nada. Si el sistema no deja o se cancela, queda el botón.
async function tryFace(auto) {
  if (face.busy || document.hidden || Vault.open || !Vault.hasFace || !$('lock-form')) return;
  if (auto && Date.now() - face.ended < 1500) return; // la propia ventana de Face ID oculta y enseña la página
  face.busy = true;
  try {
    await Vault.unlockFace();
    touch();
    if (!$('lock-form')) return;
    showList();
    Vault.sync();
  } catch (_) {
    if (Vault.open || !$('lock-form')) return;
    if (!Vault.hasFace) renderLock(`${faceName()} ya no sirve para abrir esta copia. Entra con tu clave maestra y actívalo otra vez.`);
    else if (!auto) {
      $('l-err').textContent = `No se ha podido abrir con ${faceName()}. Prueba otra vez o usa tu clave maestra.`;
      $('l-err').hidden = false;
    }
  } finally { face.busy = false; face.ended = Date.now(); }
}

async function offerFace() {
  if (Vault.hasFace || load(FACE_HINT_KEY, null) === 'off' || !await faceReady) return;
  if (Vault.open && !document.querySelector('.sheet-backdrop')) openFaceSheet(true);
}

function openFaceSheet(offer = false) {
  const on = Vault.hasFace, name = faceName();
  const back = newSheet(true);
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${name}">
      <span class="lock-badge">${icon('face', 30)}</span>
      <h2 class="sheet-title">${on ? `Se abre con ${name}` : `Abrir con ${name}`}</h2>
      <p class="small muted">${on ? `La app lo pide sola al abrirse en este dispositivo. Si lo desactivas, entrarás con la clave maestra.`
        : `La app se abrirá sola con ${name} en este dispositivo, sin escribir la clave maestra. Guárdala igualmente: la necesitas para entrar en otros dispositivos.`}</p>
      <p class="err" id="face-err" role="alert" hidden></p>
      <div class="sheet-actions">
        <button class="ghost-btn" type="button" id="face-no">${offer ? 'Ahora no' : 'Cerrar'}</button>
        <button class="done-btn" type="button" id="face-go">${on ? 'Desactivar' : 'Activar'}</button>
      </div>
    </div>`;
  $('face-no').addEventListener('click', () => { if (offer) save(FACE_HINT_KEY, 'off'); closeSheet(); });
  $('face-go').addEventListener('click', async () => {
    if (on) { Vault.faceOff(); save(FACE_HINT_KEY, 'off'); closeSheet(); toast(`Ya no se abre con ${name}`); return; }
    $('face-go').disabled = true;
    face.busy = true;
    try {
      await Vault.faceEnable();
      save(FACE_HINT_KEY, null);
      closeSheet();
      toast(`Lista para abrir con ${name}`);
    } catch (err) {
      const el = $('face-err');
      if (!el) return;
      const never = err.message === 'no-prf' || err.name === 'NotSupportedError';
      if (never) save(FACE_HINT_KEY, 'off');
      el.textContent = never ? 'Este dispositivo no permite abrir así los datos cifrados: hace falta iOS 18, macOS 15 o posterior.'
        : 'No se ha activado. Comprueba que el llavero de iCloud está encendido y vuelve a intentarlo.';
      el.hidden = false;
      $('face-go').disabled = false;
    } finally { face.busy = false; face.ended = Date.now(); }
  });
}

// Si el llavero rellena la clave maestra (o se pega), se entra sin tener que pulsar el botón
function goWhenFilled() {
  const pass = $('l-pass'), user = $('l-user'), go = $('l-go');
  let size = 0, timer = 0;
  const filled = () => ['autofill', '-webkit-autofill'].some((c) => { try { return pass.matches(`:${c}`); } catch (_) { return false; } });
  const look = () => {
    const jump = pass.value.length - size;
    size = pass.value.length;
    if (!pass.value || (jump < 6 && !(jump > 0 && filled()))) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (pass.isConnected && !go.disabled && pass.value && user.value.trim()) go.click(); }, 250); // que llegue también el usuario
  };
  pass.addEventListener('input', look);
  pass.addEventListener('change', look);
}

// ---------- Entrar, crear la cuenta y desbloquear ----------

const view = $('view');
let loginMode = 'login';

function show() {
  if (Vault.open) return showList();
  return Vault.hasLocal ? renderLock() : renderLogin();
}

async function submitting(button, busyText, work) {
  const label = button.textContent;
  const err = $('l-err');
  err.hidden = true;
  button.disabled = true;
  button.textContent = busyText;
  await new Promise((r) => { setTimeout(r, 30); }); // que se vea el texto antes de calcular la clave
  try {
    await work();
    touch();
    showList();
    offerFace();
    return true;
  } catch (e) {
    err.textContent = Vault.errorText(e);
    err.hidden = false;
    button.disabled = false;
    button.textContent = label;
    return false;
  }
}

function renderLogin() {
  const create = loginMode === 'create';
  view.innerHTML = `
    <section class="home-hero">
      <h1>Tus claves</h1>
      <p>Las contraseñas de tus aplicaciones, cifradas en este dispositivo y al día en todos los demás.</p>
    </section>
    <form class="card login" id="login-form">
      <div class="seg" role="group" aria-label="Cuenta">
        <button type="button" data-mode="login" class="${create ? '' : 'on'}" aria-pressed="${!create}">Entrar</button>
        <button type="button" data-mode="create" class="${create ? 'on' : ''}" aria-pressed="${create}">Crear cuenta</button>
      </div>
      <label class="field"><span>Usuario</span><input id="l-user" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="80" required /></label>
      <label class="field"><span>Clave maestra</span><input id="l-pass" name="password" type="password" autocomplete="${create ? 'new-password' : 'current-password'}" required /></label>
      ${create ? `
        <label class="field"><span>Repite la clave maestra</span><input id="l-pass2" type="password" autocomplete="new-password" required /></label>
        <div class="warn-box">
          <b>Si olvidas la clave maestra, no hay forma de recuperarla.</b>
          <p>Nadie más la conoce ni puede restablecerla. Tendrías que crear otra cuenta e importar de nuevo el Excel. Usa al menos ${MIN_MASTER} caracteres; una frase de varias palabras va muy bien.</p>
          <label class="check"><input type="checkbox" id="l-ok" /> <span>Lo entiendo y la he guardado bien</span></label>
        </div>` : ''}
      <p class="err" id="l-err" role="alert" hidden></p>
      <button class="primary-btn" id="l-go" type="submit">${create ? 'Crear cuenta' : 'Entrar'}</button>
    </form>`;
  view.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { loginMode = b.dataset.mode; renderLogin(); }));
  if (!create) goWhenFilled();
  $('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if ($('l-go').disabled) return undefined;
    const fail = (text) => { $('l-err').hidden = false; $('l-err').textContent = text; };
    const user = $('l-user').value, pass = $('l-pass').value;
    if (!user.trim()) return fail('Escribe un usuario.');
    if (create && pass.length < MIN_MASTER) return fail(`La clave maestra necesita al menos ${MIN_MASTER} caracteres.`);
    if (create && pass !== $('l-pass2').value) return fail('Las dos claves maestras no coinciden.');
    if (create && !$('l-ok').checked) return fail('Marca la casilla: sin la clave maestra no se pueden recuperar los datos.');
    submitting($('l-go'), create ? 'Creando…' : 'Entrando…', () => (create ? Vault.create(user, pass) : Vault.login(user, pass)));
  });
}

function renderLock(message = '') {
  const withFace = Vault.hasFace;
  view.innerHTML = `
    <section class="home-hero">
      <span class="lock-badge">${icon('lock', 30)}</span>
      <h1>Bloqueada</h1>
      <p>${esc(message || (withFace ? `Ábrela con ${faceName()} o con tu clave maestra.` : 'Escribe tu clave maestra para ver tus claves.'))}</p>
    </section>
    ${withFace ? `<div class="login bare"><button type="button" class="primary-btn" id="l-face">${icon('face')}Abrir con ${faceName()}</button></div>` : ''}
    <form class="card login" id="lock-form">
      <label class="field"><span>Usuario</span><input id="l-user" name="username" autocomplete="username" value="${esc(Vault.name)}" readonly /></label>
      <label class="field"><span>Clave maestra</span><input id="l-pass" name="password" type="password" autocomplete="current-password" required /></label>
      <p class="err" id="l-err" role="alert" hidden></p>
      <button class="${withFace ? 'ghost-big' : 'primary-btn'}" id="l-go" type="submit">Desbloquear</button>
    </form>
    <button type="button" class="link-btn" id="l-other">He olvidado la clave o quiero usar otra cuenta</button>`;
  $('lock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('l-go').disabled) return;
    Vault.cancelFace();
    const ok = await submitting($('l-go'), 'Desbloqueando…', () => Vault.unlock($('l-pass').value));
    if (ok) Vault.sync(); else $('l-pass')?.select();
  });
  $('l-other').addEventListener('click', confirmForget);
  $('l-face')?.addEventListener('click', () => { $('l-err').hidden = true; tryFace(false); });
  goWhenFilled();
  if (!withFace && !document.body.classList.contains('booting') && matchMedia('(pointer: fine)').matches) $('l-pass').focus();
}

function lockNow(message) {
  Vault.lock();
  importing = null;
  query = '';
  closeSheet();
  closeMenu();
  $('toast').hidden = true;
  $('file-open').value = '';
  renderLock(message);
}

function confirmForget() {
  const pending = Vault.pending;
  confirmSheet({
    title: 'Quitar la cuenta de este dispositivo',
    text: `Se borra la copia cifrada de aquí. ${pending ? 'Ojo: hay cambios que todavía no han subido a la nube y se perderán.' : 'En la nube y en tus otros dispositivos sigue igual.'} Si has olvidado la clave maestra, crea después una cuenta con otro usuario y vuelve a importar el Excel.`,
    ok: 'Quitar',
    run: () => { Vault.forget(); save(FACE_HINT_KEY, null); loginMode = 'login'; show(); },
  });
}

// ---------- Bloqueo por inactividad ----------
// En el iPhone los temporizadores se paran en segundo plano: por eso se mira también la hora al volver.

let lastUse = Date.now();
function touch() { lastUse = Date.now(); }
function checkIdle() {
  if (!Vault.open || Date.now() - lastUse < IDLE_LOCK_MS) return false;
  lockNow('Se ha bloqueado sola por no usarla.');
  return true;
}
// Primero se comprueba y luego se apunta el uso: el toque que despierta la pantalla no evita el bloqueo.
['pointerdown', 'keydown', 'input', 'wheel', 'touchmove'].forEach((type) =>
  document.addEventListener(type, () => { if (checkIdle()) tryFace(true); touch(); }, { capture: true, passive: true }));
setInterval(checkIdle, 5000);
document.addEventListener('visibilitychange', () => {
  // Fuera de la vista no queda nada a la vista en el selector de apps
  document.body.classList.toggle('away', document.hidden);
  if (!document.hidden) { checkIdle(); tryFace(true); }
});
window.addEventListener('pageshow', () => { if (checkIdle()) tryFace(true); });

// ---------- Lista ----------

let query = '';
let profile = load(PROFILE_KEY, Vault.MAIN);
// El perfil a la vista; si se ha borrado (aquí o en otro dispositivo), el principal
const current = () => { const all = Vault.profiles(); return all.find((p) => p.id === profile) || all[0]; };
function setProfile(id) { profile = id; save(PROFILE_KEY, id); drawList(); }

function drawProfiles() {
  const now = current();
  $('profiles').innerHTML = `
    <div class="seg" role="group" aria-label="Perfil">${Vault.profiles().map((p) =>
      `<button type="button" data-profile="${esc(p.id)}" class="${p.id === now.id ? 'on' : ''}" aria-pressed="${p.id === now.id}">${esc(p.n)}</button>`).join('')}</div>
    <button type="button" class="round-btn plain" id="profile-edit" aria-label="Perfiles" title="Perfiles">${icon('folder')}</button>`;
  $('profile-edit').addEventListener('click', openProfiles);
  const bar = $('profiles').firstElementChild, on = bar.querySelector('.on');
  bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2; // el elegido, a la vista
  $('profiles').querySelectorAll('[data-profile]').forEach((b) => b.addEventListener('click', () => setProfile(b.dataset.profile)));
}

function showList() {
  view.innerHTML = `
    <div class="profiles" id="profiles"></div>
    <div class="list-head">
      <input class="search" id="search" type="search" placeholder="Buscar" aria-label="Buscar" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search" />
      <button type="button" class="round-btn" id="add" aria-label="Añadir clave" title="Añadir clave">${icon('plus')}</button>
    </div>
    <div id="list"></div>
    <div class="home-actions"><button type="button" class="ghost-big" id="import">${icon('sheet', 20)}Importar claves</button></div>
    <p class="home-note" id="sync-note" role="status"></p>`;
  $('search').value = query;
  $('search').addEventListener('input', (e) => { query = e.target.value; drawList(); });
  $('add').addEventListener('click', () => openEdit(null));
  $('import').addEventListener('click', pickExcel);
  $('list').addEventListener('click', onListClick);
  $('sync-note').addEventListener('click', () => (Vault.stale ? openNewMaster() : Vault.sync()));
  drawList();
  drawStatus();
}

function drawList() {
  const box = $('list');
  if (!box) return;
  drawProfiles();
  const here = current().id;
  const words = plain(query).split(/\s+/).filter(Boolean);
  const hits = Vault.list().filter((it) => words.every((w) => plain(`${it.n} ${it.u} ${it.g} ${it.l}`).includes(w)));
  const found = hits.filter((it) => Vault.profileOf(it) === here).sort(byName);
  if (!found.length) {
    const others = words.length ? Vault.profiles().filter((p) => hits.some((it) => Vault.profileOf(it) === p.id)).map((p) => `«${esc(p.n)}»`) : [];
    box.innerHTML = `<p class="empty">${words.length ? `Ninguna clave de este perfil coincide con la búsqueda.${others.length ? ` Sí hay en ${others.join(', ')}.` : ''}`
      : 'Todavía no hay claves en este perfil. Importa un archivo o añade la primera con +.'}</p>`;
    return;
  }
  const groups = new Map([['', []]]);
  for (const it of found) { const g = it.g || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(it); }
  const named = [...groups.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
  box.innerHTML = ['', ...named].filter((g) => groups.get(g).length).map((g) => `
    <section class="group">
      <h2 class="label">${g ? esc(g) : 'Aplicaciones'}</h2>
      <div class="doc-list card">${groups.get(g).map((it) => `
        <div class="doc-row" data-id="${esc(it.id)}">
          <button type="button" class="doc-open" data-do="open"><span><b>${esc(it.n)}</b><small>${it.u ? esc(it.u) : 'Sin usuario'}</small></span></button>
          ${webLink(it.l) ? `<a class="row-btn" href="${esc(webLink(it.l))}" target="_blank" rel="noopener noreferrer" aria-label="Abrir enlace de ${esc(it.n)}" title="Abrir enlace">${icon('open', 20)}</a>` : ''}
          ${it.u ? `<button type="button" class="row-btn" data-do="user" aria-label="Copiar usuario de ${esc(it.n)}" title="Copiar usuario">${icon('user', 20)}</button>` : ''}
          ${it.p ? `<button type="button" class="row-btn" data-do="pass" aria-label="Copiar contraseña de ${esc(it.n)}" title="Copiar contraseña">${icon('key', 20)}</button>` : ''}
        </div>`).join('')}
      </div>
    </section>`).join('');
}
function onListClick(e) {
  const b = e.target.closest('[data-do]');
  const it = b && Vault.list().find((o) => o.id === b.closest('[data-id]').dataset.id);
  if (!it) return;
  if (b.dataset.do === 'user') copy(it.u, 'Usuario');
  else if (b.dataset.do === 'pass') copy(it.p, 'Contraseña');
  else openItem(it.id);
}

function statusText() {
  const { state, error } = Vault.status;
  if (state === 'sync') return 'Sincronizando…';
  if (state === 'offline') return Vault.pending ? 'Sin conexión. Los cambios subirán cuando vuelva.' : 'Sin conexión. Ves la última copia guardada.';
  if (state === 'error') return error;
  return Vault.pending ? 'Hay cambios por subir.' : 'Cifrado y sincronizado.';
}
function drawStatus() {
  const el = $('sync-note');
  if (el) { el.textContent = statusText(); el.classList.toggle('bad', Vault.status.state === 'error'); }
}

let staleAsked = false; // se pide una vez; luego queda el aviso de debajo de la lista
Vault.onChange = (what) => {
  if (what === 'locked') { // otra pestaña ha quitado o cambiado la cuenta
    if (Vault.hasLocal && $('lock-form') && $('l-user').value === Vault.name) return;
    lockNow();
    if (!Vault.hasLocal) { loginMode = 'login'; renderLogin(); }
    return;
  }
  if (what === 'items') drawList();
  drawStatus();
  if (Vault.stale && !staleAsked) { staleAsked = true; if (!document.querySelector('.sheet-backdrop')) openNewMaster(); }
  if (!Vault.stale) staleAsked = false;
};

async function change(edit, done) {
  try { await Vault.change(edit); if (done) toast(done); return true; }
  catch (err) { toast(Vault.errorText(err), { warn: true }); return false; }
}

// ---------- Ver una clave ----------

function openItem(id) {
  const it = Vault.list().find((o) => o.id === id);
  if (!it) return;
  const link = webLink(it.l);
  const back = newSheet();
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(it.n)}">
      <h2 class="sheet-title">${esc(it.n)}</h2>
      ${it.g ? `<p class="small muted">${esc(it.g)}</p>` : ''}
      <div class="rows">
        <div class="row"><div><small>Usuario</small><span class="val">${it.u ? esc(it.u) : '—'}</span></div>
          ${it.u ? `<button type="button" class="row-btn" data-copy="u" aria-label="Copiar usuario" title="Copiar usuario">${icon('copy', 20)}</button>` : ''}</div>
        <div class="row"><div><small>Contraseña</small><span class="val mono" id="secret">${it.p ? esc(it.p) : '—'}</span></div>
          ${it.p ? `<button type="button" class="row-btn" data-copy="p" aria-label="Copiar contraseña" title="Copiar contraseña">${icon('copy', 20)}</button>` : ''}</div>
        ${it.l ? `<div class="row"><div><small>Enlace</small><span class="val">${esc(it.l)}</span></div>
          ${link ? `<a class="row-btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir enlace" title="Abrir enlace">${icon('open', 20)}</a>` : ''}</div>` : ''}
      </div>
      <div class="action-list">
        <button type="button" class="action" id="edit">${icon('edit', 20)}Editar</button>
        <button type="button" class="action danger" id="del">${icon('trash', 20)}Borrar</button>
        <button type="button" class="action" data-close>Cerrar</button>
      </div>
    </div>`;
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
  back.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copy(it[b.dataset.copy], b.dataset.copy === 'u' ? 'Usuario' : 'Contraseña')));
  $('edit').addEventListener('click', () => openEdit(it));
  $('del').addEventListener('click', () => confirmSheet({
    title: `Borrar «${it.n}»`,
    text: `Se borra en todos tus dispositivos y no se puede deshacer.${it.src ? ' Si sigue en tu archivo, volverá a aparecer como nueva al importarlo.' : ''}`,
    ok: 'Borrar',
    run: () => change({ removes: [it.id] }, 'Clave borrada'),
  }));
}

// ---------- Añadir o editar ----------
// La contraseña va a la vista, en un campo de texto normal: así el navegador no ofrece guardarla ni la corrige.

function openEdit(it) {
  const all = Vault.profiles();
  const mine = it ? Vault.profileOf(it) : current().id;
  const groupsIn = (id) => [...new Set(Vault.list().filter((o) => Vault.profileOf(o) === id).map((o) => o.g).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const off = 'autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"';
  const back = newSheet();
  back.innerHTML = `
    <form class="sheet" id="edit-form" role="dialog" aria-modal="true" aria-label="${it ? 'Editar clave' : 'Nueva clave'}">
      <h2 class="sheet-title">${it ? 'Editar clave' : 'Nueva clave'}</h2>
      <label class="field"><span>Aplicación</span><input id="e-n" value="${esc(it?.n)}" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="200" required /></label>
      <label class="field"><span>Usuario</span><input id="e-u" value="${esc(it?.u)}" ${off} maxlength="200" /></label>
      <div class="field"><label for="e-p">Contraseña</label>
        <input id="e-p" class="secret-input" value="${esc(it?.p)}" ${off} maxlength="500" /></div>
      <label class="field"><span>Enlace</span><input id="e-l" value="${esc(it?.l)}" type="text" inputmode="url" ${off} maxlength="1000" /></label>
      <label class="field"><span>Grupo</span><select id="e-g"></select></label>
      <label class="field" id="e-new" hidden><span>Nombre del grupo nuevo</span><input id="e-g2" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="80" /></label>
      ${all.length > 1 ? `<label class="field"><span>Perfil</span><select id="e-w">${all.map((p) => `<option value="${esc(p.id)}" ${p.id === mine ? 'selected' : ''}>${esc(p.n)}</option>`).join('')}</select></label>` : ''}
      <p class="err" id="e-err" role="alert" hidden></p>
      <div class="sheet-actions">
        <button class="ghost-btn" type="button" data-close>Cancelar</button>
        <button class="done-btn" type="submit">Guardar</button>
      </div>
    </form>`;
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
  // Los grupos ya creados en el perfil elegido y, al final, crear uno
  const isNew = () => !!$('e-g').selectedOptions[0]?.dataset.new;
  const fillGroups = (id, chosen) => {
    const names = groupsIn(id);
    if (chosen && !names.includes(chosen)) names.push(chosen);
    $('e-g').innerHTML = `<option value="">Ninguno</option>${names.map((g) => `<option value="${esc(g)}" ${g === chosen ? 'selected' : ''}>${esc(g)}</option>`).join('')}<option value="" data-new="1">Crear grupo nuevo…</option>`;
  };
  fillGroups(mine, it?.g || '');
  $('e-g').addEventListener('change', () => { $('e-new').hidden = !isNew(); if (isNew()) $('e-g2').focus(); });
  $('e-w')?.addEventListener('change', () => { if (!isNew()) fillGroups($('e-w').value, $('e-g').value); });
  $('edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = (id) => $(id).value.trim();
    const next = { n: val('e-n'), u: val('e-u'), p: $('e-p').value, l: val('e-l'), g: isNew() ? val('e-g2').replace(/\s+/g, ' ') : $('e-g').value };
    // Si ya existe uno igual salvo mayúsculas o tildes, es ese
    if (isNew()) next.g = groupsIn($('e-w')?.value || mine).find((g) => plain(g) === plain(next.g)) || next.g;
    if (!next.n) { $('e-err').hidden = false; $('e-err').textContent = 'Escribe el nombre de la aplicación.'; return; }
    if (isNew() && !next.g) { $('e-err').hidden = false; $('e-err').textContent = 'Escribe el nombre del grupo nuevo o elige otro.'; return; }
    // Se parte de la versión actual, por si ha llegado un cambio de otro dispositivo mientras tanto
    const now = it ? Vault.list().find((o) => o.id === it.id) || it : {};
    const out = { ...now };
    for (const f of ['n', 'u', 'p', 'l', 'g']) if (!it || next[f] !== (it[f] || '')) out[f] = next[f];
    if (it?.src && next.g !== (it.g || '')) out.gx = true; // grupo corregido a mano: el Excel ya no lo cambia
    const to = $('e-w')?.value || mine;
    if (!it || to !== mine) {
      if (it?.src && !out.xw) out.xw = mine; // sigue ligada al Excel de su perfil de origen
      out.w = to;
    }
    closeSheet();
    await change({ puts: [out] }, 'Guardado');
  });
  if (!it && matchMedia('(pointer: fine)').matches) $('e-n').focus();
}

// ---------- Importar un archivo ----------

let importing = null; // el plan, mientras se enseña el resumen
const FIELD = { p: 'contraseña', u: 'usuario', l: 'enlace', g: 'grupo' };

function pickExcel() {
  $('file-open').value = ''; // permite volver a elegir el mismo archivo
  $('file-open').click();
}
$('file-open').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file || !Vault.open) return;
  touch();
  let parsed;
  try {
    if (file.size > 10e6) throw new Error('xlsx');
    const buffer = await file.arrayBuffer();
    const b = new Uint8Array(buffer);
    const zip = b[0] === 0x50 && b[1] === 0x4b; // un .xlsx es un ZIP
    if (!zip && (b[0] === 0xd0 || /^(%PDF|\{\\rtf|bplist)/.test(String.fromCharCode(...b.subarray(0, 6))))) throw new Error('type');
    const rows = zip ? Importer.fromSheet(await Xlsx.read(buffer)) : Importer.fromText(Importer.decode(buffer));
    if (rows?.ask) { if (Vault.open) askOrder(rows.ask); return; }
    parsed = Importer.parse(rows || []);
  } catch (err) {
    toast(err.message === 'old' ? 'Este dispositivo no puede leer Excel: hace falta iOS 16.4 o posterior.'
      : 'No se ha podido leer. Usa un Excel .xlsx sin contraseña de apertura, un .csv o un .txt.', { warn: true });
    return;
  } finally { e.target.value = ''; }
  review(parsed);
});
// Una tabla sin títulos no dice qué columna es la contraseña: se pregunta, para no guardarlas cambiadas.
function askOrder(finish) {
  const back = newSheet(true);
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Orden de las columnas">
      <h2 class="sheet-title">¿En qué orden van los datos?</h2>
      <p class="small muted">El archivo no lleva títulos de columna. Después del nombre de la aplicación vienen:</p>
      <div class="action-list column">
        <button type="button" class="action" data-order="up">Usuario y después contraseña</button>
        <button type="button" class="action" data-order="pu">Contraseña y después usuario</button>
        <button type="button" class="action" data-close>Cancelar</button>
      </div>
    </div>`;
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
  back.querySelectorAll('[data-order]').forEach((b) => b.addEventListener('click', () => { closeSheet(); review(Importer.parse(finish(b.dataset.order))); }));
}
function review(parsed) {
  if (!Vault.open) return;
  if (!parsed.entries.some((o) => o.p)) {
    toast('No se han encontrado claves en ese archivo. Mira los formatos en ⋯ › Ayuda › Instrucciones de uso.', { warn: true });
    return;
  }
  openImport(parsed);
}

// Solo se compara con las claves del perfil a la vista: las de los demás perfiles ni se tocan ni salen como ausentes.
function openImport(parsed, into = current()) {
  const items = Vault.importScope(into.id);
  const pl = Importer.plan(items, parsed);
  importing = pl;
  const manual = items.filter((it) => !it.src && !pl.pairs.some(([, o]) => o.id === it.id)).length;
  const who = (o) => `<b>${esc(o.n)}</b>${o.u ? `<small>${esc(o.u)}</small>` : ''}`;
  const pick = (kind, it, on, extra) => `
    <label class="pick"><input type="checkbox" data-kind="${kind}" value="${esc(it.id)}" ${on ? 'checked' : ''} /><span>${who(it)}${extra ? `<small>${extra}</small>` : ''}</span></label>`;
  const fields = (c) => `Cambia: ${c.fields.map((f) => FIELD[f]).join(', ')}`;
  const section = (title, note, body, count, all) => (count ? `
    <section class="imp"><div class="imp-head"><h3>${title} <span>${count}</span></h3>${all && count > 1 ? `<button type="button" class="link-btn" data-all="${all}">Marcar todas</button>` : ''}</div>
      ${note ? `<p class="small muted">${note}</p>` : ''}<div class="imp-list">${body}</div></section>` : '');
  const groups = [...new Set(pl.fresh.map((o) => o.g).filter(Boolean))];
  const nothing = !pl.fresh.length && !pl.changed.length && !pl.edited.length && !pl.missing.length;
  const notes = [
    pl.same ? `${plural(pl.same, 'clave sigue igual', 'claves siguen igual')}.` : '',
    manual ? `${plural(manual, 'clave añadida a mano no se toca', 'claves añadidas a mano no se tocan')}.` : '',
    parsed.unnamed.length ? `No se importan, porque no se entienden o les falta el nombre, las filas ${esc(parsed.unnamed.join(', '))}.` : '',
    ...groups.map((g) => `En el grupo «${esc(g)}»: ${pl.fresh.filter((o) => o.g === g).map((o) => esc(o.n)).join(', ')}. Si alguna no es de ahí, cámbiala después al editarla: se respetará en las próximas importaciones.`),
  ].filter(Boolean);
  const back = newSheet();
  back.innerHTML = `
    <div class="sheet import-sheet" role="dialog" aria-modal="true" aria-label="Resumen de la importación">
      <h2 class="sheet-title">${nothing ? 'Todo está al día' : 'Revisa antes de guardar'}</h2>
      <p class="small muted">Perfil: <b>${esc(into.n)}</b></p>
      <div class="imp-body">
        ${section('Nuevas', '', pl.fresh.map((o) => `<div class="pick"><span>${who(o)}</span></div>`).join(''), pl.fresh.length)}
        ${section('Cambiadas en el archivo', 'Desmarca las que no quieras actualizar.', pl.changed.map((c) => pick('changed', c.it, true, fields(c))).join(''), pl.changed.length)}
        ${section('Cambiadas por ti en la app', 'El archivo tiene otro valor. Se queda el tuyo; marca las que quieras dejar como en el archivo.', pl.edited.map((c) => pick('edited', c.it, false, fields(c))).join(''), pl.edited.length, 'edited')}
        ${section('Ya no están en el archivo', 'Se conservan. Marca las que quieras borrar.', pl.missing.map((it) => pick('missing', it, false)).join(''), pl.missing.length, 'missing')}
        ${notes.map((t) => `<p class="small muted">${t}</p>`).join('')}
      </div>
      <div class="sheet-actions">
        ${nothing ? '' : '<button class="ghost-btn" type="button" data-close>Cancelar</button>'}
        <button class="done-btn" type="button" id="imp-go">${nothing ? 'Listo' : 'Guardar'}</button>
      </div>
    </div>`;
  const label = () => {
    const n = back.querySelectorAll('[data-kind="missing"]:checked').length;
    if (!nothing) $('imp-go').textContent = n ? `Guardar y borrar ${n}` : 'Guardar';
  };
  back.addEventListener('change', label);
  back.querySelector('[data-close]')?.addEventListener('click', closeSheet);
  back.querySelectorAll('[data-all]').forEach((b) => b.addEventListener('click', () => {
    const boxes = [...back.querySelectorAll(`[data-kind="${b.dataset.all}"]`)];
    const on = boxes.some((c) => !c.checked);
    boxes.forEach((c) => { c.checked = on; });
    b.textContent = on ? 'Desmarcar todas' : 'Marcar todas';
    label();
  }));
  $('imp-go').addEventListener('click', async () => {
    if (importing !== pl) return;
    const take = Object.fromEntries(['changed', 'edited', 'missing'].map((k) =>
      [k, new Set([...back.querySelectorAll(`[data-kind="${k}"]:checked`)].map((c) => c.value))]));
    // Si mientras tanto ha llegado algo de otro dispositivo, se rehace el resumen con lo último
    if (!Vault.profiles().some((p) => p.id === into.id)) {
      closeSheet();
      toast('Ese perfil se ha borrado en otro dispositivo. No se ha importado nada.', { warn: true });
      return;
    }
    const fresh = Importer.plan(Vault.importScope(into.id), parsed);
    if (JSON.stringify(fresh) !== JSON.stringify(pl)) {
      openImport(parsed, into);
      toast('Ha llegado un cambio de otro dispositivo. Revisa otra vez el resumen.', { warn: true });
      return;
    }
    const edit = Importer.apply(pl, take);
    for (const it of edit.puts) if (!it.id) it.w = into.id;
    closeSheet();
    if (edit.puts.length || edit.removes.length) await change(edit, 'Claves actualizadas');
  });
}

// ---------- Perfiles ----------

function openProfiles() {
  const back = newSheet();
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Perfiles">
      <h2 class="sheet-title">Perfiles</h2>
      <p class="small muted">Cada perfil tiene sus claves y su propio archivo. Todos se abren con la misma clave maestra.</p>
      <div class="rows">${Vault.profiles().map((p) => `
        <div class="row"><div><span class="val">${esc(p.n)}</span></div>
          <button type="button" class="row-btn" data-rename="${esc(p.id)}" aria-label="Cambiar el nombre de ${esc(p.n)}" title="Cambiar nombre">${icon('edit', 20)}</button>
          ${p.id === Vault.MAIN ? '' : `<button type="button" class="row-btn" data-drop="${esc(p.id)}" aria-label="Borrar ${esc(p.n)}" title="Borrar">${icon('trash', 20)}</button>`}</div>`).join('')}
      </div>
      <div class="sheet-actions">
        <button class="ghost-btn" type="button" data-close>Cerrar</button>
        <button class="done-btn" type="button" id="p-new">Nuevo perfil</button>
      </div>
    </div>`;
  const get = (id) => Vault.profiles().find((p) => p.id === id);
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
  $('p-new').addEventListener('click', () => openProfileName(null));
  back.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', () => { const p = get(b.dataset.rename); if (p) openProfileName(p); }));
  back.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => {
    const p = get(b.dataset.drop);
    if (!p) return;
    const inside = () => Vault.list().filter((it) => Vault.profileOf(it) === p.id).map((it) => it.id);
    const n = inside().length;
    confirmSheet({
      title: `Borrar el perfil «${p.n}»`,
      text: n ? `Se ${n === 1 ? 'borra también su clave' : `borran también sus ${n} claves`} en todos tus dispositivos y no se puede deshacer. Para conservar alguna, antes edítala y cámbiala de perfil.` : 'Está vacío: no se borra ninguna clave.',
      ok: n ? `Borrar perfil y ${plural(n, 'clave', 'claves')}` : 'Borrar',
      run: () => {
        const ids = inside();
        // Si entre tanto han llegado más claves de otro dispositivo, no se borra nada sin avisar
        if (ids.length > n) { toast('Han llegado claves nuevas a ese perfil. Vuelve a intentarlo.', { warn: true }); return; }
        change({ removes: [p.id, ...ids] }, 'Perfil borrado');
      },
    });
  }));
}

function openProfileName(p) {
  const others = Vault.profiles().filter((o) => o.id !== p?.id).map((o) => plain(o.n));
  const back = newSheet();
  back.innerHTML = `
    <form class="sheet" id="edit-form" role="dialog" aria-modal="true" aria-label="${p ? 'Cambiar nombre' : 'Nuevo perfil'}">
      <h2 class="sheet-title">${p ? 'Cambiar nombre' : 'Nuevo perfil'}</h2>
      <label class="field"><span>Nombre</span><input id="p-n" value="${esc(p ? p.n : others.includes('personal') ? '' : 'Personal')}" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="30" required /></label>
      <p class="err" id="p-err" role="alert" hidden></p>
      <div class="sheet-actions">
        <button class="ghost-btn" type="button" data-close>Cancelar</button>
        <button class="done-btn" type="submit">Guardar</button>
      </div>
    </form>`;
  back.querySelector('[data-close]').addEventListener('click', openProfiles);
  $('edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = $('p-n').value.trim();
    const bad = !n ? 'Escribe un nombre.' : others.includes(plain(n)) ? 'Ya hay un perfil con ese nombre.' : '';
    if (bad) { $('p-err').hidden = false; $('p-err').textContent = bad; return; }
    const before = new Set(Vault.profiles().map((o) => o.id));
    closeSheet();
    const ok = await change({ puts: [{ ...(p ? { id: p.id } : {}), pf: 1, n }] }, p ? 'Nombre cambiado' : 'Perfil creado');
    const made = !p && ok && Vault.profiles().find((o) => !before.has(o.id) && o.n === n);
    if (made) setProfile(made.id); // se pasa al recién creado
  });
}

// ---------- Menú ⋯ ----------

// Por temas: cada bloque (con `items`) despliega sus opciones debajo; solo hay uno abierto a la vez.
// Con pocas opciones (app bloqueada) no hay bloques: salen todas seguidas, con su icono.
const MENU_FLAT = 6;
const MENU = [
  { label: 'Importar claves', icon: 'sheet', open: true, run: () => pickExcel() },
  { label: 'Ajustes', icon: 'gear', items: [
    { label: 'Perfiles', icon: 'folder', open: true, run: () => openProfiles() },
    { label: 'Cuenta', icon: 'user', open: true, run: () => openAccountSheet() },
    { label: () => `Abrir con ${faceName()}`, icon: 'face', open: true, face: true, run: () => openFaceSheet() },
    { label: 'Opciones de visualización', icon: 'palette', run: () => openDisplaySheet() },
  ] },
  { label: 'Ayuda', icon: 'help', items: [
    { label: 'Instrucciones de uso', icon: 'help', run: () => openHelpSheet() },
    { label: 'Información', icon: 'info', run: () => openInfoSheet() },
  ] },
  { label: 'Bloquear ahora', icon: 'lock', open: true, run: () => lockNow() },
];

let canFace = false;
faceReady.then((ok) => { canFace = ok; });
// Lo que toca ahora: sin lo que no se puede usar, y sin bloques de una sola opción
function menuItems() {
  const can = (m) => (!m.open || Vault.open) && (!m.face || canFace);
  const items = MENU.filter(can).map((m) => (m.items ? { ...m, items: m.items.filter(can) } : m));
  const flat = items.flatMap((m) => m.items ?? m);
  return flat.length <= MENU_FLAT ? flat : items.flatMap((m) => (m.items && m.items.length < 2 ? m.items : m));
}
function openMenu() {
  const menu = $('menu');
  const items = menuItems();
  const name = (m) => (typeof m.label === 'function' ? m.label() : m.label);
  menu.innerHTML = items.map((m, i) => (m.items ? `
    <button class="menu-item menu-group" role="menuitem" aria-expanded="false" data-g="${i}">${icon(m.icon, 20)}<span>${name(m)}</span><i class="menu-chev">${icon('chevron', 16)}</i></button>
    <div class="menu-sub" role="group" aria-label="${name(m)}" inert><div>
      ${m.items.map((x, j) => `<button class="menu-item" role="menuitem" data-i="${i}" data-j="${j}"><span>${name(x)}</span></button>`).join('')}
    </div></div>` :
    `<button class="menu-item" role="menuitem" data-i="${i}">${icon(m.icon, 20)}<span>${name(m)}</span></button>`)).join('');
  const groups = [...menu.querySelectorAll('.menu-group')];
  groups.forEach((g) => g.addEventListener('click', () => {
    const open = g.getAttribute('aria-expanded') !== 'true';
    groups.forEach((x) => {
      const on = x === g && open;
      x.setAttribute('aria-expanded', String(on));
      x.nextElementSibling.inert = !on;
    });
  }));
  menu.querySelectorAll('.menu-item[data-i]').forEach((b) => b.addEventListener('click', () => {
    const m = items[b.dataset.i];
    closeMenu();
    (b.dataset.j === undefined ? m : m.items[b.dataset.j]).run();
  }));
  const r = $('menu-btn').getBoundingClientRect();
  menu.style.top = `${r.bottom + 6}px`;
  menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
  menu.style.maxHeight = `${Math.max(160, window.innerHeight - r.bottom - 18)}px`;
  menu.hidden = false;
  menu.scrollTop = 0;
  $('menu-btn').setAttribute('aria-expanded', 'true');
}
function closeMenu() {
  $('menu').hidden = true;
  $('menu-btn').setAttribute('aria-expanded', 'false');
}
$('menu-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  if ($('menu').hidden) openMenu();
  else closeMenu();
});
document.addEventListener('click', (e) => {
  if (!$('menu').hidden && !e.target.closest('#menu')) closeMenu();
});
window.addEventListener('resize', closeMenu);

function openAccountSheet() {
  const back = newSheet(true);
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Cuenta">
      <h2 class="sheet-title">Cuenta</h2>
      <p class="small">Has entrado como <b>${esc(Vault.name)}</b>.</p>
      <p class="small muted">Para ver tus claves en otro dispositivo, abre allí PassCTRL y entra con este usuario y tu clave maestra.</p>
      <div class="action-list column">
        <button type="button" class="action" id="acc-key">${icon('key', 20)}Cambiar la clave maestra</button>
        <button type="button" class="action" id="acc-forget">Quitar de este dispositivo</button>
        <button type="button" class="action danger" id="acc-delete">${icon('trash', 20)}Borrar la cuenta y las claves</button>
        <button type="button" class="action" data-close>Cerrar</button>
      </div>
    </div>`;
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
  $('acc-key').addEventListener('click', () => (Vault.stale ? openNewMaster() : openRekey()));
  $('acc-forget').addEventListener('click', confirmForget);
  $('acc-delete').addEventListener('click', () => confirmSheet({
    title: 'Borrar la cuenta y todas las claves',
    text: 'Se borran de la nube y de este dispositivo, y no se puede deshacer. Tus archivos no se tocan.',
    ok: 'Borrar todo',
    run: async () => {
      try { await Vault.deleteAccount(); save(FACE_HINT_KEY, null); show(); toast('Cuenta borrada'); }
      catch (err) { toast(Vault.errorText(err), { warn: true }); }
    },
  }));
}

// ---------- Cambiar la clave maestra ----------

// Hoja con campos de clave. `work` hace el cambio; si falla, se dice en la propia hoja.
function masterSheet({ title, text, fields, ok, check, work, done }) {
  const back = newSheet();
  back.innerHTML = `
    <form class="sheet" id="edit-form" role="dialog" aria-modal="true" aria-label="${title}">
      <h2 class="sheet-title">${title}</h2>
      <p class="small muted">${text}</p>
      <input type="text" name="username" autocomplete="username" value="${esc(Vault.name)}" readonly hidden />
      ${fields.map(([id, label, auto]) => `<label class="field"><span>${label}</span><input id="${id}" type="password" autocomplete="${auto}" required /></label>`).join('')}
      <p class="err" id="m-err" role="alert" hidden></p>
      <div class="sheet-actions">
        <button class="ghost-btn" type="button" data-close>Cancelar</button>
        <button class="done-btn" type="submit" id="m-go">${ok}</button>
      </div>
    </form>`;
  const go = $('m-go'), form = $('edit-form'), err = $('m-err');
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    const fail = (t) => { err.textContent = t; err.hidden = false; };
    const vals = fields.map(([id]) => $(id).value);
    const bad = check(...vals);
    if (bad) { fail(bad); return; }
    err.hidden = true;
    go.disabled = true;
    go.textContent = 'Un momento…';
    try {
      await work(...vals);
      if (form.isConnected) closeSheet();
      if (Vault.open) await renewFace(done);
    } catch (x) {
      if (!form.isConnected) { toast(Vault.errorText(x), { warn: true }); return; }
      fail(Vault.errorText(x));
      go.disabled = false;
      go.textContent = ok;
    }
  });
  if (matchMedia('(pointer: fine)').matches) $(fields[0][0]).focus();
}
// Face ID guardaba la clave anterior: se renueva con un reconocimiento y, si no sale, se vuelve a ofrecer
async function renewFace(done) {
  if (Vault.hasFace) {
    face.busy = true;
    try { await Vault.faceRenew(); } catch (_) { save(FACE_HINT_KEY, null); offerFace(); } finally { face.busy = false; face.ended = Date.now(); }
  }
  toast(done);
}

const openRekey = () => masterSheet({
  title: 'Cambiar la clave maestra',
  text: `Es la clave con la que entras en la app. Usa al menos ${MIN_MASTER} caracteres y guárdala bien: <b>si la olvidas, no se puede recuperar</b>. En tus otros dispositivos te pediremos la nueva.`,
  fields: [['m-old', 'Clave actual', 'current-password'], ['m-new', 'Clave nueva', 'new-password'], ['m-new2', 'Repite la clave nueva', 'new-password']],
  ok: 'Cambiar',
  check: (_, a, b) => (a.length < MIN_MASTER ? `La clave nueva necesita al menos ${MIN_MASTER} caracteres.` : a !== b ? 'Las dos claves nuevas no coinciden.' : ''),
  work: (old, a) => Vault.rekey(old, a),
  done: 'Clave maestra cambiada',
});
const openNewMaster = () => masterSheet({
  title: 'Escribe la clave nueva',
  text: 'La clave maestra ha cambiado en otro dispositivo. Escríbela para seguir sincronizando; lo que hayas guardado aquí no se pierde. Si no la has cambiado tú, puede que la cuenta se haya borrado.',
  fields: [['m-old', 'Clave maestra nueva', 'current-password']],
  ok: 'Continuar',
  check: () => '',
  work: (a) => Vault.adopt(a),
  done: 'Todo al día',
});

// ---------- Instrucciones de uso ----------
const HELP = [
  { icon: 'user', title: 'Primeros pasos', items: [
    '<b>Instálala en el móvil</b> para abrirla como una app más: en el iPhone o iPad, desde Safari, botón Compartir › <b>Añadir a pantalla de inicio</b>. En el Mac, desde Safari, Archivo › <b>Añadir al Dock</b>.',
    'La primera vez, <b>Crear cuenta</b> con un usuario y una <b>clave maestra</b>. En los demás dispositivos, <b>Entrar</b> con los mismos datos.',
    'La clave maestra <b>no se puede recuperar</b>. Si la olvidas, crea otra cuenta e importa de nuevo el Excel.',
  ] },
  { icon: 'sheet', title: 'Importar claves', items: [
    'Pulsa <b>Importar claves</b> cuantas veces quieras y elige un <b>Excel</b> (.xlsx), un <b>CSV</b> o un <b>texto</b> (.txt). Se lee en el dispositivo: el archivo no se sube a ningún sitio.',
    '<b>Tablas</b>: mejor con títulos en la primera fila, como Aplicación, Usuario, Contraseña, Enlace y Grupo. Valen las exportaciones de Contraseñas de Apple, Chrome, Firefox y otros gestores.',
    '<b>Texto</b>: el nombre en una línea y debajo <b>Usuario: …</b> y <b>Contraseña: …</b>, con una línea en blanco entre claves. O una clave por línea, con los datos separados por punto y coma.',
    'El <b>Excel del trabajo</b>, sin títulos: aplicación en la columna B, contraseña en la C, usuario en la D y enlace en la F. Una fila solo con un nombre acabado en dos puntos es el título de un grupo.',
    'Un CSV o un texto guarda las contraseñas <b>sin cifrar</b>: bórralo después de importarlo.',
    'Antes de guardar verás las claves <b>nuevas</b>, las <b>cambiadas</b> y las que <b>ya no están</b>. Estas últimas se conservan salvo que las marques para borrar.',
    'Si habías cambiado algo a mano en la app, no se pierde: el resumen te deja elegir.',
  ] },
  { icon: 'key', title: 'Ver y copiar', items: [
    'En la lista, el icono de la persona copia el <b>usuario</b> y el de la llave copia la <b>contraseña</b>, sin mostrarla.',
    'Toca una aplicación para <b>ver</b> su contraseña, abrir su enlace, <b>editarla</b> o <b>borrarla</b>.',
    'Los códigos que van debajo de un título del Excel entran en ese <b>grupo</b>. Si alguno no es de ahí, cámbialo al editarlo y se respetará en las próximas importaciones.',
  ] },
  { icon: 'folder', title: 'Perfiles', items: [
    'Separan tus claves, por ejemplo <b>Trabajo</b> y <b>Personal</b>. Cambia de uno a otro arriba de la lista.',
    'Con el botón de la carpeta, o en <b>⋯ › Ajustes › Perfiles</b>, puedes crear, renombrar y borrar perfiles.',
    'El archivo se importa en el <b>perfil que tengas a la vista</b> y no toca los demás.',
    'Para pasar una clave a otro perfil, edítala y cambia <b>Perfil</b>.',
  ] },
  { icon: 'lock', title: 'Seguridad', items: [
    'Todo se cifra con tu clave maestra <b>antes de salir del dispositivo</b>. El servidor solo guarda datos ilegibles.',
    'Con <b>Face ID</b> o <b>Touch ID</b> activado, la app se abre sola al reconocerte. Se activa en cada dispositivo, en <b>⋯ › Ajustes › Abrir con Face ID</b>.',
    'Se bloquea sola a los <b>5 minutos</b> sin usarla y siempre al cerrarla. También con <b>⋯ › Bloquear ahora</b>.',
    'Para cambiar la clave maestra: <b>⋯ › Ajustes › Cuenta › Cambiar la clave maestra</b>. En los demás dispositivos te pedirá la nueva.',
    'Sin conexión puedes ver y editar; los cambios suben cuando vuelve.',
  ] },
];
const helpOpen = new Set();
function openHelpSheet() {
  const back = newSheet();
  back.innerHTML = `
    <div class="sheet help-sheet" role="dialog" aria-modal="true" aria-label="Instrucciones de uso">
      <h2 class="sheet-title">Instrucciones de uso</h2>
      <p class="muted small">Toca cada apartado para ver cómo funciona.</p>
      <div class="help-list">${HELP.map((h, i) => `
        <details class="help-sec" data-h="${i}" ${helpOpen.has(i) ? 'open' : ''}>
          <summary><span class="help-icon">${icon(h.icon, 20)}</span><b>${h.title}</b><span class="help-chev">${icon('chevron', 18)}</span></summary>
          <ul>${h.items.map((t) => `<li>${t}</li>`).join('')}</ul>
        </details>`).join('')}
      </div>
      <div class="sheet-actions"><button class="done-btn" type="button">Listo</button></div>
    </div>`;
  back.querySelector('.done-btn').addEventListener('click', closeSheet);
  back.querySelectorAll('.help-sec').forEach((d) => d.addEventListener('toggle', () => {
    const i = Number(d.dataset.h);
    if (d.open) helpOpen.add(i); else helpOpen.delete(i);
  }));
}

function openInfoSheet() {
  const back = newSheet(true);
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Información">
      <span class="install-logo">${logoSVG(56)}</span>
      <h2 class="sheet-title">PassCTRL</h2>
      <p class="small muted">Versión ${APP_VERSION} · by OmT Finance</p>
      <p class="small">Las claves de tus aplicaciones, cifradas e iguales en todos tus dispositivos.</p>
      <p class="small muted">Se cifran en tu dispositivo con tu clave maestra antes de subirse. Nadie más puede leerlas, y por eso la clave maestra no se puede recuperar.</p>
      <div class="sheet-actions"><button type="button" class="done-btn" data-close>Cerrar</button></div>
    </div>`;
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
}

// ---------- Hojas ----------

function closeSheet() {
  document.querySelector('.sheet-backdrop')?.remove();
  importing = null;
}
function newSheet(center = false) {
  const keep = importing;
  closeSheet();
  importing = keep;
  const back = document.createElement('div');
  back.className = `sheet-backdrop${center ? ' center' : ''}`;
  document.body.append(back);
  // Al tocar fuera se cierra, salvo si se perdería lo escrito o el resumen
  back.addEventListener('click', (e) => { if (e.target === back && !back.querySelector('#edit-form, .import-sheet')) closeSheet(); });
  return back;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); closeSheet(); } });

function confirmSheet({ title, text, ok, run }) {
  const back = newSheet(true);
  back.innerHTML = `
    <div class="sheet" role="alertdialog" aria-modal="true" aria-label="${esc(title)}">
      <h2 class="sheet-title">${esc(title)}</h2>
      <p class="small">${esc(text)}</p>
      <div class="sheet-actions">
        <button class="ghost-btn" type="button" data-close>Cancelar</button>
        <button class="danger-btn" type="button" id="confirm-ok">${esc(ok)}</button>
      </div>
    </div>`;
  back.querySelector('[data-close]').addEventListener('click', closeSheet);
  $('confirm-ok').addEventListener('click', () => { closeSheet(); run(); });
}

// ---------- Opciones de visualización ----------

const lightQuery = matchMedia('(prefers-color-scheme: light)');
const display = { theme: 'auto', ...load(DISPLAY_KEY, {}) };

function applyDisplay() {
  const light = display.theme === 'light' || (display.theme !== 'dark' && lightQuery.matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]').setAttribute('content', light ? '#f2f2f7' : '#000000');
}
lightQuery.addEventListener('change', applyDisplay);

function openDisplaySheet() {
  const back = newSheet();
  const draw = () => {
    back.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Opciones de visualización">
        <h2 class="sheet-title">Opciones de visualización</h2>
        <p class="opt-label">Modo</p>
        <div class="seg" role="group" aria-label="Modo">
          ${[['dark', 'Oscuro'], ['light', 'Claro'], ['auto', 'Automático']].map(([v, l]) =>
            `<button type="button" data-theme-opt="${v}" class="${display.theme === v ? 'on' : ''}" aria-pressed="${display.theme === v}">${l}</button>`).join('')}
        </div>
        <p class="muted small">${display.theme === 'auto' ? 'Sigue el modo claro u oscuro del sistema.' : '&nbsp;'}</p>
        <div class="sheet-actions"><button class="done-btn" type="button">Listo</button></div>
      </div>`;
    back.querySelectorAll('[data-theme-opt]').forEach((b) => b.addEventListener('click', () => {
      display.theme = b.dataset.themeOpt;
      save(DISPLAY_KEY, display);
      applyDisplay();
      draw();
    }));
    back.querySelector('.done-btn').addEventListener('click', closeSheet);
  };
  draw();
}

// ---------- Aviso breve ----------

let toastTimer = 0;
function toast(text, { warn = false } = {}) {
  const el = $('toast');
  el.textContent = text;
  el.classList.toggle('warn', warn);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, warn ? 6000 : 2200);
}

// ---------- Pantalla de inicio ----------
// Sin botón Entrar: se pasa sola a la app con la transición de cristal, como en las demás apps.
// La espera acaba cuando el brillo ha recorrido el icono una vez: si se cambian los tiempos de .lg-shine en
// styles.css, cambiarlos aquí.
const SHINE_DELAY_MS = 600, SHINE_CYCLE_MS = 2400;
const SPLASH_HOLD_MS = SHINE_DELAY_MS + SHINE_CYCLE_MS * 0.41 + 100;
const SPLASH_OUT_MS = 700;
function enterApp() {
  const body = document.body;
  if (!$('splash') || body.classList.contains('entering')) return;
  body.classList.add('entering');
  setTimeout(() => {
    $('splash').remove();
    body.classList.remove('booting', 'entering');
    maybeShowInstallHint();
  }, SPLASH_OUT_MS);
}
setTimeout(enterApp, SPLASH_HOLD_MS);

// ---------- Aviso: añadir a la pantalla de inicio (solo móvil y tablet) ----------

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const HINT_ICONS = {
  share: '<path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M7 10.5H6a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1"/>',
  more: '<circle cx="12" cy="5.5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="18.5" r="1.5" fill="currentColor"/>',
  add: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
const hintIcon = (name) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HINT_ICONS[name]}</svg>`;

function maybeShowInstallHint() {
  if (document.querySelector('.sheet-backdrop') || !(isIOS || isAndroid) || isStandalone() || load(INSTALL_HINT_KEY, null) === 'off') return;
  const steps = isIOS
    ? [
        ['share', 'Pulsa el botón <b>Compartir</b> de Safari (abajo en el iPhone, arriba en el iPad).'],
        ['add', 'Desliza hacia abajo y elige <b>Añadir a pantalla de inicio</b>.'],
        ['check', 'Pulsa <b>Añadir</b> y abre PassCTRL desde el icono nuevo.'],
      ]
    : [
        ['more', 'Pulsa el menú <b>⋮</b> de Chrome, arriba a la derecha.'],
        ['add', 'Elige <b>Añadir a pantalla de inicio</b> o <b>Instalar aplicación</b>.'],
        ['check', 'Confirma con <b>Instalar</b> y abre PassCTRL desde el icono nuevo.'],
      ];
  const back = newSheet(true);
  back.innerHTML = `
    <div class="sheet install-sheet" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <span class="install-logo">${logoSVG(56)}</span>
      <h2 class="sheet-title" id="install-title">Añade PassCTRL a tu pantalla de inicio</h2>
      <p class="muted small">Así la abrirás como una app más, a pantalla completa y con un solo toque.</p>
      <ol class="install-steps">
        ${steps.map(([ic, text]) => `<li><span class="step-icon">${hintIcon(ic)}</span><span>${text}</span></li>`).join('')}
      </ol>
      <div class="install-footer">
        <label class="no-more"><input type="checkbox" id="install-no-more" /> No mostrar más</label>
        <button class="done-btn" type="button" id="install-ok">Aceptar</button>
      </div>
    </div>`;
  back.querySelector('#install-ok').addEventListener('click', () => {
    if (back.querySelector('#install-no-more').checked) save(INSTALL_HINT_KEY, 'off');
    closeSheet();
  });
}

// ---------- Sin zoom (Safari en iOS ignora user-scalable=no) ----------
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- Sincronizar al volver, al recuperar la conexión y cada minuto con la app a la vista ----------
window.addEventListener('online', () => Vault.sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) Vault.sync(); });
setInterval(() => { if (!document.hidden) Vault.sync(); }, 60 * 1000);

// ---------- Service worker ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

applyDisplay();
show();
tryFace(true);
