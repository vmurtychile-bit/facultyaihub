// Admin page. Admins see users and settings; superadmins can also change roles and settings.
// The database enforces the same rules (see supabase/migrations): this page only shows what's allowed.

import { supabase, getSession, getMyProfile, isAdminRole } from './supabase.js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { translator, getLang } from './i18n.js';
import { setupPage, showMessage, withBusy } from './ui.js';

const DICT = {
  en: {
    pageTitle: 'Admin · facultyaihub.com', title: 'Administration', myAccount: 'My account',
    denied: 'This page is for admins. Sign in with an admin account.', goSignIn: 'Go to sign in',
    signedInAs: 'Signed in as', settingsTitle: 'Global settings', usersTitle: 'Users',
    aiEnabled: 'AI enabled (Tango and images)', tangoLimit: 'AI replies per user per day (Tango, Faculty Meeting, Time Machine, Talk)',
    imagesLimit: 'Time Machine picture renders per user per day (3 AI images each)', talkLimit: 'Talk synthetic messages per user per day',
    budget: 'Monthly AI budget (USD)', saveSettings: 'Save settings',
    readOnlyAdmin: 'Admins can change the daily limits. Only superadmins switch the AI and change the budget.',
    autoTitle: 'Talk: continuous mode', autoHint: 'The three synthetic experts keep talking in a Talk thread, one message after another, until the turn limit or until you stop. Each turn is an AI reply counted in the monthly budget.',
    autoQuestion: 'Question', autoTurns: 'Turn limit', autoStart: 'Start', autoStop: 'Stop',
    autoRunning: 'Running: turn {n} of {max} ({who}).', autoDone: 'Finished: {n} turns.', autoStopped: 'Stopped after {n} turns.',
    autoFailed: 'Stopped: {reason}.', autoForbidden: 'Only admins and superadmins can use the continuous mode.',
    visionsTitle: 'Time Machine visions', visionsHint: 'Newest first. Deleting a vision also deletes its AI pictures.',
    colDate: 'Date', colYear: 'Year', colVision: 'Vision', colPictures: 'Pictures', del: 'Delete',
    confirmVision: 'Delete this vision and its pictures?', picsReady: 'ready', picsNone: 'none', picsFailed: 'failed', picsPending: 'in progress',
    readOnly: 'Only superadmins can change these settings.', lastChange: 'Last change:',
    colName: 'Name', colEmail: 'Email', colRole: 'Role', colJoined: 'Joined', colLastSeen: 'Last sign-in',
    never: 'never', unconfirmed: '(email not confirmed)',
    roleSuperadmin: 'Superadmin', roleAdmin: 'Admin', roleUser: 'User',
    saved: 'Saved.', roleSaved: 'Role updated.', errGeneric: 'Something went wrong. Try again.',
    errLastSuper: 'There must always be at least one superadmin.',
    confirmRole: 'Change the role of {name} to {role}?',
    allHistory: 'All Tango conversations and AI cost',
    siteLimit: 'AI calls per day for the whole site (all users, all features)',
    runLimit: 'Turns per continuous-mode run (the run stops by itself)', autoDayLimit: 'Continuous-mode turns per day (whole site)',
    usageTitle: 'AI use today', usageSummary: 'Since midnight (Chile): {calls} AI calls of {limit} allowed for the whole site · about {tokens} tokens · USD {cost}. This month: USD {month} of {budget}.',
    usageNone: 'No AI calls yet today.', refresh: 'Refresh',
    colFn: 'Function', colKind: 'Kind', colCalls: 'Calls', colFailed: 'Failed', colTokens: 'Tokens (in / out)', colImages: 'Images', colCost: 'Cost (USD)',
    topicsTitle: 'Talk: suggested topics', topicsHint: 'Topics suggested by signed-in users. Approve one to open it as a new Talk thread; reject it to leave it out. Nothing is public until approved.',
    colBy: 'Suggested by', colTopic: 'Topic', colStatus: 'Status', approve: 'Approve', reject: 'Reject',
    stPending: 'pending', stApproved: 'approved (public)', stRejected: 'rejected', topicsNone: 'No suggestions yet.',
    keyTitle: 'Time Machine pictures: image API key', keyHint: 'Claude cannot draw pictures, so Time Machine uses Mistral’s image tool. Paste a Mistral API key (console.mistral.ai > API keys). It is checked with Mistral and stored on the server (Supabase Vault); it is never shown again or sent to the browser.',
    keySet: 'Key set ✓ (last change {date})', keySetSecret: 'Key set ✓ (server secret)', keyNotSet: 'No key yet: Time Machine shows the real campus photos.',
    keyLabel: 'Mistral API key', keySave: 'Save key', keyReplace: 'Replace key', keyTest: 'Test image generation',
    keySaved: 'Key checked with Mistral and saved.', keyInvalid: 'Mistral did not accept this key. Check it and paste it again.',
    keyOnlySuper: 'Only superadmins can set or test the key.', keyTesting: 'Generating one test picture (about USD 0.10, up to a minute)…',
    keyTestOk: 'It works: a picture in {s} s. This is what Time Machine will draw.', keyTestFail: 'The test failed: {reason}.',
    autoRunLimit: 'Stopped: the run reached its turn limit ({n}).', autoDayStop: 'Stopped: the site reached today’s continuous-mode limit.',
  },
  es: {
    pageTitle: 'Administración · facultyaihub.com', title: 'Administración', myAccount: 'Mi cuenta',
    denied: 'Esta página es para administradores. Inicia sesión con una cuenta de administrador.', goSignIn: 'Ir a iniciar sesión',
    signedInAs: 'Sesión iniciada como', settingsTitle: 'Configuración general', usersTitle: 'Usuarios',
    aiEnabled: 'IA activada (Tango e imágenes)', tangoLimit: 'Respuestas de IA por usuario al día (Tango, Reunión de facultad, Máquina del tiempo, Foro)',
    imagesLimit: 'Ilustraciones del Time Machine por usuario al día (3 imágenes con IA cada una)', talkLimit: 'Mensajes sintéticos del Foro por usuario al día',
    budget: 'Presupuesto mensual de IA (USD)', saveSettings: 'Guardar configuración',
    readOnlyAdmin: 'Los admins pueden cambiar los límites diarios. Solo los superadmins encienden la IA y cambian el presupuesto.',
    autoTitle: 'Foro: modo continuo', autoHint: 'Los tres expertos sintéticos siguen conversando en un hilo del Foro, un mensaje tras otro, hasta el límite de turnos o hasta que lo detengas. Cada turno es una respuesta de IA que cuenta para el presupuesto mensual.',
    autoQuestion: 'Pregunta', autoTurns: 'Límite de turnos', autoStart: 'Iniciar', autoStop: 'Detener',
    autoRunning: 'En curso: turno {n} de {max} ({who}).', autoDone: 'Terminado: {n} turnos.', autoStopped: 'Detenido después de {n} turnos.',
    autoFailed: 'Detenido: {reason}.', autoForbidden: 'Solo los admins y superadmins pueden usar el modo continuo.',
    visionsTitle: 'Visiones del Time Machine', visionsHint: 'Las más nuevas primero. Al borrar una visión también se borran sus imágenes con IA.',
    colDate: 'Fecha', colYear: 'Año', colVision: 'Visión', colPictures: 'Imágenes', del: 'Borrar',
    confirmVision: '¿Borrar esta visión y sus imágenes?', picsReady: 'listas', picsNone: 'sin imágenes', picsFailed: 'fallaron', picsPending: 'en proceso',
    readOnly: 'Solo los superadmins pueden cambiar esta configuración.', lastChange: 'Último cambio:',
    colName: 'Nombre', colEmail: 'Correo', colRole: 'Rol', colJoined: 'Registro', colLastSeen: 'Último acceso',
    never: 'nunca', unconfirmed: '(correo sin confirmar)',
    roleSuperadmin: 'Superadmin', roleAdmin: 'Admin', roleUser: 'Usuario',
    saved: 'Guardado.', roleSaved: 'Rol actualizado.', errGeneric: 'Algo salió mal. Inténtalo de nuevo.',
    errLastSuper: 'Siempre debe haber al menos un superadmin.',
    confirmRole: '¿Cambiar el rol de {name} a {role}?',
    allHistory: 'Todas las conversaciones de Tango y costo de IA',
    siteLimit: 'Llamadas a la IA por día para todo el sitio (todos los usuarios y funciones)',
    runLimit: 'Turnos por ejecución del modo continuo (se detiene solo)', autoDayLimit: 'Turnos del modo continuo por día (todo el sitio)',
    usageTitle: 'Uso de IA hoy', usageSummary: 'Desde la medianoche (Chile): {calls} llamadas a la IA de {limit} permitidas para todo el sitio · unos {tokens} tokens · USD {cost}. Este mes: USD {month} de {budget}.',
    usageNone: 'Todavía no hay llamadas a la IA hoy.', refresh: 'Actualizar',
    colFn: 'Función', colKind: 'Tipo', colCalls: 'Llamadas', colFailed: 'Fallidas', colTokens: 'Tokens (entrada / salida)', colImages: 'Imágenes', colCost: 'Costo (USD)',
    topicsTitle: 'Foro: temas sugeridos', topicsHint: 'Temas sugeridos por usuarios con sesión. Aprueba uno para abrirlo como un hilo nuevo del Foro; recházalo para dejarlo fuera. Nada se publica sin aprobación.',
    colBy: 'Sugerido por', colTopic: 'Tema', colStatus: 'Estado', approve: 'Aprobar', reject: 'Rechazar',
    stPending: 'pendiente', stApproved: 'aprobado (público)', stRejected: 'rechazado', topicsNone: 'Todavía no hay sugerencias.',
    keyTitle: 'Imágenes del Time Machine: clave de la API de imágenes', keyHint: 'Claude no dibuja imágenes, así que el Time Machine usa la herramienta de imágenes de Mistral. Pega una clave de la API de Mistral (console.mistral.ai > API keys). Se comprueba con Mistral y se guarda en el servidor (Supabase Vault); nunca se vuelve a mostrar ni se envía al navegador.',
    keySet: 'Clave guardada ✓ (último cambio {date})', keySetSecret: 'Clave guardada ✓ (secreto del servidor)', keyNotSet: 'Aún no hay clave: el Time Machine muestra las fotos reales del campus.',
    keyLabel: 'Clave de la API de Mistral', keySave: 'Guardar clave', keyReplace: 'Reemplazar clave', keyTest: 'Probar la generación de imágenes',
    keySaved: 'Clave comprobada con Mistral y guardada.', keyInvalid: 'Mistral no aceptó esta clave. Revísala y pégala de nuevo.',
    keyOnlySuper: 'Solo los superadmins pueden guardar o probar la clave.', keyTesting: 'Generando una imagen de prueba (unos USD 0,10, hasta un minuto)…',
    keyTestOk: 'Funciona: una imagen en {s} s. Así dibujará el Time Machine.', keyTestFail: 'La prueba falló: {reason}.',
    autoRunLimit: 'Detenido: la ejecución llegó a su límite de turnos ({n}).', autoDayStop: 'Detenido: el sitio llegó al límite diario del modo continuo.',
  },
};
const t = translator(DICT);
const ROLES = ['superadmin', 'admin', 'user'];
const roleLabel = (r) => t(r === 'superadmin' ? 'roleSuperadmin' : r === 'admin' ? 'roleAdmin' : 'roleUser');

