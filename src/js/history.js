// Tango history. Users see their own conversations; superadmins can switch to everyone's.
// The database decides what each person can read (Row Level Security); this page only displays it.

import { supabase, getSession, getMyProfile } from './supabase.js';
import { translator, getLang } from './i18n.js';
import { setupPage, showMessage } from './ui.js';

const DICT = {
  en: {
    pageTitle: 'History · facultyaihub.com', title: 'Tango conversations', myAccount: 'My account',
    lede: 'Your conversations with the synthetic experts.', signInFirst: 'Sign in to see your conversations.', signIn: 'Sign in',
    mine: 'My conversations', all: 'All users', colDate: 'Last message', colUser: 'User', colTitle: 'Started with',
    colMode: 'Mode', open: 'Open', close: 'Close', empty: 'No conversations yet. Start one on the Tango page.',
    spar: 'Critical', converse: 'Collaborative', you: 'Visitor',
    meeting: 'Faculty Meeting', vision: 'Time Machine · vision comment', debate: 'Talk · synthetic debate', errGeneric: 'Something went wrong. Try again.',
    summary: '{n} conversations', summaryCost: '{n} conversations · AI cost USD {cost}', cost: 'cost', scripted: '',
    dean: 'Marisol Echeverría-Hale · Dean', researcher: 'Tomás Alvarenga · Researcher', practitioner: 'Valentina Moreau · Practitioner',
  },
  es: {
    pageTitle: 'Historial · facultyaihub.com', title: 'Conversaciones de Tango', myAccount: 'Mi cuenta',
    lede: 'Tus conversaciones con los expertos sintéticos.', signInFirst: 'Inicia sesión para ver tus conversaciones.', signIn: 'Iniciar sesión',
    mine: 'Mis conversaciones', all: 'Todos los usuarios', colDate: 'Último mensaje', colUser: 'Usuario', colTitle: 'Comenzó con',
    colMode: 'Modo', open: 'Ver', close: 'Cerrar', empty: 'Aún no hay conversaciones. Empieza una en la página Tango.',
    spar: 'Crítico', converse: 'Colaborativo', you: 'Visitante',
    meeting: 'Reunión de facultad', vision: 'Máquina del tiempo · comentario de visión', debate: 'Foro · debate sintético', errGeneric: 'Algo salió mal. Inténtalo de nuevo.',
    summary: '{n} conversaciones', summaryCost: '{n} conversaciones · costo de IA USD {cost}', cost: 'costo', scripted: '',
    dean: 'Marisol Echeverría-Hale · Decana', researcher: 'Tomás Alvarenga · Investigador', practitioner: 'Valentina Moreau · Practicante',
  },
};
const t = translator(DICT);
const MODEL_LABELS = { 'claude-opus-5-5': 'Claude Opus 5.5', 'claude-haiku-4-5-20251001': 'Claude Haiku 4.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5' };
const LIMIT = 200;

const list = document.getElementById('list');
const detail = document.getElementById('detail');
let me = null;
let scope = 'mine';
let conversations = [];
let people = new Map(); // user id -> label (superadmins only)
let openId = null;

