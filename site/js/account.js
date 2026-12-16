// Account page: sign in, create an account, reset the password, edit the profile.

import { supabase, getSession, getMyProfile, isAdminRole, cameFromRecoveryLink } from './supabase.js';
import { SIGNUP_OPEN } from './config.js';
import { translator } from './i18n.js';
import { setupPage, showMessage, withBusy } from './ui.js';

const DICT = {
  en: {
    pageTitle: 'Account · facultyaihub.com',
    title: 'Your account', lede: 'Sign in to talk with the Tango experts using AI and to create images of the future.',
    tabSignIn: 'Sign in', tabSignUp: 'Create account',
    forgotLink: 'Forgot password?', backToSignIn: 'Back to sign in',
    resetHint: 'Write your account\u2019s email and we will send you a link to choose a new password.',
    email: 'Email', password: 'Password', name: 'Name shown on the site', newPassword: 'New password',
    passwordHint: 'At least 8 characters, with letters and numbers.',
    signIn: 'Sign in', signUp: 'Create account', sendReset: 'Send reset link', savePassword: 'Save password',
    signedInAs: 'Signed in as', saveName: 'Save name', changePassword: 'Change password',
    admin: 'Admin', signOut: 'Sign out', history: 'My Tango conversations',
    checkEmail: 'Check your email and open the link to confirm your account.',
    accountCreated: 'Your account is ready and you are signed in. Try Tango, Talk and the Time Machine.',
    resetSent: 'If that email has an account, a reset link is on its way.',
    saved: 'Saved.', passwordSaved: 'Password updated.',
    roleSuperadmin: 'Superadmin', roleAdmin: 'Admin', roleUser: 'User',
    errInvalid: 'Email or password is incorrect.', errUnconfirmed: 'Confirm your email first: check your inbox.',
    errWeak: 'Use at least 8 characters, with letters and numbers.', errExists: 'That email already has an account. Sign in instead.',
    errRate: 'Too many attempts. Wait a few minutes and try again.', errGeneric: 'Something went wrong. Try again.',
    signupClosed: 'New accounts open soon. For now, only the project team can sign in.',
  },
  es: {
    pageTitle: 'Cuenta · facultyaihub.com',
    title: 'Tu cuenta', lede: 'Inicia sesión para conversar con los expertos de Tango usando IA y crear imágenes del futuro.',
    tabSignIn: 'Iniciar sesión', tabSignUp: 'Crear cuenta',
    forgotLink: '¿Olvidaste tu contraseña?', backToSignIn: 'Volver a iniciar sesión',
    resetHint: 'Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.',
    email: 'Correo', password: 'Contraseña', name: 'Nombre que se muestra en el sitio', newPassword: 'Nueva contraseña',
    passwordHint: 'Al menos 8 caracteres, con letras y números.',
    signIn: 'Iniciar sesión', signUp: 'Crear cuenta', sendReset: 'Enviar enlace', savePassword: 'Guardar contraseña',
    signedInAs: 'Sesión iniciada como', saveName: 'Guardar nombre', changePassword: 'Cambiar contraseña',
    admin: 'Administración', signOut: 'Cerrar sesión', history: 'Mis conversaciones de Tango',
    checkEmail: 'Revisa tu correo y abre el enlace para confirmar tu cuenta.',
    accountCreated: 'Tu cuenta está lista y ya iniciaste sesión. Prueba Tango, el Foro y la Máquina del tiempo.',
    resetSent: 'Si ese correo tiene una cuenta, te enviamos un enlace para cambiar la contraseña.',
    saved: 'Guardado.', passwordSaved: 'Contraseña actualizada.',
    roleSuperadmin: 'Superadmin', roleAdmin: 'Admin', roleUser: 'Usuario',
    errInvalid: 'El correo o la contraseña no son correctos.', errUnconfirmed: 'Primero confirma tu correo: revisa tu bandeja de entrada.',
    errWeak: 'Usa al menos 8 caracteres, con letras y números.', errExists: 'Ese correo ya tiene una cuenta. Inicia sesión.',
    errRate: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.', errGeneric: 'Algo salió mal. Inténtalo de nuevo.',
    signupClosed: 'Pronto se abrirá el registro de cuentas nuevas. Por ahora solo el equipo del proyecto puede iniciar sesión.',
  },
};
const t = translator(DICT);

const sections = {
  out: document.getElementById('signed-out'),
  newPassword: document.getElementById('new-password'),
  in: document.getElementById('signed-in'),
};
const pageUrl = () => new URL('account.html', location.href).href;

/** Turns Supabase errors into a short, friendly message. */
function friendly(error) {
  const code = error?.code || '';
  const msg = (error?.message || '').toLowerCase();
  if (code === 'invalid_credentials' || msg.includes('invalid login')) return t('errInvalid');
  if (code === 'email_not_confirmed' || msg.includes('not confirmed')) return t('errUnconfirmed');
  if (code === 'weak_password' || msg.includes('password should')) return t('errWeak');
  if (code === 'user_already_exists' || msg.includes('already registered')) return t('errExists');
  if (code.includes('rate_limit') || error?.status === 429) return t('errRate');
  if (code === 'signup_disabled' || msg.includes('signups not allowed')) return t('signupClosed');
  return t('errGeneric');
}