const panel = document.getElementById('panel');
const denied = document.getElementById('denied');
const settingsSection = document.getElementById('settings');
const usersSection = document.getElementById('users');
const settingsForm = document.getElementById('form-settings');

let me = null;
let users = [];
let settings = null;

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(getLang() === 'es' ? 'es-CL' : 'en-US',
  { year: 'numeric', month: 'short', day: 'numeric' }) : t('never'));

function cell(text) {
  const td = document.createElement('td');
  td.textContent = text;
  return td;
}

function renderUsers() {
  const body = document.getElementById('user-rows');
  body.replaceChildren();
  for (const u of users) {
    const tr = document.createElement('tr');
    tr.append(cell(u.display_name || '—'));
    tr.append(cell(u.email + (u.email_confirmed ? '' : ' ' + t('unconfirmed'))));

    const roleTd = document.createElement('td');
    if (me.role === 'superadmin') {
      const select = document.createElement('select');
      select.setAttribute('aria-label', `${t('colRole')}: ${u.email}`);
      for (const r of ROLES) {
        const opt = document.createElement('option');
        opt.value = r;
        opt.textContent = roleLabel(r);
        opt.selected = r === u.role;
        select.append(opt);
      }
      select.addEventListener('change', () => changeRole(u, select));
      roleTd.append(select);
    } else {
      roleTd.textContent = roleLabel(u.role);
    }
    tr.append(roleTd);
    tr.append(cell(fmtDate(u.created_at)));
    tr.append(cell(fmtDate(u.last_sign_in_at)));
    body.append(tr);
  }
}