const fmt = (iso) => new Date(iso).toLocaleString(getLang() === 'es' ? 'es-CL' : 'en-US',
  { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const isSuper = () => me?.role === 'superadmin';
// Where the conversation happened: Tango chat, Faculty Meeting, Time Machine or Talk.
const kindLabel = (c) => (c.kind === 'meeting' ? `${t('meeting')} · ${t(c.mode)}` : c.kind === 'chat' || !c.kind ? t(c.mode) : t(c.kind));

function cell(text) {
  const td = document.createElement('td');
  td.textContent = text;
  return td;
}

function renderList() {
  const body = document.getElementById('rows');
  body.replaceChildren();
  const showUser = isSuper() && scope === 'all';
  document.getElementById('col-user').hidden = !showUser;
  for (const c of conversations) {
    const tr = document.createElement('tr');
    tr.append(cell(fmt(c.updated_at)));
    if (showUser) tr.append(cell(people.get(c.user_id) || c.user_id.slice(0, 8)));
    tr.append(cell(c.title));
    tr.append(cell(kindLabel(c)));
    const td = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fah-btn secondary';
    b.textContent = openId === c.id ? t('close') : t('open');
    b.addEventListener('click', () => (openId === c.id ? closeDetail() : openDetail(c)));
    td.append(b);
    tr.append(td);
    body.append(tr);
  }
  document.getElementById('empty').hidden = conversations.length > 0;
}

function closeDetail() {
  openId = null;
  detail.hidden = true;
  renderList();
}

async function openDetail(c) {
  openId = c.id;
  renderList();
  const { data, error } = await supabase.from('tango_messages')
    .select('sender, content, model, cost_usd, created_at, mode').eq('conversation_id', c.id).order('id');
  if (error) return showMessage(list, t('errGeneric'), true);
  document.getElementById('detail-title').textContent = c.title;
  const total = data.reduce((s, m) => s + Number(m.cost_usd || 0), 0);
  document.getElementById('detail-meta').textContent =
    `${fmt(c.created_at)}${isSuper() ? ` · ${people.get(c.user_id) || ''} · ${t('cost')} USD ${total.toFixed(4)}` : ''}`;
  const box = document.getElementById('messages');
  box.replaceChildren();
  for (const m of data) {
    const row = document.createElement('div');
    row.className = 'fah-bubble' + (m.sender === 'user' ? ' you' : '');
    const who = document.createElement('div');
    who.className = 'fah-bubble-who';
    who.textContent = m.sender === 'user' ? t('you') : `${t(m.sender)} · ${t(m.mode)} · ${MODEL_LABELS[m.model] || m.model || ''}`;
    const text = document.createElement('div');
    text.textContent = m.content;
    row.append(who, text);
    box.append(row);
  }
  detail.hidden = false;
  detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadList() {
  let q = supabase.from('tango_conversations')
    .select('id, user_id, title, mode, kind, created_at, updated_at')
    .order('updated_at', { ascending: false }).limit(LIMIT);
  if (scope === 'mine') q = q.eq('user_id', me.id);
  const { data, error } = await q;
  if (error) return showMessage(list, t('errGeneric'), true);
  conversations = data;
  let summary = t('summary').replace('{n}', String(data.length));
  if (isSuper() && scope === 'all') {
    const since = new Date(); since.setDate(1); since.setHours(0, 0, 0, 0);
    const { data: costs } = await supabase.from('tango_messages').select('cost_usd').gte('created_at', since.toISOString()).neq('sender', 'user');
    const month = (costs || []).reduce((s, m) => s + Number(m.cost_usd || 0), 0);
    summary = t('summaryCost').replace('{n}', String(data.length)).replace('{cost}', month.toFixed(4));
  }
  document.getElementById('summary').textContent = summary;
  closeDetail();
}

function selectScope(next) {
  scope = next;
  document.querySelectorAll('[data-scope]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.scope === scope)));
  loadList();
}
document.querySelectorAll('[data-scope]').forEach((b) => b.addEventListener('click', () => selectScope(b.dataset.scope)));

async function load() {
  const session = await getSession();
  me = session ? await getMyProfile() : null;
  document.getElementById('denied').hidden = Boolean(me);
  document.getElementById('panel').hidden = !me;
  if (!me) return;
  document.getElementById('scope').hidden = !isSuper();
  if (isSuper()) {
    const { data } = await supabase.rpc('admin_list_users');
    people = new Map((data || []).map((u) => [u.id, u.display_name ? `${u.display_name} (${u.email})` : u.email]));
  }
  const wantsAll = isSuper() && new URLSearchParams(location.search).get('all') === '1';
  selectScope(wantsAll ? 'all' : 'mine');
}

setupPage(DICT, () => { if (me) { renderList(); if (openId) closeDetail(); } });
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(load, 0); });
load();