// Tabs for the signed-out card
function selectTab(name) {
  // "Forgot password" is a link under the sign-in form, not a tab: while it's open, "Sign in" stays highlighted.
  const tab = name === 'reset' ? 'signin' : name;
  sections.out.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  sections.out.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
  if (name === 'signup' && !SIGNUP_OPEN) document.getElementById('form-signup').hidden = true;
  document.getElementById('signup-closed').hidden = !(name === 'signup' && !SIGNUP_OPEN);
  showMessage(sections.out, '');
}
sections.out.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
document.getElementById('forgot-link').addEventListener('click', (e) => {
  e.preventDefault();
  const typed = document.querySelector('#form-signin [name="email"]').value;
  selectTab('reset');
  const field = document.querySelector('#form-reset [name="email"]');
  if (typed && !field.value) field.value = typed;
  field.focus();
});
document.getElementById('back-to-signin').addEventListener('click', (e) => { e.preventDefault(); selectTab('signin'); });

const roleLabel = (role) => t(role === 'superadmin' ? 'roleSuperadmin' : role === 'admin' ? 'roleAdmin' : 'roleUser');
let currentRole = null;

// True while the visitor came from a "reset password" email and must choose a new password.
let recovering = cameFromRecoveryLink;

async function render() {
  if (recovering) {
    sections.out.hidden = true;
    sections.in.hidden = true;
    sections.newPassword.hidden = false;
    return;
  }
  const session = await getSession();
  sections.newPassword.hidden = true;
  sections.out.hidden = Boolean(session);
  sections.in.hidden = !session;
  if (!session) return;

  const profile = await getMyProfile();
  currentRole = profile?.role || 'user';
  document.getElementById('me-email').textContent = session.user.email;
  document.getElementById('me-role').textContent = roleLabel(currentRole);
  document.getElementById('admin-link').hidden = !isAdminRole(currentRole);
  document.querySelector('#form-profile [name="name"]').value = profile?.display_name || '';
}

// Sign in
document.getElementById('form-signin').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  withBusy(f, async () => {
    const { error } = await supabase.auth.signInWithPassword({
      email: f.email.value.trim(), password: f.password.value,
    });
    if (error) return showMessage(sections.out, friendly(error), true);
    f.reset();
    render();
  });
});

// Create account
document.getElementById('form-signup').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  withBusy(f, async () => {
    const { data, error } = await supabase.auth.signUp({
      email: f.email.value.trim(),
      password: f.password.value,
      options: { data: { display_name: f.name.value.trim().slice(0, 80) }, emailRedirectTo: pageUrl() },
    });
    if (error) return showMessage(sections.out, friendly(error), true);
    // Supabase returns a user without identities when the email is already registered.
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      return showMessage(sections.out, t('errExists'), true);
    }
    f.reset();
    // Accounts are confirmed at once while there is no email server (supabase/auth-config.json): then
    // Supabase returns a session and the visitor is already signed in.
    if (data.session) {
      await render();
      return showMessage(sections.in, t('accountCreated'));
    }
    showMessage(sections.out, t('checkEmail'));
  });
});

// Forgot password
document.getElementById('form-reset').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  withBusy(f, async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: pageUrl() });
    if (error && error.status === 429) return showMessage(sections.out, t('errRate'), true);
    // Same message whether or not the email exists, so accounts can't be discovered.
    f.reset();
    showMessage(sections.out, t('resetSent'));
  });
});

// New password after a reset link, and password change while signed in
async function savePassword(form, section) {
  await withBusy(form, async () => {
    const { error } = await supabase.auth.updateUser({ password: form.password.value });
    if (error) return showMessage(section, friendly(error), true);
    form.reset();
    showMessage(section, t('passwordSaved'));
  });
}
document.getElementById('form-new-password').addEventListener('submit', async (e) => {
  e.preventDefault();
  await savePassword(e.currentTarget, sections.newPassword);
  if (!sections.newPassword.querySelector('.fah-msg').classList.contains('error')) {
    recovering = false;
    setTimeout(render, 1500);
  }
});

// Profile name
document.getElementById('form-profile').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  withBusy(f, async () => {
    const session = await getSession();
    const name = f.name.value.trim().slice(0, 80);
    const { error } = await supabase.from('profiles').update({ display_name: name }).eq('id', session.user.id);
    showMessage(sections.in, error ? t('errGeneric') : t('saved'), Boolean(error));
  });
});

// Sign out
document.getElementById('sign-out').addEventListener('click', async () => {
  // Only this browser: signing out must not end the session on the visitor's other devices.
  await supabase.auth.signOut({ scope: 'local' });
  render();
});

// Supabase calls run after the auth callback returns (setTimeout): calling them inside it can lock up.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    recovering = true;
    setTimeout(render, 0);
    return;
  }
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(render, 0);
});

setupPage(DICT, () => {
  if (currentRole) document.getElementById('me-role').textContent = roleLabel(currentRole);
});
selectTab('signin');
render();