async function changeRole(user, select) {
  const newRole = select.value;
  const question = t('confirmRole').replace('{name}', user.display_name || user.email).replace('{role}', roleLabel(newRole));
  if (!confirm(question)) { select.value = user.role; return; }
  select.disabled = true;
  const { error } = await supabase.from('profiles').update({ role: newRole }).eq('id', user.id);
  select.disabled = false;
  if (error) {
    select.value = user.role;
    const msg = (error.message || '').includes('last superadmin') ? t('errLastSuper') : t('errGeneric');
    return showMessage(usersSection, msg, true);
  }
  user.role = newRole;
  showMessage(usersSection, t('roleSaved'));
  if (user.id === me.id) load(); // changing your own role changes what you can do here
}

async function loadSettings() {
  const { data, error } = await supabase.from('app_settings').select('*').single();
  if (error) return showMessage(settingsSection, t('errGeneric'), true);
  settingsForm.ai_enabled.checked = data.ai_enabled;
  settingsForm.tango_daily_limit.value = data.tango_daily_limit;
  settingsForm.images_daily_limit.value = data.images_daily_limit;
  settingsForm.talk_turns_daily_limit.value = data.talk_turns_daily_limit;
  settingsForm.monthly_budget_usd.value = data.monthly_budget_usd;
  settingsForm.ai_calls_daily_limit.value = data.ai_calls_daily_limit;
  settingsForm.auto_turns_per_run.value = data.auto_turns_per_run;
  settingsForm.auto_turns_daily_limit.value = data.auto_turns_daily_limit;
  settings = data;
  autoForm.turns.max = String(data.auto_turns_per_run);
  if (Number(autoForm.turns.value) > data.auto_turns_per_run) autoForm.turns.value = String(data.auto_turns_per_run);
  // Admins adjust the daily limits; the AI switch and the budget stay with superadmins (also enforced by the database).
  const isSuper = me.role === 'superadmin';
  const canEdit = isSuper || me.role === 'admin';
  settingsForm.querySelectorAll('input, button').forEach((el) => {
    el.disabled = !canEdit || (!isSuper && (el.name === 'ai_enabled' || el.name === 'monthly_budget_usd'));
  });
  const changedBy = users.find((u) => u.id === data.updated_by);
  document.getElementById('settings-note').textContent = !isSuper ? t('readOnlyAdmin') : canEdit
    ? `${t('lastChange')} ${fmtDate(data.updated_at)}${changedBy ? ' · ' + (changedBy.display_name || changedBy.email) : ''}`
    : t('readOnly');
}

settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  withBusy(settingsForm, async () => {
    const f = settingsForm;
    const changes = {
      tango_daily_limit: Number(f.tango_daily_limit.value),
      images_daily_limit: Number(f.images_daily_limit.value),
      talk_turns_daily_limit: Number(f.talk_turns_daily_limit.value),
      ai_calls_daily_limit: Number(f.ai_calls_daily_limit.value),
      auto_turns_per_run: Number(f.auto_turns_per_run.value),
      auto_turns_daily_limit: Number(f.auto_turns_daily_limit.value),
    };
    if (me.role === 'superadmin') {
      changes.ai_enabled = f.ai_enabled.checked;
      changes.monthly_budget_usd = Number(f.monthly_budget_usd.value);
    }
    const { error } = await supabase.from('app_settings').update(changes).eq('id', true);
    showMessage(settingsSection, error ? t('errGeneric') : t('saved'), Boolean(error));
    if (!error) { loadSettings(); loadUsage(); }
  });
});

// ---- Talk: continuous mode (admins only; the tango Edge Function checks the role too) ----

const autoSection = document.getElementById('auto');
const autoForm = document.getElementById('form-auto');
const autoStop = document.getElementById('auto-stop');
const autoStatus = document.getElementById('auto-status');
const ROTATION = [['dean', 'Marisol Echeverría-Hale'], ['researcher', 'Tomás Alvarenga'], ['practitioner', 'Valentina Moreau']];
let autoRun = null;

