// Admin page. Admins see users and settings; superadmins can also change roles and settings.
// The database enforces the same rules (see supabase/migrations): this page only shows what's allowed.

import { supabase, getSession, getMyProfile, isAdminRole } from './supabase.js';
import { translator, getLang } from './i18n.js';
import { setupPage, showMessage, withBusy } from './ui.js';

const DICT = {
  en: {
    pageTitle: 'Admin · facultyaihub.com', title: 'Administration', myAccount: 'My account',
    denied: 'This page is for admins. Sign in with an admin account.', goSignIn: 'Go to sign in',
    signedInAs: 'Signed in as', settingsTitle: 'Global settings', usersTitle: 'Users',
    aiEnabled: 'AI enabled (Tango and images)', tangoLimit: 'AI replies per user per day (Tango, Faculty Meeting, Time Machine, Talk)',
    imagesLimit: 'Images per user per day', budget: 'Monthly AI budget (USD)', saveSettings: 'Save settings',
    readOnly: 'Only superadmins can change these settings.', lastChange: 'Last change:',
    colName: 'Name', colEmail: 'Email', colRole: 'Role', colJoined: 'Joined', colLastSeen: 'Last sign-in',
    never: 'never', unconfirmed: '(email not confirmed)',
    roleSuperadmin: 'Superadmin', roleAdmin: 'Admin', roleUser: 'User',
    saved: 'Saved.', roleSaved: 'Role updated.', errGeneric: 'Something went wrong. Try again.',
    errLastSuper: 'There must always be at least one superadmin.',
    confirmRole: 'Change the role of {name} to {role}?',
    allHistory: 'All Tango conversations and AI cost',
  },
  es: {
    pageTitle: 'Administración · facultyaihub.com', title: 'Administración', myAccount: 'Mi cuenta',
    denied: 'Esta página es para administradores. Inicia sesión con una cuenta de administrador.', goSignIn: 'Ir a iniciar sesión',
    signedInAs: 'Sesión iniciada como', settingsTitle: 'Configuración general', usersTitle: 'Usuarios',
    aiEnabled: 'IA activada (Tango e imágenes)', tangoLimit: 'Respuestas de IA por usuario al día (Tango, Reunión de facultad, Máquina del tiempo, Foro)',
    imagesLimit: 'Imágenes por usuario al día', budget: 'Presupuesto mensual de IA (USD)', saveSettings: 'Guardar configuración',
    readOnly: 'Solo los superadmins pueden cambiar esta configuración.', lastChange: 'Último cambio:',
    colName: 'Nombre', colEmail: 'Correo', colRole: 'Rol', colJoined: 'Registro', colLastSeen: 'Último acceso',
    never: 'nunca', unconfirmed: '(correo sin confirmar)',
    roleSuperadmin: 'Superadmin', roleAdmin: 'Admin', roleUser: 'Usuario',
    saved: 'Guardado.', roleSaved: 'Rol actualizado.', errGeneric: 'Algo salió mal. Inténtalo de nuevo.',
    errLastSuper: 'Siempre debe haber al menos un superadmin.',
    confirmRole: '¿Cambiar el rol de {name} a {role}?',
    allHistory: 'Todas las conversaciones de Tango y costo de IA',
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
  settingsForm.monthly_budget_usd.value = data.monthly_budget_usd;
  const canEdit = me.role === 'superadmin';
  settingsForm.querySelectorAll('input, button').forEach((el) => { el.disabled = !canEdit; });
  const changedBy = users.find((u) => u.id === data.updated_by);
  document.getElementById('settings-note').textContent = canEdit
    ? `${t('lastChange')} ${fmtDate(data.updated_at)}${changedBy ? ' · ' + (changedBy.display_name || changedBy.email) : ''}`
    : t('readOnly');
}

settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  withBusy(settingsForm, async () => {
    const f = settingsForm;
    const { error } = await supabase.from('app_settings').update({
      ai_enabled: f.ai_enabled.checked,
      tango_daily_limit: Number(f.tango_daily_limit.value),
      images_daily_limit: Number(f.images_daily_limit.value),
      monthly_budget_usd: Number(f.monthly_budget_usd.value),
    }).eq('id', true);
    showMessage(settingsSection, error ? t('errGeneric') : t('saved'), Boolean(error));
    if (!error) loadSettings();
  });
});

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
}

setupPage(DICT, () => { if (me) load(); });
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') load(); });
load();