/** Calls an Edge Function as the signed-in admin. Never throws. */
async function callFn(name, payload) {
  const session = await getSession();
  if (!session) return { status: 'error', reason: 'signed_out' };
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => null);
  if (!res) return { status: 'error', reason: 'network' };
  const body = await res.json().catch(() => ({}));
  return body.status ? body : { status: 'error', reason: `http_${res.status}` };
}

const forumAutoTurn = (questionId, persona, runId) =>
  callFn('tango', { kind: 'forum_auto', question_id: questionId, run_id: runId, personas: [persona], lang: getLang() });

autoForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (autoRun) return;
  const questionId = Number(autoForm.question.value);
  const cap = settings ? settings.auto_turns_per_run : 12;
  const max = Math.max(1, Math.min(cap, Number(autoForm.turns.value) || 1));
  autoRun = { stop: false, n: 0, id: crypto.randomUUID() };
  const run = autoRun;
  autoForm.querySelector('button[type="submit"]').disabled = true;
  autoStop.disabled = false;
  showMessage(autoSection, '');
  let reason = '';
  let fullSentence = false;
  for (let i = 0; i < max && !run.stop; i++) {
    const [persona, name] = ROTATION[i % ROTATION.length];
    autoStatus.textContent = t('autoRunning').replace('{n}', String(i + 1)).replace('{max}', String(max)).replace('{who}', name);
    const res = await forumAutoTurn(questionId, persona, run.id);
    if (res.status !== 'ok') {
      fullSentence = ['forbidden', 'auto_run_limit', 'auto_daily_limit'].includes(res.reason);
      reason = res.reason === 'forbidden' ? t('autoForbidden')
        : res.reason === 'auto_run_limit' ? t('autoRunLimit').replace('{n}', String(res.limit))
        : res.reason === 'auto_daily_limit' ? t('autoDayStop') : res.reason;
      break;
    }
    run.n++;
    if (!run.stop) await new Promise((r) => setTimeout(r, 1500));
  }
  loadUsage();
  autoStatus.textContent = reason ? (fullSentence ? reason : t('autoFailed').replace('{reason}', reason))
    : (run.stop ? t('autoStopped') : t('autoDone')).replace('{n}', String(run.n));
  autoForm.querySelector('button[type="submit"]').disabled = false;
  autoStop.disabled = true;
  autoRun = null;
});
autoStop.addEventListener('click', () => { if (autoRun) autoRun.stop = true; });

// ---- AI use today ----

const usageSection = document.getElementById('usage');
async function loadUsage() {
  const { data, error } = await supabase.rpc('admin_usage_today');
  const body = document.getElementById('usage-rows');
  body.replaceChildren();
  if (error) return showMessage(usageSection, t('errGeneric'), true);
  showMessage(usageSection, '');
  let calls = 0, tokens = 0, cost = 0;
  for (const r of data) {
    calls += r.calls; tokens += Number(r.input_tokens) + Number(r.output_tokens); cost += Number(r.cost_usd);
    const tr = document.createElement('tr');
    tr.append(cell(r.fn), cell(r.kind), cell(String(r.calls)), cell(String(r.failed)),
      cell(`${Number(r.input_tokens).toLocaleString()} / ${Number(r.output_tokens).toLocaleString()}`), cell(String(r.images)), cell(Number(r.cost_usd).toFixed(4)));
    body.append(tr);
  }
  if (!data.length) { const tr = document.createElement('tr'); const td = cell(t('usageNone')); td.colSpan = 7; tr.append(td); body.append(tr); }
  document.getElementById('usage-summary').textContent = t('usageSummary')
    .replace('{calls}', String(calls)).replace('{limit}', String(settings ? settings.ai_calls_daily_limit : '?'))
    .replace('{tokens}', tokens.toLocaleString()).replace('{cost}', cost.toFixed(3))
    .replace('{month}', monthSpend == null ? '?' : monthSpend.toFixed(2)).replace('{budget}', settings ? String(settings.monthly_budget_usd) : '?');
}
let monthSpend = null;
async function loadMonthSpend() {
  const { data } = await supabase.rpc('admin_month_spend');
  monthSpend = data == null ? null : Number(data);
}
document.getElementById('usage-refresh').addEventListener('click', () => loadUsage());

// ---- Talk: suggested topics ----

const topicsSection = document.getElementById('topics');
async function loadTopics() {
  const { data, error } = await supabase.from('talk_questions')
    .select('id, title, body, status, suggested_by, suggested_by_name, created_at')
    .not('suggested_by', 'is', null).order('created_at', { ascending: false }).limit(200);
  const body = document.getElementById('topic-rows');
  body.replaceChildren();
  if (error) return showMessage(topicsSection, t('errGeneric'), true);
  const st = { pending: t('stPending'), approved: t('stApproved'), rejected: t('stRejected') };
  if (!data.length) { const tr = document.createElement('tr'); const td = cell(t('topicsNone')); td.colSpan = 5; tr.append(td); body.append(tr); }
  for (const q of data) {
    const tr = document.createElement('tr');
    tr.append(cell(fmtDate(q.created_at)), cell(q.suggested_by_name || '—'), cell(`${q.title} — ${q.body}`), cell(st[q.status] || q.status));
    const td = document.createElement('td');
    for (const [label, status] of [[t('approve'), 'approved'], [t('reject'), 'rejected']]) {
      if (q.status === status) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = status === 'approved' ? 'fah-btn' : 'fah-btn secondary';
      b.textContent = label;
      b.style.marginRight = '6px';
      b.addEventListener('click', async () => {
        b.disabled = true;
        const { error: upError } = await supabase.from('talk_questions').update({ status }).eq('id', q.id);
        if (upError) { b.disabled = false; return showMessage(topicsSection, t('errGeneric'), true); }
        showMessage(topicsSection, t('saved'));
        loadTopics();
        loadAutoQuestions();
      });
      td.append(b);
    }
    tr.append(td);
    body.append(tr);
  }
}

async function loadAutoQuestions() {
  const { data } = await supabase.from('talk_questions').select('id, title').eq('status', 'approved').order('id');
  if (!data) return;
  const sel = autoForm.question;
  const current = sel.value;
  sel.replaceChildren(...data.map((q, i) => { const o = document.createElement('option'); o.value = String(q.id); o.textContent = `H${i + 1} · ${q.title.slice(0, 60)}`; return o; }));
  if (data.some((q) => String(q.id) === current)) sel.value = current;
}

// ---- Image API key (superadmins) ----

const keySection = document.getElementById('imagekey');
const keyForm = document.getElementById('form-key');
const keyTest = document.getElementById('key-test');
const keyOut = document.getElementById('key-test-out');
const keyImg = document.getElementById('key-test-img');
async function loadKeyStatus() {
  const isSuper = me.role === 'superadmin';
  keyForm.hidden = !isSuper;
  document.getElementById('key-only-super').hidden = isSuper;
  const res = await callFn('admin-ai', { action: 'key_status' });
  const el = document.getElementById('key-status');
  if (res.status !== 'ok') { el.textContent = t('errGeneric'); return; }
  el.textContent = !res.is_set ? t('keyNotSet') : res.source === 'secret' ? t('keySetSecret') : t('keySet').replace('{date}', fmtDate(res.updated_at));
  keyForm.querySelector('button[type="submit"]').textContent = res.is_set ? t('keyReplace') : t('keySave');
  keyTest.disabled = !res.is_set;
}
keyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  withBusy(keyForm, async () => {
    const res = await callFn('admin-ai', { action: 'set_key', key: keyForm.key.value.trim() });
    keyForm.key.value = '';
    if (res.status === 'ok') showMessage(keySection, t('keySaved'));
    else showMessage(keySection, res.reason === 'invalid_key' ? t('keyInvalid') : t('keyTestFail').replace('{reason}', res.reason), true);
    loadKeyStatus();
  });
});
keyTest.addEventListener('click', async () => {
  keyTest.disabled = true;
  keyImg.hidden = true;
  keyOut.textContent = t('keyTesting');
  const res = await callFn('admin-ai', { action: 'test_image' });
  keyTest.disabled = false;
  if (res.status === 'ok' && res.image) {
    keyOut.textContent = t('keyTestOk').replace('{s}', String(res.seconds));
    keyImg.src = res.image;
    keyImg.hidden = false;
  } else {
    keyOut.textContent = t('keyTestFail').replace('{reason}', res.detail ? `${res.reason} (${res.detail})` : res.reason);
  }
  loadUsage();
});

// ---- Time Machine visions: moderation ----

const visionsSection = document.getElementById('visions');
async function loadVisions() {
  const { data, error } = await supabase.from('tm_visions')
    .select('id, year, content, role, city, image_status, images, created_at').order('created_at', { ascending: false }).limit(200);
  const body = document.getElementById('vision-rows');
  body.replaceChildren();
  if (error) return showMessage(visionsSection, t('errGeneric'), true);
  const statusLabel = { ready: t('picsReady'), none: t('picsNone'), failed: t('picsFailed'), pending: t('picsPending') };
  for (const v of data) {
    const tr = document.createElement('tr');
    tr.append(cell(fmtDate(v.created_at)), cell(v.year),
      cell([v.content.slice(0, 160), [v.role, v.city].filter(Boolean).join(' · ')].filter(Boolean).join(' — ')),
      cell(statusLabel[v.image_status] || v.image_status));
    const td = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fah-btn secondary';
    b.textContent = t('del');
    b.addEventListener('click', async () => {
      if (!confirm(t('confirmVision'))) return;
      b.disabled = true;
      const paths = v.images ? Object.values(v.images) : [];
      if (paths.length) await supabase.storage.from('vision-images').remove(paths);
      const { error: delError } = await supabase.from('tm_visions').delete().eq('id', v.id);
      if (delError) { b.disabled = false; return showMessage(visionsSection, t('errGeneric'), true); }
      showMessage(visionsSection, t('saved'));
      loadVisions();
    });
    td.append(b);
    tr.append(td);
    body.append(tr);
  }
}

async function load() {
  const session = await getSession();
  me = session ? await getMyProfile() : null;
  const allowed = Boolean(me && isAdminRole(me.role));
  denied.hidden = allowed;
  panel.hidden = !allowed;
  if (!allowed) return;

  document.getElementById('who').textContent = `${t('signedInAs')} ${session.user.email} · ${roleLabel(me.role)}`;
  document.getElementById('history-link').hidden = me.role !== 'superadmin';
  const { data, error } = await supabase.rpc('admin_list_users');
  if (error) return showMessage(usersSection, t('errGeneric'), true);
  users = data;
  renderUsers();
  await loadSettings();
  await loadMonthSpend();
  await Promise.all([loadUsage(), loadTopics(), loadAutoQuestions(), loadKeyStatus(), loadVisions()]);
}

setupPage(DICT, () => { if (me) load(); });
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(load, 0); });
load();
