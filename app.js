import { db, uid, saveBlob, blobUrl, getBlob, delBlob, STORES, setDataOwner, dataOwner, setWriteErrorHandler } from './db.js';
import * as acct from './auth.js';
import { ACTIVITY, GOALS, FOODS, SLOTS, calcTargets, buildPlan, food, itemFromFood, sumItems, parseFoodLines, kcalStatus } from './nutrition.js';
import { resolveLine, suggestFoods } from './measures.js';
import { lineChart, barChart, dataTable } from './charts.js';
import { createAssessmentScreen } from './assessment.js';

/* ---------------- utilidades ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateKey = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (key, n) => { const d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return dateKey(d); };
const fmtDate = (key) => { const [, m, d] = String(key).split('-'); return esc(`${d}/${m}`); }; // escapado: datas vêm do banco
const fmtDateLong = (key) => new Date(key + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'short' });
const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString('pt-BR');
const nowTime = () => new Date().toTimeString().slice(0, 5);
// Aceita "72.5" ou "72,5" (teclados em português usam vírgula).
const parseNum = (v) => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
// Altura digitada em metros (1.80) e guardada em cm (180) para os cálculos. Aceita cm por engano.
const parseHeightCm = (v) => { const n = parseNum(v); return n > 0 ? Math.round(n < 3 ? n * 100 : n) : ''; };
const fmtHeightM = (cm) => (+cm > 0 ? (+cm / 100).toFixed(2) : '');
const fmtNumIn = (v) => (v === '' || v == null || Number.isNaN(+v) ? '' : String(v));

function toast(msg, ms = 2500) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), ms);
}

function openSheet(title, html) {
  $('#sheet-title').textContent = title;
  const body = $('#sheet-body');
  body.innerHTML = html;
  $('#sheet').hidden = false;
  document.body.classList.add('locked');
  body.scrollTop = 0;
  return body;
}
function closeSheet() {
  discardMedia();
  $('#sheet').hidden = true;
  document.body.classList.remove('locked');
  $('#sheet-body').innerHTML = '';
  $('#sheet-body').onclick = null;
  $('#sheet-body').onchange = null;
  $('#sheet-body').oninput = null;
}
// Fechar no X ou tocando fora: avisa se há vídeo/foto novo que ainda não foi salvo.
const dismissSheet = () => {
  if ((draftMedia.size || savingMedia) && !confirm('O vídeo ou a foto que você adicionou ainda não foi salvo. Sair sem salvar?')) return;
  closeSheet();
};
$('#sheet-close').onclick = dismissSheet;
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') dismissSheet(); });

/* Vídeos e fotos em edição: o arquivo antigo só é apagado DEPOIS de salvar; se a pessoa desistir, só o novo é descartado. */
let draftMedia = new Set(); // arquivos novos, ainda sem registro salvo que aponte para eles
let oldMedia = new Set(); // arquivos trocados ou removidos nesta edição
let savingMedia = 0;
let sheetGen = 0; // muda quando a janela fecha
/** Guarda o arquivo novo. Retorna o id, ou null se não deu (avisa a pessoa; o anterior continua intacto). */
async function addMedia(blob) {
  const gen = sheetGen;
  let id = null;
  savingMedia++;
  try {
    id = await saveBlob(blob);
  } catch (err) {
    if (gen === sheetGen) toast(err?.name === 'QuotaExceededError' ? 'Sem espaço no aparelho para guardar o arquivo.' : 'Não consegui guardar o arquivo neste aparelho.', 4000);
  } finally { savingMedia--; }
  if (id && gen !== sheetGen) { await delBlob(id); return null; } // fechou a janela durante a gravação
  if (id) draftMedia.add(id);
  return id;
}
/** Chamar depois de salvar o registro: apaga o que ele deixou de usar. */
async function commitMedia(inUse) {
  const drop = [...oldMedia, ...draftMedia].filter((id) => !inUse.includes(id));
  draftMedia = new Set(); oldMedia = new Set();
  for (const id of drop) await delBlob(id).catch(() => {});
}
function discardMedia() {
  sheetGen++;
  for (const id of draftMedia) delBlob(id).catch(() => {});
  draftMedia = new Set(); oldMedia = new Set();
}
const replaceMedia = (id) => { if (id) oldMedia.add(id); }; // some só quando salvar
const mediaBusy = () => savingMedia > 0 && (toast('Aguarde: o arquivo ainda está sendo guardado.'), true);
const videosOf = (w) => (w?.exercises || []).map((e) => e.videoId).filter(Boolean);

function delegate(root, handlers) {
  root.onclick = (e) => {
    const el = e.target.closest('[data-act]');
    if (el && root.contains(el) && handlers[el.dataset.act]) handlers[el.dataset.act](el.dataset, el, e);
  };
}

async function compressImage(file, max = 1280, quality = 0.82) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
}
const blobToBase64 = (blob) => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result).split(',')[1]);
  fr.onerror = () => rej(fr.error);
  fr.readAsDataURL(blob);
});

const getProfile = async () => (await db.get('kv', 'profile')) || { id: 'profile' };
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : ''); // só links http(s)
const youtubeId = (url) => url?.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/)?.[1];

/* ---------------- tema (claro / noturno) ---------------- */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const themePref = () => localStorage.getItem('appfit-theme') || 'auto';
const isDark = () => document.documentElement.dataset.theme === 'dark';
function applyTheme(pref = themePref()) {
  localStorage.setItem('appfit-theme', pref);
  const dark = pref === 'dark' || (pref === 'auto' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const b = $('#theme-btn');
  if (b) { b.textContent = dark ? '☀️' : '🌙'; b.setAttribute('aria-label', dark ? 'Ativar modo claro' : 'Ativar modo noturno'); }
}
darkQuery.addEventListener('change', () => themePref() === 'auto' && applyTheme('auto'));
applyTheme();

/* ---------------- conta e contexto ---------------- */
let me = null;       // documento users/{uid} de quem está logado
let viewing = null;  // aluno que o personal está vendo (ou null)
const viewingOther = () => !!(viewing && me && viewing.uid !== me.uid);
const isPersonal = () => me?.role === 'personal';
const ownPersonal = () => isPersonal() && !viewingOther(); // personal vendo os próprios dados

function updateCtxBanner() {
  const b = $('#ctx-banner');
  if (viewingOther()) {
    b.innerHTML = `<span>👤 Vendo aluno: <b>${esc(viewing.name || viewing.email)}</b></span><button class="chip" id="ctx-exit">Voltar aos meus alunos</button>`;
    b.hidden = false;
    $('#ctx-exit').onclick = exitAluno;
  } else b.hidden = true;
  document.body.classList.toggle('ctx', viewingOther());
}
function enterAluno(a, dest = 'inicio') {
  viewing = a; setDataOwner(a.uid); updateCtxBanner(); db.warm(); go(dest);
}
function exitAluno() {
  viewing = null; setDataOwner(me.uid); updateCtxBanner(); go('alunos');
}

/* ---------------- navegação ---------------- */
let tab = 'inicio';
const view = $('#view');
const TITLES = { alunos: 'Meus alunos', inicio: 'Início', treino: 'Treinos', dieta: 'Alimentação', progresso: 'Progresso', perfil: 'Perfil', sessao: 'Treino', avaliacao: 'Avaliação física' };

document.querySelectorAll('.tabbar button').forEach((b) => (b.onclick = () => go(b.dataset.tab)));

// Cada toque gera um "token". Telas que terminam de carregar depois de um toque mais novo são descartadas.
let navToken = 0;
const isStale = (tk) => tk !== navToken;
let loadingTimer = null;

async function go(t) {
  if (tab === 'sessao' && t !== 'sessao') leaveSession();
  tab = t;
  const tk = ++navToken;
  // Mostra "carregando" se a tela demorar (evita a sensação de que o toque não funcionou).
  clearTimeout(loadingTimer);
  loadingTimer = setTimeout(() => {
    if (!isStale(tk)) view.innerHTML = '<div class="loading" role="status" aria-label="Carregando"><span></span></div>';
  }, 120);
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  $('#title').textContent = TITLES[t];
  document.body.classList.toggle('home', t === 'inicio');
  document.body.classList.toggle('in-session', t === 'sessao');
  $('.tabbar [data-tab="dieta"]').hidden = ownPersonal();
  $('.tabbar [data-tab="avaliacao"]').hidden = !isPersonal();
  if (t === 'dieta' && ownPersonal()) return go('inicio');
  view.onclick = null; view.onchange = null; view.oninput = null;
  try {
    await ({ alunos: renderAlunos, inicio: renderInicio, treino: renderTreino, dieta: renderDieta, progresso: renderProgresso, perfil: renderPerfil, sessao: renderSessao, avaliacao: assessments.render })[t](tk);
  } finally {
    if (!isStale(tk)) clearTimeout(loadingTimer);
  }
  if (!isStale(tk)) window.scrollTo(0, 0);
}

/* =========================================================
   INÍCIO (painel principal)
   ========================================================= */
const ICONS = {
  treino: '<path d="M6 9v6M18 9v6M3 10.5v3M21 10.5v3M6 12h12"/>',
  dieta: '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 21V3c-2 1.5-3 4-3 7h3"/>',
  foto: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  progresso: '<path d="M4 20V4M4 20h16M8 16l4-5 3 3 5-6"/>',
  avaliacao: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
  alunos: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.5-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.4 2 5 4.9"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;

const AVATAR_EMOJIS = ['💪', '🏋️', '🏃', '🚴', '🤸', '🧘', '🥊', '⚽', '🔥', '⚡', '🦁', '🐺', '🦍', '🐯', '🦅', '🐻', '😎', '🤩', '😁', '🥇', '🏆', '🎯', '🥗', '🍎'];
const WEEK_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEK_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function avatarHtml(p, photo) {
  if (photo) return `<img src="${photo}" alt="" />`;
  if (p.avatarEmoji) return `<span class="emoji">${esc(p.avatarEmoji)}</span>`;
  return `<span>${esc((p.name || '?').split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase())}</span>`;
}

// Semana atual (domingo a sábado): feito = treino finalizado; pendente = treino iniciado e não finalizado.
function weekStatus(sessions, active) {
  const today = dateKey();
  const dow = new Date(today + 'T12:00:00').getDay();
  const start = addDays(today, -dow);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const done = sessions.filter((s) => s.date === date);
    return {
      date, i, done, today: date === today, future: date > today,
      pending: active && active.date === date,
    };
  });
}

function heroSub(p, t) {
  if (viewingOther()) return t ? GOALS[p.goal].label : 'Perfil incompleto';
  if (isPersonal()) return me.tenantName ? `Personal · ${me.tenantName}` : 'Personal';
  if (me?.tenantName) return `Aluno de ${me.tenantName}${t ? ' · ' + GOALS[p.goal].label : ''}`;
  return t ? GOALS[p.goal].label : 'Complete seu perfil';
}

async function renderInicio(tk = navToken) {
  const p = await getProfile();
  const t = calcTargets(p);
  const h = new Date().getHours();
  const greet = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const [photo, active, meals, sessions] = await Promise.all([
    p.photoId ? blobUrl(p.photoId) : null, getActive(),
    ownPersonal() ? [] : db.all('meals'), db.all('sessions'),
  ]);
  const kcalToday = Math.round(sumItems(meals.filter((m) => m.date === dateKey()).flatMap((m) => m.items)).kcal);
  const monthSessions = sessions.filter((s) => String(s.date).slice(0, 7) === dateKey().slice(0, 7)).length;
  const week = weekStatus(sessions, active);
  const weekCount = week.filter((d) => d.done.length).length;

  const tile = (act, ic, label) => `<button class="tile" data-act="${act}"><span class="tile-ic">${icon(ic)}</span><span>${label}</span></button>`;
  const day = (d) => {
    const cls = ['wd', d.done.length ? 'done' : '', d.pending ? 'pending' : '', d.today ? 'today' : '', d.future ? 'future' : ''].filter(Boolean).join(' ');
    const label = `${WEEK_NAMES[d.i]}: ${d.done.length ? 'treino feito (' + d.done.map((s) => s.workoutName).join(', ') + ')' : d.pending ? 'treino não finalizado' : d.future ? 'ainda não chegou' : 'sem treino'}`;
    return `<button class="${cls}" data-act="day" data-i="${d.i}" aria-label="${esc(label)}">
      ${WEEK_INITIALS[d.i]}${d.done.length ? '<span class="wd-badge">✓</span>' : d.pending ? '<span class="wd-badge">!</span>' : ''}
    </button>`;
  };

  if (isStale(tk)) return;
  view.innerHTML = `
    <section class="hero">
      <button class="theme-btn" id="theme-btn" data-act="theme" aria-label="${isDark() ? 'Ativar modo claro' : 'Ativar modo noturno'}">${isDark() ? '☀️' : '🌙'}</button>
      <button class="avatar" data-act="avatar" aria-label="Trocar foto ou emoji do perfil">${avatarHtml(p, photo)}<span class="avatar-edit">✎</span></button>
      <div class="hero-app">AppFit</div>
      <div class="hero-sub">${esc(heroSub(p, t))}</div>
      <h2 class="hero-greet">${viewingOther() ? 'Aluno: ' + esc(p.name || '') : `${greet}${p.name ? ', ' + esc(p.name.split(' ')[0]) : ''}!`}</h2>
    </section>
    ${active ? `
      <button class="live-banner${active.date === dateKey() ? '' : ' stale'}" data-act="resume">
        <span>⏱ <b>${esc(active.workoutName)}</b> ${active.date === dateKey() ? 'em andamento' : 'não foi finalizado'}</span><span>${active.date === dateKey() ? 'Voltar' : 'Finalizar'} ›</span>
      </button>` : ''}
    <section class="week">
      <div class="row between"><b>Esta semana</b><span class="muted small">${weekCount} ${weekCount === 1 ? 'dia' : 'dias'} de treino</span></div>
      <div class="week-days">${week.map(day).join('')}</div>
      <p class="muted small" id="week-info" aria-live="polite"></p>
    </section>
    <div class="tiles">
      ${isPersonal() && !viewingOther() ? tile('alunos', 'alunos', 'Meus alunos') : ''}
      ${tile('treino', 'treino', 'Treinos')}
      ${ownPersonal() ? '' : tile('dieta', 'dieta', 'Dieta')}
      ${ownPersonal() ? '' : tile('refeicao', 'foto', 'Registrar refeição')}
      ${tile('progresso', 'progresso', viewingOther() ? 'Progresso' : 'Meu progresso')}
      ${tile('avaliacao', 'avaliacao', 'Avaliação física')}
      ${tile('perfil', 'perfil', 'Perfil')}
    </div>
    <div class="mini-stats">
      ${ownPersonal() ? '' : `<div><b>${kcalToday}${t ? `<small> / ${t.kcal}</small>` : ''}</b><span>kcal hoje</span></div>`}
      <div><b>${monthSessions}</b><span>treinos no mês</span></div>
    </div>
  `;

  delegate(view, {
    avatar: () => editAvatar(p),
    alunos: () => go('alunos'),
    theme: () => applyTheme(isDark() ? 'light' : 'dark'),
    resume: () => go('sessao'),
    day: (d) => {
      const w = week[+d.i];
      if (w.pending) return go('sessao');
      const info = $('#week-info');
      info.textContent = w.done.length
        ? `${WEEK_NAMES[w.i]}: ${w.done.map((s) => `${s.workoutName} (${s.durationMin ?? '?'} min)`).join(', ')}`
        : w.future ? `${WEEK_NAMES[w.i]}: ainda não chegou.` : `${WEEK_NAMES[w.i]}: sem treino registrado.`;
    },
    treino: () => go('treino'),
    dieta: () => go('dieta'),
    progresso: () => go('progresso'),
    perfil: () => go('perfil'),
    avaliacao: () => go('avaliacao'),
    refeicao: async () => {
      dietDate = dateKey();
      await go('dieta');
      if (t) editMeal({ id: uid(), date: dateKey(), slot: guessSlot(), time: nowTime(), items: [], note: '', photoId: null }, p);
    },
  });
}

function editAvatar(p) {
  const body = openSheet('Foto de perfil', `
    <p class="muted small">Escolha um emoji ou uma foto.</p>
    <div class="emoji-grid">
      ${AVATAR_EMOJIS.map((e) => `<button class="emoji-opt${p.avatarEmoji === e && !p.photoId ? ' sel' : ''}" data-act="emoji" data-e="${e}">${e}</button>`).join('')}
    </div>
    <label>Ou digite qualquer emoji<input id="emoji-in" maxlength="8" placeholder="😀" value="${esc(p.photoId ? '' : p.avatarEmoji || '')}" /></label>
    <button class="btn ghost block" data-act="emojiTyped">Usar este emoji</button>
    <div class="row gap">
      <label class="btn primary grow file">📷 Escolher foto<input type="file" accept="image/*" id="avatar-in" hidden /></label>
      <button class="btn ghost danger" data-act="clear">Remover</button>
    </div>
  `);
  const setEmoji = async (e) => {
    if (p.photoId) { await delBlob(p.photoId); p.photoId = null; }
    p.avatarEmoji = e;
    await db.put('kv', p); closeSheet(); renderInicio();
  };
  body.onchange = async (e) => {
    if (e.target.id !== 'avatar-in' || !e.target.files[0]) return;
    try {
      const blob = await compressImage(e.target.files[0], 400, 0.85);
      const old = p.photoId;
      p.photoId = await saveBlob(blob);
      await db.put('kv', p); await delBlob(old); closeSheet(); renderInicio();
    } catch { toast('Não consegui abrir esta imagem.'); }
  };
  delegate(body, {
    emoji: (d) => setEmoji(d.e),
    emojiTyped: () => {
      const v = $('#emoji-in', body).value.trim();
      if (!v || !/\p{Extended_Pictographic}/u.test(v)) return toast('Digite um emoji.');
      setEmoji([...new Intl.Segmenter().segment(v)][0].segment);
    },
    clear: async () => {
      if (p.photoId) await delBlob(p.photoId);
      p.photoId = null; p.avatarEmoji = '';
      await db.put('kv', p); closeSheet(); renderInicio();
    },
  });
}

/* =========================================================
   TREINO
   ========================================================= */
const openWorkouts = new Set(); // fichas abertas (expandidas) no painel de treinos

async function renderTreino(tk = navToken) {
  const [allWorkouts, allSessions, activeNow] = await Promise.all([db.all('workouts'), db.all('sessions'), getActive()]);
  const workouts = allWorkouts.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(String(b.name)));
  const sessions = allSessions.sort((a, b) => b.startedAt - a.startedAt);
  const last30 = sessions.filter((s) => s.date >= addDays(dateKey(), -30)).length;
  const active = activeNow;

  if (isStale(tk)) return;
  view.innerHTML = `
    ${active ? `<button class="live-banner" data-act="resume"><span>⏱ <b>${esc(active.workoutName)}</b> em andamento</span><span>Voltar ›</span></button>` : ''}
    <section class="card stats">
      <div><b>${last30}</b><span>treinos em 30 dias</span></div>
      <div><b>${workouts.length}</b><span>fichas</span></div>
      <div><b>${sessions[0] ? fmtDate(sessions[0].date) : '—'}</b><span>último treino</span></div>
    </section>
    <div class="row gap">
      <button class="btn primary grow" data-act="new">+ Novo treino</button>
      ${ownPersonal() ? '' : '<button class="btn ai grow" data-act="ai">✨ Montar com IA</button>'}
    </div>
    ${workouts.length ? '' : `<p class="empty">Cadastre sua primeira ficha (ex.: "Treino A — Peito e Tríceps") e adicione os exercícios com vídeo de execução.</p>`}
    ${workouts.map((w) => `
      <section class="card w-card${openWorkouts.has(w.id) ? ' open' : ''}" data-wid="${w.id}">
        <div class="row between">
          <button class="w-toggle" data-act="toggleW" data-id="${w.id}" aria-expanded="${openWorkouts.has(w.id)}">
            <h3>${esc(w.name)} <span class="chev" aria-hidden="true">▾</span></h3>
            <span class="muted">${esc(w.day || '')}${w.day ? ' · ' : ''}${w.exercises.length} ${w.exercises.length === 1 ? 'exercício' : 'exercícios'}</span>
          </button>
          <button class="btn primary" data-act="start" data-id="${w.id}">▶ Iniciar</button>
        </div>
        <div class="w-body">
        <ul class="ex-list">
          ${w.exercises.map((e) => `
            <li>
              <span>${esc(e.name)} <small class="muted">${esc(e.sets)}×${esc(e.reps)}${e.load ? ` · ${n1(e.load)} kg` : ''}</small></span>
              ${e.videoId || e.videoUrl ? `<button class="chip" data-act="video" data-w="${w.id}" data-e="${e.id}">🎬 Vídeo</button>`
                : e.videoSearch ? `<a class="chip" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(e.videoSearch)}">🔎 Vídeo</a>` : ''}
            </li>`).join('')}
        </ul>
        <div class="row gap">
          <button class="btn ghost" data-act="edit" data-id="${w.id}">Editar</button>
          <button class="btn ghost danger" data-act="del" data-id="${w.id}">Excluir</button>
        </div>
        </div>
      </section>`).join('')}
    ${sessions.length ? `<h2 class="section">Histórico</h2>` : ''}
    ${sessions.slice(0, 10).map((s) => `
      <section class="card compact row between">
        <div><b>${esc(s.workoutName)}</b><br><span class="muted">${esc(fmtDateLong(s.date))} · ${Number(s.durationMin) || '?'} min · ${n1(sessionVolume(s))} kg de volume</span></div>
        <button class="icon-btn" data-act="delSession" data-id="${s.id}" aria-label="Excluir sessão">🗑</button>
      </section>`).join('')}
  `;

  delegate(view, {
    resume: () => go('sessao'),
    toggleW: (d, el) => {
      const open = !openWorkouts.has(d.id);
      if (open) openWorkouts.add(d.id); else openWorkouts.delete(d.id);
      el.closest('.w-card').classList.toggle('open', open);
      el.setAttribute('aria-expanded', open);
    },
    new: () => editWorkout({ id: uid(), name: '', day: '', exercises: [], order: workouts.length }),
    ai: () => aiWorkoutsSheet(),
    edit: async (d) => editWorkout(structuredClone(await db.get('workouts', d.id))),
    start: async (d) => startSession(await db.get('workouts', d.id)),
    video: async (d) => { const w = await db.get('workouts', d.w); showVideo(w.exercises.find((e) => e.id === d.e)); },
    del: async (d) => {
      const w = await db.get('workouts', d.id);
      if (!confirm(`Excluir "${w.name}"? O histórico de sessões será mantido.`)) return;
      for (const e of w.exercises) if (e.videoId) await delBlob(e.videoId);
      await db.del('workouts', d.id); renderTreino();
    },
    delSession: async (d) => { if (confirm('Excluir esta sessão do histórico?')) { await db.del('sessions', d.id); renderTreino(); } },
  });
}

const sessionVolume = (s) => s.entries.reduce((a, e) => a + e.sets.reduce((b, st) => b + (st.done ? (+st.reps || 0) * (+st.kg || 0) : 0), 0), 0);

function editWorkout(w) {
  const body = openSheet(w.name ? 'Editar treino' : 'Novo treino', `
    <label>Nome do treino<input id="w-name" value="${esc(w.name)}" placeholder="Treino A — Peito e Tríceps" /></label>
    <label>Dia / observação<input id="w-day" value="${esc(w.day)}" placeholder="Seg e Qui" /></label>
    <h3 class="section">Exercícios</h3>
    ${w.exercises.length ? '' : '<p class="muted">Nenhum exercício ainda.</p>'}
    <ul class="ex-edit">
      ${w.exercises.map((e, i) => `
        <li>
          <div><b>${esc(e.name)}</b><br><small class="muted">${esc(e.sets)}×${esc(e.reps)} · ${e.load ? n1(e.load) + ' kg · ' : ''}${Number(e.rest) || 0}s descanso ${e.videoId || e.videoUrl ? '· 🎬' : ''}</small></div>
          <div class="row">
            <button class="icon-btn" data-act="up" data-i="${i}" aria-label="Subir">↑</button>
            <button class="icon-btn" data-act="editEx" data-i="${i}" aria-label="Editar">✎</button>
            <button class="icon-btn" data-act="rmEx" data-i="${i}" aria-label="Remover">✕</button>
          </div>
        </li>`).join('')}
    </ul>
    <button class="btn ghost block" data-act="addEx">+ Adicionar exercício</button>
    <button class="btn primary block" data-act="save">Salvar treino</button>
  `);
  const syncFields = () => { w.name = $('#w-name', body).value.trim(); w.day = $('#w-day', body).value.trim(); };
  delegate(body, {
    addEx: () => { syncFields(); editExercise(w, { id: uid(), name: '', sets: 3, reps: '10', load: '', rest: 60, notes: '' }); },
    editEx: (d) => { syncFields(); editExercise(w, structuredClone(w.exercises[+d.i])); },
    up: (d) => { syncFields(); const i = +d.i; if (i > 0) [w.exercises[i - 1], w.exercises[i]] = [w.exercises[i], w.exercises[i - 1]]; editWorkout(w); },
    rmEx: (d) => {
      syncFields();
      const [ex] = w.exercises.splice(+d.i, 1);
      replaceMedia(ex.videoId);
      editWorkout(w);
    },
    save: async () => {
      syncFields();
      if (!w.name) return toast('Dê um nome ao treino.');
      await db.put('workouts', w);
      await commitMedia(videosOf(w));
      closeSheet(); toast('Treino salvo!'); renderTreino();
    },
  });
}

async function editExercise(w, ex) {
  const isNew = !w.exercises.some((e) => e.id === ex.id);
  const vUrl = ex.videoId ? await blobUrl(ex.videoId) : null;
  const body = openSheet(isNew ? 'Novo exercício' : 'Editar exercício', `
    <label>Exercício<input id="e-name" value="${esc(ex.name)}" placeholder="Supino reto com barra" /></label>
    <div class="grid3">
      <label>Séries<input id="e-sets" type="number" inputmode="numeric" min="1" value="${esc(ex.sets)}" /></label>
      <label>Repetições<input id="e-reps" value="${esc(ex.reps)}" placeholder="8-12" /></label>
      <label>Carga (kg)<input id="e-load" type="number" inputmode="decimal" step="0.5" value="${esc(ex.load)}" /></label>
    </div>
    <label>Descanso (segundos)<input id="e-rest" type="number" inputmode="numeric" value="${esc(ex.rest)}" /></label>
    <label>Observações / técnica<textarea id="e-notes" rows="2" placeholder="Cotovelos a 45°, descer controlado...">${esc(ex.notes)}</textarea></label>
    <h3 class="section">Vídeo de execução</h3>
    <p class="muted small">${viewingOther() ? '⚠️ Vídeos gravados/da galeria ficam só neste aparelho e o aluno não verá. Para o aluno, use um link do YouTube.' : 'Vídeos gravados ficam só neste aparelho. Links do YouTube aparecem em qualquer aparelho.'}</p>
    <div id="vid-prev">${videoHtml(ex, vUrl)}</div>
    <div class="row gap wrap">
      <label class="btn ghost file">🎥 Gravar<input type="file" accept="video/*" capture="environment" id="e-vid-cam" hidden /></label>
      <label class="btn ghost file">📁 Da galeria<input type="file" accept="video/*" id="e-vid" hidden /></label>
      ${ex.videoId || ex.videoUrl ? '<button class="btn ghost danger" data-act="rmVid">Remover vídeo</button>' : ''}
    </div>
    <label>…ou link do YouTube / URL do vídeo<input id="e-url" type="url" value="${esc(ex.videoUrl || '')}" placeholder="https://youtube.com/..." /></label>
    <div class="row gap">
      <button class="btn ghost" data-act="back">Voltar</button>
      <button class="btn primary grow" data-act="ok">${isNew ? 'Adicionar' : 'Salvar'}</button>
    </div>
  `);
  const read = () => {
    ex.name = $('#e-name', body).value.trim();
    ex.sets = Math.max(1, +$('#e-sets', body).value || 1);
    ex.reps = $('#e-reps', body).value.trim() || '10';
    ex.load = $('#e-load', body).value === '' ? '' : +$('#e-load', body).value;
    ex.rest = +$('#e-rest', body).value || 0;
    ex.notes = $('#e-notes', body).value.trim();
    ex.videoUrl = safeUrl($('#e-url', body).value);
  };
  body.onchange = async (e) => {
    if (e.target.id !== 'e-vid' && e.target.id !== 'e-vid-cam') return;
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 300 * 1024 * 1024) return toast('Vídeo muito grande (máx. 300 MB).');
    toast('Salvando vídeo...');
    read();
    const id = await addMedia(file);
    if (!id) { e.target.value = ''; return; }
    read(); // o que foi digitado enquanto gravava
    replaceMedia(ex.videoId);
    ex.videoId = id;
    editExercise(w, ex);
  };
  delegate(body, {
    rmVid: () => { if (mediaBusy()) return; read(); replaceMedia(ex.videoId); ex.videoId = null; ex.videoUrl = ''; editExercise(w, ex); },
    back: () => { if (!mediaBusy()) editWorkout(w); },
    ok: () => {
      if (mediaBusy()) return;
      read();
      if (!ex.name) return toast('Informe o nome do exercício.');
      const i = w.exercises.findIndex((e) => e.id === ex.id);
      if (i >= 0) w.exercises[i] = ex; else w.exercises.push(ex);
      editWorkout(w);
    },
  });
}

/* ----- montar treinos com IA ----- */
const LEVELS = {
  iniciante: { label: 'Iniciante — nunca treinei ou estou parado(a) há muito tempo', days: 3, minutes: 50 },
  intermediario: { label: 'Já treino — 6 meses ou mais de musculação', days: 4, minutes: 60 },
  atleta: { label: 'Atleta / avançado — treino há anos, alto volume', days: 5, minutes: 75 },
};
const PLACES = { academia: 'Academia completa', casa: 'Em casa (halteres/elásticos)', corpo: 'Só peso do corpo' };

async function aiWorkoutsSheet() {
  const p = await getProfile();
  const who = viewingOther() ? `o aluno ${p.name || ''}` : 'você';
  if (!LEVELS[p.level] || !GOALS[p.goal]) {
    toast(`Preencha no Perfil o nível de experiência e o objetivo de ${who} primeiro.`, 4000);
    return go('perfil');
  }
  const lv = LEVELS[p.level];
  const body = openSheet('✨ Montar treinos com IA', `
    <p class="small muted">A IA monta as fichas para ${esc(who)} com base no perfil:
      <b>${esc(lv.label.split(' — ')[0])}</b> · <b>${esc(GOALS[p.goal].label)}</b>${p.sex ? ' · ' + (p.sex === 'f' ? 'feminino' : 'masculino') : ''}${p.age ? ' · ' + esc(p.age) + ' anos' : ''}.
      Você revisa antes de salvar.</p>
    <div class="grid2">
      <label>Dias por semana<select id="g-days">${[2, 3, 4, 5, 6].map((d) => `<option ${d === lv.days ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
      <label>Tempo por treino<select id="g-min">${[30, 45, 60, 75, 90].map((m) => `<option value="${m}" ${Math.abs(m - lv.minutes) < 8 ? 'selected' : ''}>${m} min</option>`).join('')}</select></label>
    </div>
    <label>Onde vai treinar<select id="g-place">${Object.entries(PLACES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label>Lesões ou limitações <span class="muted">(opcional)</span><input id="g-limit" maxlength="400" placeholder="ex.: dor no joelho direito, hérnia lombar" /></label>
    <label>Preferências <span class="muted">(opcional)</span><input id="g-notes" maxlength="300" placeholder="ex.: foco em glúteos, gosto de treinar costas" /></label>
    <p id="g-status" class="hint" hidden></p>
    <button class="btn primary block" data-act="gen">✨ Gerar treinos</button>
    <div id="g-result"></div>
  `);
  let result = null;
  const renderResult = () => {
    $('#g-result', body).innerHTML = `
      <h3 class="section">Sugestão da IA</h3>
      <p class="note small">${esc(result.resumo)}</p>
      ${result.treinos.map((t) => `
        <section class="card inner">
          <h3>${esc(t.name)}</h3>
          <p class="muted small">${esc(t.day || '')} · ${t.exercises.length} ${t.exercises.length === 1 ? 'exercício' : 'exercícios'}</p>
          <ul class="plan">${t.exercises.map((e) => `<li><span>${esc(e.name)}<br><small class="muted">${esc(e.notes || '')}</small></span><b>${esc(e.sets)}×${esc(e.reps)}</b></li>`).join('')}</ul>
        </section>`).join('')}
      <label class="row gap check"><input type="checkbox" id="g-replace" /> Substituir os treinos atuais${viewingOther() ? ' do aluno' : ''}</label>
      <button class="btn primary block" data-act="save">💾 Salvar ${result.treinos.length} treinos</button>
      <button class="btn ghost block" data-act="gen">🔄 Gerar outra opção</button>
      <p class="muted small">Sugestão gerada por IA. Ajuste cargas e exercícios conforme a execução e, se houver dor ou condição médica, procure um profissional.</p>`;
  };
  delegate(body, {
    gen: async (d, btn) => {
      const status = $('#g-status', body);
      status.hidden = false;
      status.textContent = '✨ Montando os treinos... pode levar até 1 minuto.';
      body.querySelectorAll('[data-act=gen]').forEach((b) => (b.disabled = true));
      try {
        const { generateWorkouts } = await import('./ai.js');
        result = await generateWorkouts({
          level: p.level, goal: p.goal, sex: p.sex, age: p.age, weight: p.weight, height: p.height,
          days: +$('#g-days', body).value, minutes: +$('#g-min', body).value, place: $('#g-place', body).value,
          limitations: $('#g-limit', body).value.trim(), notes: $('#g-notes', body).value.trim(),
        });
        status.hidden = true;
        renderResult();
        $('#g-result', body).scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        status.textContent = '⚠️ ' + (err.message || 'Falha ao gerar os treinos.');
      } finally {
        body.querySelectorAll('[data-act=gen]').forEach((b) => (b.disabled = false));
      }
    },
    save: async (d, btn) => {
      if (!result) return;
      btn.disabled = true;
      const current = await db.all('workouts');
      if ($('#g-replace', body).checked) {
        if (!confirm(`Apagar os ${current.length} treinos atuais e salvar os novos?`)) { btn.disabled = false; return; }
        for (const w of current) {
          for (const e of w.exercises) if (e.videoId) await delBlob(e.videoId);
          await db.del('workouts', w.id);
        }
      }
      const base = $('#g-replace', body).checked ? 0 : current.length;
      for (const [i, t] of result.treinos.entries()) {
        await db.put('workouts', {
          id: uid(), name: t.name, day: t.day || '', order: base + i, aiGenerated: true, createdAt: Date.now(),
          exercises: t.exercises.map((e) => ({
            id: uid(), name: e.name, sets: e.sets, reps: e.reps, load: '', rest: e.rest,
            notes: e.notes || '', videoUrl: '', videoSearch: e.videoSearch || e.name,
          })),
        });
      }
      closeSheet();
      toast(`${result.treinos.length} treinos salvos! Ajuste as cargas no primeiro treino. 💪`, 4000);
      renderTreino();
    },
  });
}

function videoHtml(ex, localUrl) {
  if (localUrl) return `<video src="${localUrl}" controls playsinline preload="metadata" class="media"></video>`;
  const yt = youtubeId(ex.videoUrl);
  if (yt) return `<div class="media yt"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" allowfullscreen title="Vídeo do exercício"></iframe></div>`;
  if (safeUrl(ex.videoUrl)) return `<video src="${esc(safeUrl(ex.videoUrl))}" controls playsinline preload="metadata" class="media"></video>`;
  if (ex.videoSearch) return `<a class="btn ghost block" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(ex.videoSearch)}">🔎 Buscar a execução no YouTube</a>`;
  return '<p class="muted">Sem vídeo.</p>';
}

async function showVideo(ex) {
  const url = ex.videoId ? await blobUrl(ex.videoId) : null;
  openSheet(ex.name, `${videoHtml(ex, url)}${ex.notes ? `<p class="note">${esc(ex.notes)}</p>` : ''}`);
}

/* ----- execução do treino (tela cheia, salva continuamente) ----- */
// O treino em andamento fica gravado em kv 'activeSession'. O cronômetro é calculado a partir
// do horário de início, então continua certo mesmo se o celular fechar o app em segundo plano.
function lastEntryFor(sessions, ex) {
  for (const s of sessions) {
    const e = s.entries.find((en) => (en.exerciseId === ex.id || en.name === ex.name) && en.sets.some((st) => st.done));
    if (e) return { entry: e, date: s.date };
  }
  return null;
}

// "8-12" => todas as séries com 12; "15,12,10,8" => uma meta por série; "10" => 10 em todas.
function repsTargets(reps, sets) {
  const s = String(reps);
  const nums = s.match(/\d+/g)?.map(Number) || [10];
  if (/^\s*\d+\s*(-|–|a|até)\s*\d+\s*$/i.test(s)) return Array(sets).fill(Math.max(...nums));
  return Array.from({ length: sets }, (_, i) => nums[i] ?? nums.at(-1));
}

function suggestion(ex, last) {
  if (!last) return 'Primeira vez: escolha uma carga que permita completar as repetições com 1–2 de reserva.';
  const done = last.entry.sets.filter((s) => s.done);
  if (!done.length) return '';
  const targets = repsTargets(ex.reps, ex.sets);
  const maxKg = Math.max(...done.map((s) => +s.kg || 0));
  const allHit = last.entry.sets.length >= ex.sets && last.entry.sets.slice(0, ex.sets).every((s, i) => s.done && +s.reps >= targets[i]);
  if (allHit) return `✅ Você bateu todas as repetições. Suba a carga: ~${n1(maxKg + (maxKg >= 40 ? 2.5 : 1))} kg.`;
  return `Mantenha ${n1(maxKg)} kg e busque completar ${esc(ex.sets)}×${esc(ex.reps)}.`;
}

const getActive = () => db.get('kv', 'activeSession');
const saveActive = (S) => { S.lastActivityAt = Date.now(); return db.put('kv', S); };

// Duração real: se o treino ficou aberto muito tempo (esqueceu de finalizar),
// conta só até a última série/alteração registrada.
function sessionMinutes(S) {
  const end = Date.now() - S.startedAt > 3 * 3600000 && S.lastActivityAt ? S.lastActivityAt : Date.now();
  return Math.max(1, Math.round((end - S.startedAt) / 60000));
}

// Lembrete para finalizar: depois de X minutos de treino aberto (Perfil), avisa e repete a cada 1 h.
// Evita ler o banco a cada minuto quando não há treino aberto (cada leitura custa no Firestore).
let activeKnown = false;
async function checkWorkoutReminder() {
  if (!me || dataOwner() !== me.uid || !activeKnown) return;
  const active = await getActive();
  if (!active) { activeKnown = false; return; }
  const S = currentS && currentS.sessionId === active.sessionId ? currentS : active;
  const limit = +me.remindMin || 90;
  const elapsedMin = (Date.now() - S.startedAt) / 60000;
  const sinceLast = S.remindedAt ? (Date.now() - S.remindedAt) / 60000 : Infinity;
  if (elapsedMin < limit || sinceLast < 60) return;
  S.remindedAt = Date.now();
  await db.put('kv', S);
  const msg = `${S.workoutName} está aberto há ${fmtElapsed(Date.now() - S.startedAt)}. Toque para finalizar.`;
  notify('⏰ Não esqueça de finalizar o treino', msg, 'lembrete');
  if (document.visibilityState === 'visible') toast('⏰ Não esqueça de finalizar o treino!', 4000);
}
setInterval(checkWorkoutReminder, 60000);

async function startSession(w) {
  if (!w.exercises.length) return toast('Adicione exercícios a este treino primeiro.');
  const active = await getActive();
  if (active) {
    if (!confirm(`Já existe um treino em andamento (${active.workoutName}). Descartar e começar este?`)) return go('sessao');
  }
  const sessions = (await db.all('sessions')).sort((a, b) => b.startedAt - a.startedAt);
  const S = {
    id: 'activeSession', sessionId: uid(), workoutId: w.id, workoutName: w.name, date: dateKey(), startedAt: Date.now(),
    restEndsAt: null, open: 0,
    exercises: structuredClone(w.exercises),
    lasts: {},
    entries: w.exercises.map((ex) => {
      const last = lastEntryFor(sessions, ex);
      const targets = repsTargets(ex.reps, ex.sets);
      return {
        exerciseId: ex.id, name: ex.name,
        sets: targets.map((target, i) => {
          const prev = last?.entry.sets[i] || last?.entry.sets.at(-1);
          return { reps: target, kg: prev?.kg ?? ex.load ?? '', done: false };
        }),
      };
    }),
  };
  for (const ex of w.exercises) S.lasts[ex.id] = lastEntryFor(sessions, ex);
  await saveActive(S);
  if (dataOwner() === me?.uid) activeKnown = true;
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  go('sessao');
}

const fmtElapsed = (ms) => {
  const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s` : `${m}m ${String(s).padStart(2, '0')}s`;
};
const fmtClock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

let ticker = null;
let wakeLock = null;

async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      await wakeLock.release(); wakeLock = null;
    }
  } catch { /* sem suporte ou bateria fraca: segue sem manter a tela acesa */ }
}

async function notify(title, body, tag) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, tag, icon: 'icon.svg', badge: 'icon.svg', renotify: true, silent: tag === 'treino' });
  } catch { /* ignora */ }
}
async function clearNotify(tag) {
  try { const reg = await navigator.serviceWorker?.getRegistration(); (await reg?.getNotifications({ tag }))?.forEach((n) => n.close()); } catch { /* ignora */ }
}

function leaveSession() {
  clearInterval(ticker); ticker = null;
  keepAwake(false);
}

// Ao sair do app (trocar de app/bloquear tela) com treino ativo: avisa com notificação.
// Ao voltar: reativa a tela acesa e atualiza o cronômetro na hora.
document.addEventListener('visibilitychange', async () => {
  if (!me || dataOwner() !== me.uid || !activeKnown) return;
  const S = await getActive();
  if (!S) return;
  if (document.visibilityState === 'visible') {
    clearNotify('treino');
    checkWorkoutReminder();
    if (tab === 'sessao') { keepAwake(true); ticker && tickSession(); }
  } else {
    notify('⏱ Treino em andamento', `${S.workoutName} — ${fmtElapsed(Date.now() - S.startedAt)}. Toque para voltar.`, 'treino');
  }
});

let currentS = null;
async function tickSession() {
  const S = currentS;
  const clock = $('#s-clock');
  if (!S || !clock) return leaveSession();
  clock.textContent = fmtElapsed(Date.now() - S.startedAt);
  const rest = $('#s-rest');
  if (S.restEndsAt) {
    const left = Math.ceil((S.restEndsAt - Date.now()) / 1000);
    if (left > 0) {
      rest.hidden = false;
      $('#s-rest-time').textContent = fmtClock(left);
    } else {
      S.restEndsAt = null; rest.hidden = true;
      await saveActive(S);
      navigator.vibrate?.([250, 120, 250]);
      toast('🔔 Descanso concluído! Próxima série.', 3000);
      if (document.visibilityState !== 'visible') notify('🔔 Descanso concluído', 'Hora da próxima série 💪', 'descanso');
    }
  } else rest.hidden = true;
}

function exThumb(ex, url) {
  const yt = youtubeId(ex.videoUrl);
  if (url) return `<video src="${url}#t=0.5" muted playsinline preload="metadata"></video><span class="play">▶</span>`;
  if (yt) return `<img src="https://i.ytimg.com/vi/${yt}/mqdefault.jpg" alt="" loading="lazy" /><span class="play">▶</span>`;
  if (safeUrl(ex.videoUrl)) return `<video src="${esc(safeUrl(ex.videoUrl))}#t=0.5" muted playsinline preload="metadata"></video><span class="play">▶</span>`;
  return `<span class="no-vid">${icon('treino')}</span>`;
}

async function renderSessao(tk = navToken) {
  const S = await getActive();
  if (!S) return go('treino');
  currentS = S;
  const urls = {};
  for (const ex of S.exercises) urls[ex.id] = ex.videoId ? await blobUrl(ex.videoId) : null;
  const exDone = (i) => S.entries[i].sets.every((s) => s.done);
  const doneCount = () => S.entries.filter((_, i) => exDone(i)).length;

  if (isStale(tk)) return;
  view.innerHTML = `
    <div class="s-head">
      <button class="s-back" data-act="back">‹ Voltar</button>
      <b class="s-title">${esc(S.workoutName)}</b>
      <button class="s-finish" data-act="finish">Finalizar</button>
    </div>
    <div class="s-timer">
      <div class="s-clock-box">⏱ <span id="s-clock">${fmtElapsed(Date.now() - S.startedAt)}</span></div>
      <div class="s-progress"><span id="s-count">${doneCount()}</span>/${S.exercises.length} exercícios</div>
    </div>
    <div id="s-rest" class="s-rest" hidden>
      <span>Descanso <b id="s-rest-time">0:00</b></span>
      <div class="row gap">
        <button class="chip" data-act="addRest">+15s</button>
        <button class="chip" data-act="skipRest">Pular</button>
      </div>
    </div>
    <ul class="s-list">
      ${S.exercises.map((ex, i) => {
        const last = S.lasts[ex.id];
        const tip = suggestion(ex, last);
        return `
        <li class="s-item${exDone(i) ? ' done' : ''}${S.open === i ? ' open' : ''}" data-i="${i}">
          <button class="s-check" data-act="checkAll" data-i="${i}" aria-label="Marcar ${esc(ex.name)} como feito">✓</button>
          <div class="s-info" data-act="toggle" data-i="${i}">
            <b>${esc(ex.name)}</b>
            <small>Séries: ${esc(ex.sets)} · Reps: ${esc(ex.reps)}</small>
            <small>Carga: ${ex.load !== '' && ex.load != null ? n1(ex.load) + ' kg' : '—'} · Descanso: ${Number(ex.rest) || 0}s</small>
          </div>
          <button class="s-thumb" data-act="video" data-i="${i}" aria-label="Ver vídeo de ${esc(ex.name)}">${exThumb(ex, urls[ex.id])}</button>
          <div class="s-body">
            ${last ? `<p class="muted small">Último (${fmtDate(last.date)}): ${last.entry.sets.filter((s) => s.done).map((s) => `${esc(s.reps)}×${n1(+s.kg || 0)}kg`).join(', ')}</p>` : ''}
            ${tip ? `<p class="hint">${tip}</p>` : ''}
            ${ex.notes ? `<p class="note small">📝 ${esc(ex.notes)}</p>` : ''}
            <table class="sets">
              <thead><tr><th>Série</th><th>Reps</th><th>Kg</th><th>✓</th></tr></thead>
              <tbody>
              ${S.entries[i].sets.map((s, si) => `
                <tr>
                  <td>${si + 1}</td>
                  <td><input type="number" inputmode="numeric" data-ei="${i}" data-si="${si}" data-f="reps" value="${esc(s.reps)}" /></td>
                  <td><input type="number" inputmode="decimal" step="0.5" data-ei="${i}" data-si="${si}" data-f="kg" value="${esc(s.kg)}" /></td>
                  <td><input type="checkbox" data-ei="${i}" data-si="${si}" data-f="done" ${s.done ? 'checked' : ''} /></td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </li>`;
      }).join('')}
    </ul>
    <button class="btn primary block" data-act="finish">Finalizar treino</button>
    <button class="btn ghost danger block" data-act="cancel">Cancelar treino</button>
  `;

  const refreshItem = (i) => {
    const li = view.querySelector(`.s-item[data-i="${i}"]`);
    li.classList.toggle('done', exDone(i));
    li.querySelectorAll('input[data-f="done"]').forEach((cb, si) => (cb.checked = S.entries[i].sets[si].done));
    $('#s-count').textContent = doneCount();
  };
  const openItem = (i) => {
    S.open = i;
    view.querySelectorAll('.s-item').forEach((li) => li.classList.toggle('open', +li.dataset.i === i));
    view.querySelector(`.s-item[data-i="${i}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const nextOpen = (i) => {
    const n = S.entries.findIndex((_, j) => j > i && !exDone(j));
    const any = n >= 0 ? n : S.entries.findIndex((_, j) => !exDone(j));
    if (any >= 0) openItem(any); else { S.open = -1; openItem(-1); }
  };

  view.onchange = async (e) => {
    const t = e.target;
    if (!t.dataset.f) return;
    const i = +t.dataset.ei;
    const set = S.entries[i].sets[+t.dataset.si];
    if (t.dataset.f === 'done') {
      set.done = t.checked;
      const rest = +S.exercises[i].rest || 0;
      if (t.checked && rest > 0) { S.restEndsAt = Date.now() + rest * 1000; tickSession(); }
      refreshItem(i);
      if (t.checked && exDone(i)) nextOpen(i);
    } else set[t.dataset.f] = t.value === '' ? '' : +t.value;
    await saveActive(S);
  };

  delegate(view, {
    back: () => go('inicio'),
    toggle: (d) => { const i = +d.i; S.open = S.open === i ? -1 : i; view.querySelectorAll('.s-item').forEach((li) => li.classList.toggle('open', +li.dataset.i === S.open)); saveActive(S); },
    checkAll: async (d) => {
      const i = +d.i;
      const all = exDone(i);
      S.entries[i].sets.forEach((s) => (s.done = !all));
      refreshItem(i);
      if (!all) nextOpen(i);
      await saveActive(S);
    },
    video: (d) => showVideo(S.exercises[+d.i]),
    skipRest: async () => { S.restEndsAt = null; tickSession(); await saveActive(S); },
    addRest: async () => { if (S.restEndsAt) S.restEndsAt += 15000; tickSession(); await saveActive(S); },
    cancel: async () => {
      if (!confirm('Cancelar este treino? O que foi registrado nele será descartado.')) return;
      await db.del('kv', 'activeSession'); currentS = null; clearNotify('treino');
      if (dataOwner() === me?.uid) activeKnown = false;
      toast('Treino cancelado.'); go('treino');
    },
    finish: async () => {
      const doneSets = S.entries.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0);
      if (!doneSets && !confirm('Nenhuma série marcada como feita. Salvar mesmo assim?')) return;
      const session = {
        id: S.sessionId, workoutId: S.workoutId, workoutName: S.workoutName, date: S.date, startedAt: S.startedAt,
        durationMin: sessionMinutes(S), entries: S.entries,
      };
      await db.put('sessions', session);
      const fresh = await db.get('workouts', S.workoutId); // atualiza a carga de referência da ficha
      if (fresh) {
        for (const e of session.entries) {
          const ex = fresh.exercises.find((x) => x.id === e.exerciseId);
          const kgs = e.sets.filter((s) => s.done && s.kg !== '').map((s) => +s.kg);
          if (ex && kgs.length) ex.load = Math.max(...kgs);
        }
        await db.put('workouts', fresh);
      }
      await db.del('kv', 'activeSession'); currentS = null; clearNotify('treino');
      if (dataOwner() === me?.uid) activeKnown = false;
      clearNotify('lembrete');
      toast(`Treino salvo! ${session.durationMin} min · ${doneSets} séries · ${n1(sessionVolume(session))} kg 💪`, 4000);
      go('treino');
    },
  });

  clearInterval(ticker);
  ticker = setInterval(tickSession, 1000);
  tickSession();
  keepAwake(true);
  if (S.open >= 0) setTimeout(() => view.querySelector(`.s-item[data-i="${S.open}"]`)?.scrollIntoView({ block: 'center' }), 50);
}

/* =========================================================
   DIETA
   ========================================================= */
let dietDate = dateKey();
const openPlan = new Set(); // refeições do plano sugerido abertas pelo usuário

async function renderDieta(tk = navToken) {
  const profile = await getProfile();
  const targets = calcTargets(profile);
  if (!targets) {
    if (isStale(tk)) return;
    view.innerHTML = `<p class="empty">Para calcular sua dieta, preencha seus dados e objetivo no Perfil.</p>
      <button class="btn primary block" data-act="perfil">Ir para o Perfil</button>`;
    delegate(view, { perfil: () => go('perfil') });
    return;
  }
  const [allMeals, waterDoc, variantsDoc] = await Promise.all([
    db.all('meals'), db.get('kv', 'water-' + dietDate), db.get('kv', 'planVariants'),
  ]);
  const meals = allMeals.filter((m) => m.date === dietDate).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const total = sumItems(meals.flatMap((m) => m.items));
  const water = Number(waterDoc?.ml) || 0;
  const variants = variantsDoc || { id: 'planVariants' };
  const plan = buildPlan(targets, dietDate, variants[dietDate] || 0);
  const thumbs = {};
  for (const m of meals) if (m.photoId) thumbs[m.id] = await blobUrl(m.photoId);

  const meter = (label, val, goal, unit) => {
    const pct = Math.min(100, (val / goal) * 100 || 0);
    const over = val > goal * 1.1;
    return `<div class="meter">
      <div class="row between small"><span>${label}</span><span>${n1(val)} / ${n1(goal)} ${unit}${over ? ' ⚠️' : ''}</span></div>
      <div class="bar-track"><div class="bar-fill${over ? ' over' : ''}" style="width:${pct}%"></div></div>
    </div>`;
  };

  const isToday = dietDate === dateKey();
  const st = kcalStatus(total.kcal, targets.kcal);
  const dayStatus = st.key === 'ok' ? `<p class="check ok">✅ Meta de calorias batida ${isToday ? 'hoje' : 'neste dia'}.</p>`
    : st.key === 'over' ? `<p class="check warn">⚠️ ${st.diff} kcal acima da meta.</p>`
    : isToday ? (meals.length ? `<p class="check under">⏳ Faltam <b>${-st.diff} kcal</b> para bater a meta de hoje.</p>` : '')
    : `<p class="check under">❌ Meta não batida: ${meals.length ? `faltaram <b>${-st.diff} kcal</b>` : 'nenhuma refeição registrada'} neste dia.</p>`;

  if (isStale(tk)) return;
  view.innerHTML = `
    <div class="datebar">
      <button class="icon-btn" data-act="prev" aria-label="Dia anterior">‹</button>
      <b>${dietDate === dateKey() ? 'Hoje' : fmtDateLong(dietDate)}</b>
      <button class="icon-btn" data-act="next" aria-label="Próximo dia" ${dietDate >= dateKey() ? 'disabled' : ''}>›</button>
    </div>
    <section class="card">
      <div class="kcal-head">
        <div><span class="big">${Math.round(total.kcal)}</span><span class="muted"> / ${targets.kcal} kcal</span></div>
        <span class="muted small">${GOALS[profile.goal].label}</span>
      </div>
      ${dayStatus}
      ${meter('Calorias', total.kcal, targets.kcal, 'kcal')}
      ${meter('Proteína', total.p, targets.protein, 'g')}
      ${meter('Carboidrato', total.c, targets.carbs, 'g')}
      ${meter('Gordura', total.f, targets.fat, 'g')}
      <div class="row between water">
        <span>💧 Água: <b>${n1(water / 1000)}</b> / ${n1(targets.water)} L</span>
        <div class="row gap"><button class="chip" data-act="water" data-ml="-250">−250ml</button><button class="chip" data-act="water" data-ml="250">+250ml</button></div>
      </div>
    </section>

    <button class="btn primary block" data-act="addMeal">📷 Registrar refeição</button>

    <h2 class="section">Refeições registradas</h2>
    ${meals.length ? '' : '<p class="muted">Nada registrado neste dia.</p>'}
    ${meals.map((m) => { const t = sumItems(m.items); return `
      <section class="card meal">
        ${thumbs[m.id] ? `<img src="${thumbs[m.id]}" alt="Foto da refeição" class="thumb" />` : ''}
        <div class="grow">
          <div class="row between"><b>${esc(SLOTS[m.slot]?.label || 'Outra')}</b><span class="muted small">${esc(m.time)}</span></div>
          <p class="small">${esc(m.items.map((i) => i.name).join(', ') || m.note || '—')}</p>
          <p class="small muted">${Math.round(t.kcal)} kcal · P ${n1(t.p)} · C ${n1(t.c)} · G ${n1(t.f)}${+m.scaleTotal ? ` · ⚖️ ${Math.round(+m.scaleTotal)} g` : ''}</p>
          <div class="row gap"><button class="chip" data-act="editMeal" data-id="${m.id}">Editar</button><button class="chip danger" data-act="delMeal" data-id="${m.id}">Excluir</button></div>
        </div>
      </section>`; }).join('')}

    <div class="row between"><h2 class="section">Plano sugerido</h2><button class="chip" data-act="vary">🔄 Outras opções</button></div>
    <p class="muted small">Calculado para ${targets.kcal} kcal · P ${targets.protein}g · C ${targets.carbs}g · G ${targets.fat}g. Pesos dos alimentos já prontos (cozidos). Toque numa refeição para ver as opções.</p>
    ${plan.map((p) => `
      <details class="card plan-card" data-slot="${p.slot}" ${openPlan.has(p.slot) ? 'open' : ''}>
        <summary><h3>${p.label}</h3><span class="muted small">${Math.round(p.total.kcal)} kcal</span><span class="chev" aria-hidden="true">▾</span></summary>
        <ul class="plan">${p.items.map((i) => `<li><span>${esc(i.name)}</span><b>${esc(i.grams)} g</b></li>`).join('')}</ul>
        <p class="small muted">P ${n1(p.total.p)}g · C ${n1(p.total.c)}g · G ${n1(p.total.f)}g</p>
        <button class="chip" data-act="logPlan" data-slot="${p.slot}">✓ Comi isso</button>
      </details>`).join('')}
  `;

  for (const d of view.querySelectorAll('details.plan-card')) {
    d.addEventListener('toggle', () => { if (d.open) openPlan.add(d.dataset.slot); else openPlan.delete(d.dataset.slot); });
  }
  delegate(view, {
    prev: () => { dietDate = addDays(dietDate, -1); renderDieta(); },
    next: () => { if (dietDate < dateKey()) { dietDate = addDays(dietDate, 1); renderDieta(); } },
    water: async (d) => { await db.put('kv', { id: 'water-' + dietDate, ml: Math.max(0, water + +d.ml) }); renderDieta(); },
    addMeal: () => editMeal({ id: uid(), date: dietDate, slot: guessSlot(), time: nowTime(), items: [], note: '', photoId: null }, profile),
    editMeal: async (d) => editMeal(structuredClone(await db.get('meals', d.id)), profile),
    delMeal: async (d) => {
      if (!confirm('Excluir esta refeição?')) return;
      const m = await db.get('meals', d.id);
      if (m.photoId) await delBlob(m.photoId);
      await db.del('meals', d.id); renderDieta();
    },
    vary: async () => { variants[dietDate] = (variants[dietDate] || 0) + 1; await db.put('kv', variants); renderDieta(); },
    logPlan: async (d) => {
      const p = plan.find((x) => x.slot === d.slot);
      const desc = p.items.map((i) => `${i.name} ${i.grams} g`).join('\n');
      editMeal({ id: uid(), date: dietDate, slot: p.slot, time: nowTime(), items: p.items.map((i) => ({ ...i, fromDesc: true })), desc, calcDesc: desc, scaleTotal: null, note: '', photoId: null }, profile);
    },
  });
}

function guessSlot() {
  const h = new Date().getHours();
  return h < 10 ? 'cafe' : h < 15 ? 'almoco' : h < 18 ? 'lanche' : 'jantar';
}

async function editMeal(m, profile, msg = '') {
  const photo = m.photoId ? await blobUrl(m.photoId) : null;
  m.desc ??= '';
  const t = sumItems(m.items);
  const itemsG = m.items.reduce((a, i) => a + (+i.grams || 0), 0);
  const scale = +m.scaleTotal || 0;
  const gap = scale ? scale - itemsG : 0;
  const tol = Math.max(10, scale * 0.05);
  const scaleCheck = !scale || !m.items.length ? ''
    : Math.abs(gap) <= tol
      ? `<p class="check ok">✅ Alimentos somam ${Math.round(itemsG)} g — confere com a balança (${scale} g).</p>`
      : gap > 0
        ? `<p class="check warn">⚠️ Alimentos somam ${Math.round(itemsG)} g, mas a balança marca ${scale} g: faltam <b>${Math.round(gap)} g</b> sem descrição.</p>`
        : `<p class="check warn">⚠️ Alimentos somam ${Math.round(itemsG)} g, <b>${Math.round(-gap)} g a mais</b> que a balança (${scale} g). Confira os gramas.</p>`;
  const stale = m.items.some((i) => i.fromDesc) && m.desc.trim() !== (m.calcDesc || '').trim();

  // Linhas que o app não conseguiu calcular sozinho: a pessoa escolhe o alimento e/ou informa os gramas.
  const pending = stale ? [] : m.pending || [];
  const pendingHtml = !pending.length ? '' : `
    <section class="card inner">
      <h3>Falta completar (${pending.length})</h3>
      ${pending.map((x, k) => `<div class="pend">
        <b>${esc(x.text)}</b>
        <p class="muted small">${x.missing === 'food' ? 'Não achei este alimento na tabela. Escolha um parecido ou use o rótulo, mais abaixo.' : 'Quantos gramas?'}</p>
        ${x.missing === 'food' ? `<div class="row gap wrap">${suggestFoods(x.text).map((f) => `<button class="chip" data-act="pickFood" data-k="${k}" data-n="${esc(f.name)}">${esc(f.name)}</button>`).join('')}</div>` : ''}
        <div class="add-food">
          <input id="pd-f${k}" list="foods-dl" aria-label="Alimento" placeholder="Buscar alimento..." value="${esc(x.food || '')}" />
          <input id="pd-g${k}" type="text" inputmode="decimal" aria-label="Gramas" placeholder="g" value="${esc(x.grams || '')}" />
          <button class="btn ghost" data-act="usePending" data-k="${k}" aria-label="Usar ${esc(x.text)}">✓</button>
        </div>
      </div>`).join('')}
      <button class="btn ai block" data-act="calcAI">✨ Calcular estes com IA (opcional)</button>
    </section>`;

  const body = openSheet('Refeição', `
    <div class="grid2">
      <label>Refeição<select id="m-slot">
        ${Object.entries(SLOTS).map(([k, s]) => `<option value="${k}" ${m.slot === k ? 'selected' : ''}>${s.label}</option>`).join('')}
        <option value="outra" ${m.slot === 'outra' ? 'selected' : ''}>Outra</option>
      </select></label>
      <label>Horário<input id="m-time" type="time" value="${esc(m.time)}" /></label>
    </div>

    <h3 class="section">1. Foto da balança</h3>
    <p class="muted small">Coloque o prato na balança, aperte <b>TARA</b> (zerar) e sirva: o visor mostra só o peso da comida. Tire a foto com o visor aparecendo.</p>
    ${photo ? `<img src="${photo}" class="media" alt="Foto da balança com a refeição" />` : ''}
    <div class="row gap wrap">
      <label class="btn ghost file">📷 ${photo ? 'Trocar foto' : 'Tirar foto'}<input type="file" accept="image/*" capture="environment" id="m-cam" hidden /></label>
      <label class="btn ghost file">🖼 Galeria<input type="file" accept="image/*" id="m-gal" hidden /></label>
    </div>
    <label>Peso total na balança (g)
      <input id="m-total" type="text" inputmode="decimal" value="${scale || ''}" placeholder="${photo ? 'digite o número do visor' : 'ex.: 450'}" /></label>
    ${photo && !scale ? '<button class="chip" data-act="readScale">✨ Ler o visor com IA (opcional)</button>' : ''}

    <h3 class="section">2. Quanto tem de cada alimento?</h3>
    <label>Um alimento por linha, em gramas ou medida caseira
      <textarea id="m-desc" rows="4" placeholder="Arroz branco 150 g&#10;1 concha de feijão&#10;2 ovos&#10;1 colher de sopa de azeite&#10;200 ml de leite">${esc(m.desc)}</textarea></label>
    <button class="btn primary block" data-act="calc">🧮 Calcular calorias</button>
    <p id="ai-status" class="hint" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
    ${stale ? '<p class="check warn">✏️ A descrição mudou — toque em <b>Calcular calorias</b> de novo.</p>' : ''}

    ${pendingHtml}
    <h3 class="section">3. Resultado</h3>
    ${m.items.length ? '' : '<p class="muted small">Descreva os alimentos acima e toque em Calcular. O cálculo é feito no próprio app, sem internet.</p>'}
    <ul class="items">
      ${m.items.map((i, idx) => `
        <li>
          <div class="grow"><b>${esc(i.name)}</b><br><small class="muted">${i.measure ? `≈ ${esc(i.measure)} · ` : ''}${Math.round(+i.kcal || 0)} kcal · P ${n1(+i.p || 0)} · C ${n1(+i.c || 0)} · G ${n1(+i.f || 0)}</small></div>
          <input type="number" inputmode="numeric" class="grams" data-idx="${idx}" value="${esc(i.grams)}" aria-label="Gramas" /><span class="small">g</span>
          <button class="icon-btn" data-act="rm" data-idx="${idx}" aria-label="Remover">✕</button>
        </li>`).join('')}
    </ul>
    <p class="total"><b>Total:</b> ${Math.round(t.kcal)} kcal · P ${n1(t.p)}g · C ${n1(t.c)}g · G ${n1(t.f)}g</p>
    ${scaleCheck}

    <details class="manual">
      <summary>Adicionar da tabela ou do rótulo da embalagem</summary>
      <div class="add-food">
        <input id="f-q" list="foods-dl" placeholder="Buscar alimento da tabela..." />
        <input id="f-g" type="number" inputmode="numeric" placeholder="g" value="100" />
        <button class="btn ghost" data-act="addFood">+</button>
      </div>
      <datalist id="foods-dl">${FOODS.map((f) => `<option value="${esc(f.name)}">`).join('')}</datalist>
      <label>Nome<input id="x-name" /></label>
      <div class="grid3">
        <label>Gramas<input id="x-g" type="number" inputmode="decimal" /></label>
        <label>Kcal<input id="x-k" type="number" inputmode="decimal" /></label>
        <label>Proteína<input id="x-p" type="number" inputmode="decimal" /></label>
        <label>Carbo<input id="x-c" type="number" inputmode="decimal" /></label>
        <label>Gordura<input id="x-f" type="number" inputmode="decimal" /></label>
      </div>
      <button class="btn ghost block" data-act="addManual">Adicionar item do rótulo</button>
    </details>
    <label>Observação<input id="m-note" value="${esc(m.note)}" /></label>
    <button class="btn primary block" data-act="save">Salvar refeição</button>
  `);

  const read = () => {
    m.slot = $('#m-slot', body).value;
    m.time = $('#m-time', body).value || nowTime();
    m.note = $('#m-note', body).value.trim();
    m.desc = $('#m-desc', body).value;
    const tot = parseNum($('#m-total', body).value);
    m.scaleTotal = tot > 0 && tot < 20000 ? Math.round(tot) : null;
  };

  body.onchange = async (e) => {
    const el = e.target;
    if (el.id === 'm-cam' || el.id === 'm-gal') {
      const file = el.files[0];
      if (!file) return;
      read();
      try {
        const blob = await compressImage(file);
        const id = await addMedia(blob);
        if (!id) { el.value = ''; return; }
        read();
        replaceMedia(m.photoId);
        m.photoId = id;
      } catch {
        toast('Não consegui abrir esta imagem.');
      }
      editMeal(m, profile);
    } else if (el.classList.contains('grams')) {
      read();
      const it = m.items[+el.dataset.idx];
      const g = +el.value;
      if (g > 0 && it.grams > 0) {
        const k = g / it.grams;
        delete it.measure; delete it.rest;
        Object.assign(it, { grams: g, kcal: Math.round(it.kcal * k), p: r1(it.p * k), c: r1(it.c * k), f: r1(it.f * k) });
      }
      editMeal(m, profile);
    } else if (el.id === 'm-total') {
      read(); editMeal(m, profile);
    }
  };

  // Troca a linha incompleta por "Alimento 120 g" na descrição e recalcula.
  const usePending = (k) => {
    const f = food($('#pd-f' + k, body).value.trim());
    const g = parseNum($('#pd-g' + k, body).value);
    if (!f) return toast('Escolha um alimento da lista.');
    if (!(g > 0 && g <= 5000)) return toast('Informe os gramas.');
    read();
    const lines = parseFoodLines(m.desc).map((l) => l.text);
    const at = lines[pending[k].i] === pending[k].text ? pending[k].i : lines.indexOf(pending[k].text);
    if (at < 0) return toast('A lista mudou. Toque em Calcular de novo.');
    lines[at] = `${f.name} ${fmtNumIn(Math.round(g))} g`;
    m.desc = lines.join('\n');
    calcMeal();
  };

  // Calcula tudo no aparelho. A IA só é chamada quando a pessoa toca num botão de IA (ai: linhas que faltaram; scale: visor da balança).
  const calcMeal = async ({ ai = false, scale: readDisplay = false } = {}, btn = null) => {
    const lines = parseFoodLines(m.desc);
    if (!lines.length && !readDisplay) return toast('Escreva os alimentos, um por linha.');
    const extra = m.items.filter((i) => !i.fromDesc); // itens da tabela/rótulo continuam
    const gramsOf = (arr) => arr.reduce((a, i) => a + (+i.grams || 0), 0);
    // Linha que não mudou mantém o item: preserva gramas corrigidos à mão e não paga a IA de novo.
    const before = m.items.filter((i) => i.fromDesc && i.src && !i.rest);
    const slots = lines.map((l) => {
      const old = before.findIndex((i) => i.src === l.text);
      if (old >= 0) return before.splice(old, 1)[0];
      const r = resolveLine(l);
      if (!r.missing) return { ...itemFromFood(r.food, r.grams), fromDesc: true, src: l.text, ...(r.measure ? { measure: r.measure } : {}) };
      return null;
    });
    const missing = () => lines.map((l, i) => ({ l, i })).filter((x) => !slots[x.i]).map(({ l, i }) => {
      const r = resolveLine(l);
      return { i, text: l.text, missing: r.missing, food: r.food?.name || '', grams: r.grams || '' };
    });
    // Uma linha sem gramas + peso da balança conhecido: ela fica com o que sobra.
    const fillRest = () => {
      const miss = missing();
      const rest = Math.round((m.scaleTotal || 0) - gramsOf(extra) - gramsOf(slots.filter(Boolean)));
      if (miss.length === 1 && miss[0].food && !miss[0].grams && rest > 0) slots[miss[0].i] = { ...itemFromFood(food(miss[0].food), rest), fromDesc: true, src: miss[0].text, rest: true };
    };
    fillRest();

    let note = '';
    const ask = ai ? missing() : [];
    if (ask.length || readDisplay) {
      const status = $('#ai-status', body);
      status.hidden = false; status.textContent = '✨ Consultando a IA... isso pode levar alguns segundos.';
      if (btn) btn.disabled = true;
      try {
        const photoBlob = m.photoId ? await getBlob(m.photoId) : null;
        const image = photoBlob && (readDisplay || !m.scaleTotal) ? await blobToBase64(await compressImage(photoBlob, 1024, 0.85)) : null;
        const { analyzeMeal } = await import('./ai.js');
        const r = await analyzeMeal({ image, foods: ask.map((x) => x.text), total: m.scaleTotal || 0, known: gramsOf(extra) + gramsOf(slots.filter(Boolean)) });
        if (!m.scaleTotal && r.pesoBalanca > 0) { m.scaleTotal = r.pesoBalanca; note = `⚖️ A IA leu ${r.pesoBalanca} g na balança.`; } else if (readDisplay) note = '⚠️ Não consegui ler o visor da balança. Digite o peso total.';
        if (ask.length) {
          if ((r.itens || []).length === ask.length) {
            ask.forEach((x, k) => { slots[x.i] = { ...r.itens[k], fromDesc: true, ai: true, src: x.text }; });
            note += (note ? ' ' : '') + '✨ Itens calculados pela IA: confira os gramas.';
          } else note += (note ? ' ' : '') + '⚠️ A IA não respondeu todos os itens. Complete abaixo.';
        }
        fillRest();
      } catch (err) { note = `⚠️ ${err.message || 'Falha na IA.'}`; }
    }
    m.items = [...slots.filter(Boolean), ...extra];
    m.pending = missing();
    m.calcDesc = m.desc;
    if (!note && m.items.some((i) => i.measure)) note = 'Medidas caseiras são médias (≈). Se pesou o alimento, corrija os gramas abaixo.';
    editMeal(m, profile, note);
  };

  delegate(body, {
    rm: (d) => {
      read();
      const [it] = m.items.splice(+d.idx, 1);
      // Tira também a linha da descrição, para o item não voltar no próximo cálculo.
      if (it?.src && m.desc.trim() === (m.calcDesc || '').trim()) {
        const lines = parseFoodLines(m.desc).map((l) => l.text);
        const at = lines.indexOf(it.src);
        if (at >= 0) {
          lines.splice(at, 1);
          m.desc = m.calcDesc = lines.join('\n');
          (m.pending || []).forEach((x) => { if (x.i > at) x.i--; });
        }
      }
      editMeal(m, profile);
    },
    addFood: () => {
      const f = food($('#f-q', body).value);
      const g = +$('#f-g', body).value;
      if (!f) return toast('Escolha um alimento da lista.');
      if (!(g > 0)) return toast('Informe os gramas.');
      read(); m.items.push(itemFromFood(f, g)); editMeal(m, profile);
    },
    addManual: () => {
      const v = (id) => +$(id, body).value || 0;
      const name = $('#x-name', body).value.trim();
      if (!name) return toast('Informe o nome do item.');
      read();
      m.items.push({ name, grams: v('#x-g'), kcal: v('#x-k'), p: v('#x-p'), c: v('#x-c'), f: v('#x-f') });
      editMeal(m, profile);
    },
    calc: () => { read(); calcMeal(); },
    calcAI: (d, btn) => { read(); calcMeal({ ai: true }, btn); },
    readScale: (d, btn) => { read(); calcMeal({ scale: true }, btn); },
    pickFood: (d) => { $('#pd-f' + d.k, body).value = d.n; const g = $('#pd-g' + d.k, body); if (g.value) usePending(+d.k); else { g.focus(); toast('Agora informe os gramas.'); } },
    usePending: (d) => usePending(+d.k),
    save: async () => {
      if (mediaBusy()) return;
      read();
      if (m.desc.trim() && m.desc.trim() !== (m.calcDesc || '').trim()) return toast('Toque em "Calcular calorias" antes de salvar.');
      if (!m.items.length) return toast(pending.length ? 'Complete os alimentos que faltam.' : 'Descreva os alimentos e toque em Calcular.');
      if (pending.length && !confirm(`Não calculado: ${pending.map((x) => x.text).join(', ')}. Salvar mesmo assim, sem contar?`)) return;
      const { pending: _, ...meal } = m;
      await db.put('meals', meal);
      await commitMedia([meal.photoId]);
      closeSheet(); toast('Refeição salva!'); renderDieta();
    },
  });
}
const r1 = (n) => Math.round(n * 10) / 10;

/* =========================================================
   PROGRESSO
   ========================================================= */
let progExercise = null;

async function renderProgresso(tk = navToken) {
  const profile = await getProfile();
  const targets = calcTargets(profile);
  const [allWeights, allSessions, meals] = await Promise.all([db.all('weights'), db.all('sessions'), db.all('meals')]);
  const weights = allWeights.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sessions = allSessions.sort((a, b) => a.startedAt - b.startedAt);

  // kcal por dia (últimos 14 dias)
  const days = Array.from({ length: 14 }, (_, i) => addDays(dateKey(), i - 13));
  const STATUS_TXT = { ok: '✅ Meta batida', under: '❌ Abaixo da meta', over: '⚠️ Acima da meta', none: 'Sem registro' };
  const kcalByDay = days.map((d) => {
    const value = Math.round(sumItems(meals.filter((m) => m.date === d).flatMap((m) => m.items)).kcal);
    const st = kcalStatus(value, targets?.kcal);
    const isToday = d === dateKey();
    const label = isToday ? 'Hoje' : fmtDate(d);
    if (!targets) return { label, value };
    const detail = st.key === 'none' ? (isToday ? 'Nada registrado ainda' : 'Sem registro — meta não batida')
      : st.key === 'under' ? `${STATUS_TXT.under}: ${isToday ? 'faltam' : 'faltaram'} ${-st.diff} kcal`
      : st.key === 'over' ? `${STATUS_TXT.over}: +${st.diff} kcal` : STATUS_TXT.ok;
    return { label, value, cls: st.key === 'none' ? '' : st.key, detail, key: st.key, diff: st.diff, isToday };
  });
  const loggedDays = kcalByDay.filter((d) => d.value > 0);
  // Dias encerrados (sem contar hoje) desde o 1º registro: quantos bateram a meta.
  const firstLogged = kcalByDay.findIndex((d) => d.value > 0);
  const closedDays = firstLogged < 0 ? [] : kcalByDay.slice(firstLogged).filter((d) => !d.isToday);
  const hitDays = closedDays.filter((d) => d.key === 'ok').length;
  const missDays = closedDays.filter((d) => d.key === 'under' || d.key === 'none').length;
  const avgKcal = loggedDays.length ? Math.round(loggedDays.reduce((a, d) => a + d.value, 0) / loggedDays.length) : 0;

  // exercícios disponíveis
  const exNames = [...new Set(sessions.flatMap((s) => s.entries.filter((e) => e.sets.some((x) => x.done)).map((e) => e.name)))].sort();
  if (!exNames.includes(progExercise)) progExercise = exNames[0] || null;
  const exPoints = progExercise ? sessions.map((s) => {
    const e = s.entries.find((en) => en.name === progExercise);
    const done = e?.sets.filter((x) => x.done && +x.kg > 0) || [];
    if (!done.length) return null;
    const best = done.reduce((a, x) => (+x.kg * (1 + x.reps / 30) > +a.kg * (1 + a.reps / 30) ? x : a));
    return {
      label: fmtDate(s.date), value: Math.max(...done.map((x) => +x.kg)),
      detail: `${done.map((x) => `${x.reps}×${n1(+x.kg)}`).join(', ')} · 1RM est. ${n1(+best.kg * (1 + best.reps / 30))} kg`,
      date: s.date,
    };
  }).filter(Boolean) : [];

  const wPoints = weights.map((w) => ({ label: fmtDate(w.date), value: +w.kg, detail: [w.fat ? `${n1(w.fat)}% gordura` : '', w.waist ? `cintura ${n1(w.waist)} cm` : ''].filter(Boolean).join(' · '), date: w.date }));
  const waistPoints = weights.filter((w) => +w.waist > 0).map((w) => ({ label: fmtDate(w.date), value: +w.waist, date: w.date }));
  const wDelta = wPoints.length > 1 ? wPoints.at(-1).value - wPoints[0].value : 0;

  const cW = lineChart(wPoints, { unit: ' kg', ariaLabel: 'Peso corporal ao longo do tempo' });
  const cWaist = lineChart(waistPoints, { unit: ' cm', ariaLabel: 'Cintura ao longo do tempo' });
  const cKcal = barChart(kcalByDay, { target: targets?.kcal, unit: ' kcal', ariaLabel: 'Calorias por dia, últimos 14 dias' });
  const cEx = lineChart(exPoints, { unit: ' kg', ariaLabel: `Carga máxima em ${progExercise}` });

  if (isStale(tk)) return;
  view.innerHTML = `
    <section class="card">
      <h3>Registrar medidas</h3>
      <div class="grid2">
        <label>Data<input id="w-date" type="date" value="${dateKey()}" max="${dateKey()}" /></label>
        <label>Peso (kg)<input id="w-kg" type="text" inputmode="decimal" placeholder="${esc(profile.weight || 'ex.: 72.5')}" /></label>
        <label>% gordura (opc.)<input id="w-fat" type="text" inputmode="decimal" placeholder="ex.: 18.5" /></label>
        <label>Cintura cm (opc.)<input id="w-waist" type="text" inputmode="decimal" placeholder="ex.: 82" /></label>
      </div>
      <button class="btn primary block" data-act="saveW">Salvar medidas</button>
    </section>

    <section class="card">
      <div class="row between"><h3>Peso corporal</h3>
        ${wPoints.length > 1 ? `<span class="badge">${wDelta > 0 ? '+' : ''}${n1(wDelta)} kg desde ${wPoints[0].label}</span>` : ''}</div>
      <div id="c-w">${cW.html}</div>
      ${dataTable(['Data', 'Peso', '% gordura', 'Cintura'], weights.slice().reverse().map((w) => [fmtDate(w.date), n1(+w.kg) + ' kg', w.fat ? n1(+w.fat) + '%' : '—', w.waist ? n1(+w.waist) + ' cm' : '—']))}
      ${weights.length ? `<button class="chip danger" data-act="delLastW">Excluir último registro</button>` : ''}
    </section>

    ${waistPoints.length > 1 ? `<section class="card"><h3>Cintura</h3><div id="c-waist">${cWaist.html}</div></section>` : ''}

    <section class="card">
      <div class="row between"><h3>Calorias — 14 dias</h3>${avgKcal ? `<span class="badge">média ${avgKcal} kcal</span>` : ''}</div>
      ${targets && closedDays.length ? `<p class="check ${missDays ? 'under' : 'ok'}">${missDays
        ? `❌ Meta <b>não batida em ${missDays} de ${closedDays.length} dia${closedDays.length > 1 ? 's' : ''}</b> · ✅ batida em ${hitDays}`
        : `✅ Meta batida em todos os ${closedDays.length} dias`}</p>` : ''}
      <div id="c-kcal">${cKcal.html}</div>
      ${targets ? `<div class="legend small">
        <span><i class="sw ok"></i>Meta batida (±10%)</span>
        <span><i class="sw under"></i>Abaixo da meta</span>
        <span><i class="sw over"></i>Acima da meta</span>
        <span><i class="sw tgt"></i>Meta ${targets.kcal} kcal</span>
      </div>` : ''}
      ${dataTable(targets ? ['Dia', 'kcal', 'Situação'] : ['Dia', 'kcal'], kcalByDay.filter((d) => d.value > 0 || (targets && firstLogged >= 0 && !d.isToday && kcalByDay.indexOf(d) > firstLogged)).reverse()
        .map((d) => (targets ? [d.label, d.value, d.detail] : [d.label, d.value])))}
    </section>

    <section class="card">
      <h3>Evolução de carga</h3>
      ${exNames.length ? `
        <select id="ex-sel">${exNames.map((n) => `<option ${n === progExercise ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <div id="c-ex">${cEx.html}</div>
        ${exPoints.length > 1 ? `<p class="small muted">De ${n1(exPoints[0].value)} kg para ${n1(exPoints.at(-1).value)} kg (${exPoints.length} sessões).</p>` : ''}
        ${dataTable(['Data', 'Carga máx.', 'Séries'], exPoints.slice().reverse().map((p) => [p.label, n1(p.value) + ' kg', p.detail]))}
      ` : '<p class="muted">Conclua treinos marcando as séries para ver a evolução.</p>'}
    </section>
  `;
  cW.bind($('#c-w')); cKcal.bind($('#c-kcal'));
  if ($('#c-waist')) cWaist.bind($('#c-waist'));
  if ($('#c-ex')) cEx.bind($('#c-ex'));

  view.onchange = (e) => { if (e.target.id === 'ex-sel') { progExercise = e.target.value; renderProgresso(); } };
  delegate(view, {
    saveW: async () => {
      const date = $('#w-date').value || dateKey();
      const kg = parseNum($('#w-kg').value);
      if (!(kg > 20 && kg < 400)) return toast('Informe um peso válido.');
      await db.put('weights', { id: date, date, kg, fat: parseNum($('#w-fat').value) || null, waist: parseNum($('#w-waist').value) || null });
      const latest = (await db.all('weights')).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (latest.date === date) { profile.weight = kg; await db.put('kv', profile); }
      toast('Medidas salvas! Metas da dieta atualizadas.');
      renderProgresso();
    },
    delLastW: async () => {
      const last = weights.at(-1);
      if (confirm(`Excluir registro de ${fmtDate(last.date)} (${n1(last.kg)} kg)?`)) { await db.del('weights', last.id); renderProgresso(); }
    },
  });
}

/* =========================================================
   PERFIL
   ========================================================= */
async function renderPerfil(tk = navToken) {
  const p = await getProfile();
  const t = calcTargets(p);
  const opt = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${v.label}</option>`).join('');

  const short = ownPersonal(); // cadastro do personal: só dados básicos
  if (isStale(tk)) return;
  view.innerHTML = `
    ${short ? '' : t ? `
    <section class="card targets">
      <h3>Suas metas diárias</h3>
      <div class="tgrid">
        <div><b>${t.kcal}</b><span>kcal</span></div>
        <div><b>${t.protein}g</b><span>proteína</span></div>
        <div><b>${t.carbs}g</b><span>carboidrato</span></div>
        <div><b>${t.fat}g</b><span>gordura</span></div>
      </div>
      <p class="small muted">Metabolismo basal ${t.bmr} kcal · gasto total estimado ${t.tdee} kcal · água ${n1(t.water)} L/dia.
      Objetivo: <b>${GOALS[p.goal].label}</b>. Estimativas — ajuste conforme sua evolução de peso a cada 2–3 semanas.</p>
    </section>` : `<p class="empty">👋 Bem-vindo(a)! Preencha seus dados para o app calcular sua dieta.</p>`}

    <section class="card">
      <h3>${viewingOther() ? 'Dados do aluno' : 'Seus dados'}</h3>
      <label>Nome<input id="p-name" value="${esc(p.name)}" /></label>
      <div class="grid2">
        <label>Sexo<select id="p-sex">
          <option value="">—</option>
          <option value="m" ${p.sex === 'm' ? 'selected' : ''}>Masculino</option>
          <option value="f" ${p.sex === 'f' ? 'selected' : ''}>Feminino</option>
        </select></label>
        <label>Idade<input id="p-age" type="number" inputmode="numeric" value="${esc(p.age)}" /></label>
        <label>Altura (m)<input id="p-height" type="text" inputmode="decimal" placeholder="ex.: 1.80" value="${esc(fmtHeightM(p.height))}" /></label>
        <label>Peso (kg)<input id="p-weight" type="text" inputmode="decimal" placeholder="ex.: 72.5" value="${esc(fmtNumIn(p.weight))}" /></label>
      </div>
      ${short ? '' : `
      <label>Nível de atividade<select id="p-activity"><option value="">—</option>${opt(ACTIVITY, p.activity)}</select></label>
      <label>Experiência com treino<select id="p-level"><option value="">—</option>${opt(LEVELS, p.level)}</select></label>
      <label>Objetivo<select id="p-goal"><option value="">—</option>${opt(GOALS, p.goal)}</select></label>
      <label>Lembrar de finalizar o treino após (minutos)<input id="p-remind" type="number" inputmode="numeric" min="15" step="5" value="${esc(p.remindMin || 90)}" /></label>`}
      ${viewingOther() || short ? '' : `<label>Tema<select id="p-theme">
        <option value="auto" ${themePref() === 'auto' ? 'selected' : ''}>Automático (igual ao celular)</option>
        <option value="light" ${themePref() === 'light' ? 'selected' : ''}>☀️ Claro</option>
        <option value="dark" ${themePref() === 'dark' ? 'selected' : ''}>🌙 Noturno</option>
      </select></label>`}
      <button class="btn primary block" data-act="save">${short ? 'Salvar' : 'Salvar e calcular dieta'}</button>
    </section>

    ${viewingOther() ? '' : accountCard()}
    ${viewingOther() ? '' : `<section class="card">
      <h3>Backup</h3>
      <p class="small muted">Seus dados ficam salvos na nuvem (Firebase). Se quiser, exporte uma cópia (fotos e vídeos não entram).</p>
      <div class="row gap">
        <button class="btn ghost grow" data-act="export">⬇ Exportar</button>
        <label class="btn ghost grow file">⬆ Importar<input type="file" accept="application/json" id="imp" hidden /></label>
      </div>
    </section>`}
  `;

  view.onchange = async (e) => {
    if (e.target.id === 'p-theme') { applyTheme(e.target.value); return; }
    if (e.target.id === 'acc-code') return;
    if (e.target.id !== 'imp' || !e.target.files[0]) return;
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if (!confirm('Importar vai substituir os dados atuais (exceto fotos/vídeos). Continuar?')) return;
      for (const s of STORES) {
        if (!Array.isArray(data[s])) continue;
        await db.clear(s);
        for (const rec of data[s]) await db.put(s, rec);
      }
      toast('Backup importado!'); renderPerfil();
    } catch { toast('Arquivo de backup inválido.'); }
  };

  delegate(view, {
    ...accountHandlers(),
    save: async () => {
      const v = (id) => $(id)?.value.trim() ?? '';
      const prevWeight = p.weight;
      const height = parseHeightCm(v('#p-height'));
      const weight = parseNum(v('#p-weight'));
      if (!v('#p-name')) return toast('Informe o nome.');
      if (v('#p-height') && !(height >= 100 && height <= 250)) return toast('Altura inválida. Use metros, ex.: 1.80');
      if (v('#p-weight') && !(weight >= 20 && weight <= 400)) return toast('Peso inválido. Ex.: 72.5');
      Object.assign(p, {
        name: v('#p-name'), sex: v('#p-sex'), age: +v('#p-age') || '', height,
        weight: weight > 0 ? Math.round(weight * 10) / 10 : '',
      });
      if (!short) {
        Object.assign(p, { activity: v('#p-activity'), level: v('#p-level'), goal: v('#p-goal'), remindMin: Math.max(15, +v('#p-remind') || 90) });
        if (!LEVELS[p.level]) return toast('Informe a experiência com treino (iniciante, já treina ou atleta).');
        if (!calcTargets(p)) return toast('Preencha sexo, idade, altura, peso, atividade e objetivo.');
      }
      await db.put('kv', p);
      if (p.weight && p.weight !== prevWeight && !(await db.get('weights', dateKey()))) {
        await db.put('weights', { id: dateKey(), date: dateKey(), kg: p.weight, fat: null, waist: null });
      }
      if (!viewingOther()) Object.assign(me, { name: p.name, remindMin: p.remindMin });
      toast(short ? 'Perfil salvo!' : 'Perfil salvo! Dieta calculada.');
      renderPerfil();
    },
    export: async () => {
      const data = { app: 'appfit', exportedAt: new Date().toISOString() };
      for (const s of STORES) data[s] = await db.all(s);
      data.assessments = await db.all('assessments').catch(() => []); // só cópia: a importação não altera avaliações
      data.kv.push(await getProfile());
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
      a.download = `appfit-backup-${dateKey()}.json`;
      a.click();
    },
  });
}

function staleSessionPrompt(S) {
  const body = openSheet('Treino não finalizado', `
    <p>Você começou <b>${esc(S.workoutName)}</b> em ${esc(fmtDateLong(S.date))} e não finalizou.</p>
    <p class="muted small">Finalize para ele contar na sua semana e na evolução de carga.</p>
    <button class="btn primary block" data-act="open">Abrir e finalizar</button>
    <button class="btn ghost danger block" data-act="discard">Descartar treino</button>
  `);
  delegate(body, {
    open: () => { closeSheet(); go('sessao'); },
    discard: async () => {
      if (!confirm('Descartar este treino?')) return;
      await db.del('kv', 'activeSession'); currentS = null; activeKnown = false;
      closeSheet(); toast('Treino descartado.'); renderInicio();
    },
  });
}

/* =========================================================
   CONTA (cartão no Perfil)
   ========================================================= */
function accountCard() {
  const aluno = me.role === 'aluno';
  return `
    <section class="card">
      <h3>Conta</h3>
      <p class="small"><b>${esc(me.email || '')}</b><br><span class="muted">${isPersonal() ? 'Personal' : 'Aluno'}${me.tenantName ? ' · ' + esc(me.tenantName) : ''}</span></p>
      ${aluno && me.tenantId ? `
        <p class="small">Seu personal pode ver e ajustar seus treinos, dieta e progresso.</p>
        <button class="btn ghost danger block" data-act="leaveTenant">Sair do personal ${esc(me.tenantName || '')}</button>` : ''}
      ${aluno && !me.tenantId ? `
        <label>Código do seu personal<input id="acc-code" maxlength="10" autocapitalize="characters" placeholder="ABC123" /></label>
        <button class="btn ghost block" data-act="joinTenant">Entrar no personal</button>` : ''}
      ${isPersonal() ? `<button class="btn ghost block" data-act="goAlunos">👥 Meus alunos e código de convite</button>
        <button class="btn ghost block" data-act="goAvaliacao">📋 Avaliação física dos alunos</button>` : ''}
      <button class="btn ghost danger block" data-act="logout">Sair da conta</button>
    </section>`;
}

function accountHandlers() {
  return {
    goAlunos: () => go('alunos'),
    goAvaliacao: () => go('avaliacao'),
    logout: async () => {
      if (await getActive() && !confirm('Há um treino em andamento. Ele continua salvo na nuvem. Sair mesmo assim?')) return;
      await acct.logout();
    },
    joinTenant: async () => {
      try {
        const inv = await acct.joinTenant(me.uid, $('#acc-code').value);
        Object.assign(me, { tenantId: inv.tenantId, inviteCode: inv.code, tenantName: inv.tenantName });
        toast(`Agora você é aluno de ${inv.tenantName}!`); renderPerfil();
      } catch (err) { toast(acct.authMessage(err)); }
    },
    leaveTenant: async () => {
      if (!confirm(`Sair de ${me.tenantName}? O personal deixa de ver seus dados.`)) return;
      try {
        await acct.leaveTenant(me.uid);
        Object.assign(me, { tenantId: null, inviteCode: null, tenantName: null });
        toast('Você saiu do personal.'); renderPerfil();
      } catch (err) { toast(acct.authMessage(err)); }
    },
  };
}

/* =========================================================
   MEUS ALUNOS (personal)
   ========================================================= */
async function renderAlunos(tk = navToken) {
  if (!isPersonal()) return go('inicio');
  if (isStale(tk)) return;
  view.innerHTML = '<p class="muted">Carregando alunos...</p>';
  let tenant, alunos;
  try {
    [tenant, alunos] = await Promise.all([acct.getTenant(me.tenantId), acct.listAlunos(me.tenantId)]);
  } catch (err) {
    if (isStale(tk)) return;
    view.innerHTML = `<p class="empty">Não foi possível carregar os alunos.<br>${esc(acct.authMessage(err))}</p>`;
    return;
  }
  const code = tenant?.inviteCode || '';
  const link = `${location.origin}${location.pathname}?convite=${code}`;
  const ini = (a) => esc(a.avatarEmoji || (a.name || a.email || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase());

  if (isStale(tk)) return;
  view.innerHTML = `
    <section class="card invite">
      <h3>Convide seus alunos</h3>
      <p class="small muted">O aluno cria a conta com este código (ou pelo link) e aparece aqui.</p>
      <div class="code">${esc(code)}</div>
      <div class="row gap wrap">
        <button class="btn primary grow" data-act="share">📤 Enviar convite</button>
        <button class="btn ghost" data-act="copy">Copiar link</button>
      </div>
      <button class="chip" data-act="newCode">🔄 Gerar novo código</button>
    </section>
    <h2 class="section">${alunos.length} ${alunos.length === 1 ? 'aluno' : 'alunos'}</h2>
    ${alunos.length ? '' : '<p class="empty">Nenhum aluno ainda. Envie o convite! 👆</p>'}
    ${alunos.map((a) => `
      <section class="card aluno">
        <button class="aluno-main" data-act="open" data-uid="${esc(a.uid)}">
          <span class="aluno-av">${ini(a)}</span>
          <span class="grow"><b>${esc(a.name || 'Sem nome')}</b><br>
            <small class="muted">${esc(a.email || '')}${a.level && LEVELS[a.level] ? ' · ' + LEVELS[a.level].label.split(' — ')[0] : ''}${a.goal && GOALS[a.goal] ? ' · ' + GOALS[a.goal].label : ''}${a.weight ? ' · ' + n1(+a.weight) + ' kg' : ''}</small></span>
          <span class="muted">›</span>
        </button>
        <button class="icon-btn" data-act="remove" data-uid="${esc(a.uid)}" aria-label="Remover ${esc(a.name || '')}">✕</button>
      </section>`).join('')}
  `;

  delegate(view, {
    open: (d) => enterAluno(alunos.find((a) => a.uid === d.uid)),
    remove: async (d) => {
      const a = alunos.find((x) => x.uid === d.uid);
      if (!confirm(`Remover ${a.name || a.email} dos seus alunos? Os dados continuam com o aluno.`)) return;
      try { await acct.removeAluno(a.uid); toast('Aluno removido.'); renderAlunos(); } catch (err) { toast(acct.authMessage(err)); }
    },
    copy: async () => {
      try { await navigator.clipboard.writeText(link); toast('Link copiado!'); } catch { prompt('Copie o link:', link); }
    },
    share: async () => {
      const text = `Treine comigo no AppFit! Crie sua conta com o código ${code}: ${link}`;
      if (navigator.share) navigator.share({ title: 'Convite AppFit', text, url: link }).catch(() => {});
      else { try { await navigator.clipboard.writeText(text); toast('Convite copiado!'); } catch { prompt('Copie o convite:', text); } }
    },
    newCode: async () => {
      if (!confirm('Gerar um novo código? O código atual deixa de funcionar para novos alunos (quem já entrou continua).')) return;
      try { await acct.regenerateCode(me); toast('Novo código gerado.'); renderAlunos(); } catch (err) { toast(acct.authMessage(err)); }
    },
  });
}

/* =========================================================
   AVALIAÇÃO FÍSICA (tela em assessment.js)
   ========================================================= */
// Personal sem aluno aberto: escolhe quem vai avaliar.
async function renderAssessmentPicker(tk) {
  let alunos;
  try { alunos = await acct.listAlunos(me.tenantId); } catch (err) {
    if (!isStale(tk)) view.innerHTML = `<p class="empty">Não foi possível carregar os alunos.<br>${esc(acct.authMessage(err))}</p>`;
    return;
  }
  if (isStale(tk)) return;
  view.innerHTML = `
    <p class="muted">${alunos.length ? 'Escolha o aluno para avaliar ou ver avaliações anteriores.' : 'Você ainda não tem alunos. Envie o convite em Meus alunos.'}</p>
    ${alunos.map((a) => `
      <section class="card aluno">
        <button class="aluno-main" data-act="open" data-uid="${esc(a.uid)}">
          <span class="grow"><b>${esc(a.name || 'Sem nome')}</b><br><small class="muted">${esc(a.email || '')}</small></span>
          <span class="muted">›</span>
        </button>
      </section>`).join('')}
    ${alunos.length ? '' : '<button class="btn primary block" data-act="alunos">Ir para Meus alunos</button>'}`;
  delegate(view, { open: (d) => enterAluno(alunos.find((a) => a.uid === d.uid), 'avaliacao'), alunos: () => go('alunos') });
}
const assessments = createAssessmentScreen({
  $, esc, n1, toast, delegate, view, dateKey, fmtDateLong, openSheet, closeSheet, isStale, go, getProfile,
  token: () => navToken, canEdit: isPersonal, needsStudent: ownPersonal, renderPicker: renderAssessmentPicker,
  evaluatorName: () => [me.name, me.tenantName].filter(Boolean).join(' - '),
});

/* =========================================================
   LOGIN / CADASTRO
   ========================================================= */
const authBox = $('#auth');
let creatingAccount = false;
let inviteFromUrl = acct.normalizeCode(new URLSearchParams(location.search).get('convite'));

let authMode = null;
function showAuthScreen(mode = inviteFromUrl ? 'signup' : 'login', opts = {}) {
  authMode = mode;
  document.body.classList.add('auth-mode');
  authBox.hidden = false;
  const role = opts.role || 'aluno';
  const err = opts.error ? `<p class="auth-error" role="alert">${esc(opts.error)}</p>` : '';
  const roleSwitch = `
    <div class="seg" role="radiogroup" aria-label="Tipo de conta">
      <button type="button" class="${role === 'aluno' ? 'on' : ''}" data-act="role" data-role="aluno" role="radio" aria-checked="${role === 'aluno'}">🏃 Sou aluno</button>
      <button type="button" class="${role === 'personal' ? 'on' : ''}" data-act="role" data-role="personal" role="radio" aria-checked="${role === 'personal'}">🧑‍🏫 Sou personal</button>
    </div>`;
  const roleFields = role === 'personal'
    ? `<label>Nome da sua marca / academia<input id="a-biz" required value="${esc(opts.biz || '')}" placeholder="Ex.: Studio Força" /></label>`
    : `<label>Código do seu personal <span class="muted">(opcional)</span><input id="a-code" maxlength="10" autocapitalize="characters" value="${esc(opts.code ?? inviteFromUrl)}" placeholder="ABC123" /></label>`;

  const screens = {
    login: `
      <h2>Entrar</h2>
      ${err}
      <form id="a-form" novalidate>
        <label>E-mail<input id="a-email" type="email" autocomplete="email" required value="${esc(opts.email || '')}" /></label>
        <label>Senha<input id="a-pass" type="password" autocomplete="current-password" required /></label>
        <button class="btn primary block" type="submit">Entrar</button>
      </form>
      <button class="link-btn" data-act="mode" data-mode="reset">Esqueci minha senha</button>
      <div class="or"><span>ou</span></div>
      <button class="btn ghost block google" data-act="google">${GOOGLE_SVG} Continuar com Google</button>
      <p class="auth-switch">Não tem conta? <button class="link-btn" data-act="mode" data-mode="signup">Criar conta</button></p>`,
    signup: `
      <h2>Criar conta</h2>
      ${err}
      ${roleSwitch}
      <form id="a-form" novalidate>
        <label>Seu nome<input id="a-name" autocomplete="name" required value="${esc(opts.name || '')}" /></label>
        <label>E-mail<input id="a-email" type="email" autocomplete="email" required value="${esc(opts.email || '')}" /></label>
        <label>Senha <span class="muted">(mín. 8 caracteres)</span><input id="a-pass" type="password" autocomplete="new-password" minlength="8" required /></label>
        ${roleFields}
        <button class="btn primary block" type="submit">Criar conta</button>
      </form>
      <div class="or"><span>ou</span></div>
      <button class="btn ghost block google" data-act="google">${GOOGLE_SVG} Continuar com Google</button>
      <p class="auth-switch">Já tem conta? <button class="link-btn" data-act="mode" data-mode="login">Entrar</button></p>`,
    reset: `
      <h2>Recuperar senha</h2>
      ${err}
      <p class="muted small">Enviaremos um link para você criar uma nova senha.</p>
      <form id="a-form" novalidate>
        <label>E-mail<input id="a-email" type="email" autocomplete="email" required value="${esc(opts.email || '')}" /></label>
        <button class="btn primary block" type="submit">Enviar link</button>
      </form>
      <p class="auth-switch"><button class="link-btn" data-act="mode" data-mode="login">‹ Voltar para entrar</button></p>`,
    onboard: `
      <h2>Quase lá!</h2>
      ${err}
      <p class="muted small">Conte como você vai usar o AppFit.</p>
      ${roleSwitch}
      <form id="a-form" novalidate>
        <label>Seu nome<input id="a-name" autocomplete="name" required value="${esc(opts.name ?? auth().currentUser?.displayName ?? '')}" /></label>
        ${roleFields}
        <button class="btn primary block" type="submit">Continuar</button>
      </form>
      <p class="auth-switch"><button class="link-btn" data-act="logout">Usar outra conta</button></p>`,
  };

  authBox.innerHTML = `
    <div class="auth-card">
      <div class="auth-brand"><img src="icon.svg" alt="" /><div><b>AppFit</b><span>Treino · Dieta · Progresso</span></div></div>
      ${screens[mode]}
      <p class="recaptcha-note">Protegido pelo reCAPTCHA do Google —
        <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Privacidade</a> e
        <a href="https://policies.google.com/terms" target="_blank" rel="noopener">Termos</a>.</p>
    </div>`;

  // Mantém o que já foi digitado ao trocar de aba/papel.
  const keep = () => ({
    name: $('#a-name', authBox)?.value, email: $('#a-email', authBox)?.value,
    biz: $('#a-biz', authBox)?.value, code: $('#a-code', authBox)?.value, role,
  });
  delegate(authBox, {
    mode: (d) => showAuthScreen(d.mode, { ...keep(), error: '' }),
    role: (d) => showAuthScreen(mode, { ...keep(), role: d.role }),
    logout: () => acct.logout(),
    google: async (d, btn) => {
      btn.disabled = true;
      try { await acct.loginGoogle(); } // onAuthStateChanged continua o fluxo (onboarding se for a 1ª vez)
      catch (e) { showAuthScreen(mode, { ...keep(), error: acct.authMessage(e) }); }
    },
  });

  $('#a-form', authBox).onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]');
    const v = keep();
    const pass = $('#a-pass', authBox)?.value || '';
    const fail = (msg) => showAuthScreen(mode, { ...v, error: msg });
    btn.disabled = true; btn.textContent = 'Aguarde...';
    try {
      if (mode === 'login') {
        if (!v.email || !pass) return fail('Informe e-mail e senha.');
        await acct.login(v.email.trim(), pass);
      } else if (mode === 'reset') {
        if (!v.email) return fail('Informe seu e-mail.');
        await acct.resetPassword(v.email.trim());
        showAuthScreen('login', { email: v.email });
        toast('Se o e-mail estiver cadastrado, o link chegará em instantes.', 4000);
      } else if (mode === 'signup' || mode === 'onboard') {
        const name = (v.name || '').trim();
        if (!name) return fail('Informe seu nome.');
        if (role === 'personal' && !(v.biz || '').trim()) return fail('Informe o nome da sua marca/academia.');
        creatingAccount = true;
        let user = auth().currentUser;
        if (mode === 'signup') {
          if (!v.email || pass.length < 8) { creatingAccount = false; return fail('Informe e-mail e uma senha com pelo menos 8 caracteres.'); }
          user = await acct.signup({ name, email: v.email.trim(), password: pass });
        }
        try {
          if (role === 'personal') await acct.createPersonal(user, name, v.biz.trim());
          else await acct.createAluno(user, name, acct.normalizeCode(v.code));
        } catch (err2) {
          creatingAccount = false;
          // A conta de login já existe; falta só o cadastro no app (ex.: código inválido).
          return showAuthScreen('onboard', { ...v, error: acct.authMessage(err2) });
        }
        creatingAccount = false;
        await startApp(user);
        toast(role === 'personal' ? 'Conta criada! Convide seus alunos em "Meus alunos".' : 'Conta criada! Bem-vindo(a) 💪', 4000);
      }
    } catch (err) {
      creatingAccount = false;
      fail(acct.authMessage(err));
    }
  };
}

const GOOGLE_SVG = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

function hideAuthScreen() {
  document.body.classList.remove('auth-mode');
  authMode = null;
  authBox.hidden = true;
  authBox.innerHTML = '';
}

const auth = () => acct.currentAuth();

async function startApp(user) {
  const profile = await acct.loadMe(user.uid);
  if (!profile) {
    // Não redesenha se o onboarding já está na tela (mantém o que foi digitado e a mensagem de erro).
    if (authMode !== 'onboard') showAuthScreen('onboard', { name: user.displayName || '' });
    return;
  }
  me = profile; viewing = null;
  setDataOwner(user.uid);
  if (inviteFromUrl) { // o convite do link já foi usado (ou a pessoa já tinha conta)
    const code = inviteFromUrl;
    inviteFromUrl = '';
    history.replaceState(null, '', location.pathname);
    if (me.role === 'aluno' && !me.tenantId) {
      acct.joinTenant(me.uid, code)
        .then((inv) => { Object.assign(me, { tenantId: inv.tenantId, inviteCode: inv.code, tenantName: inv.tenantName }); toast(`Você agora é aluno de ${inv.tenantName}!`); })
        .catch(() => {});
    }
  }
  hideAuthScreen(); updateCtxBanner();
  db.warm();
  const active = await getActive();
  activeKnown = !!active;
  if (active && active.date === dateKey()) go('sessao'); // retoma treino em andamento
  else {
    await go(isPersonal() || calcTargets(await getProfile()) ? 'inicio' : 'perfil');
    if (active) staleSessionPrompt(active); // treino de outro dia que não foi finalizado
  }
  checkWorkoutReminder();
}

/* ---------------- início ---------------- */
$('#today').textContent = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.(); // pede ao navegador para não apagar os dados

setWriteErrorHandler((err) => toast(err?.code === 'permission-denied' ? '⚠️ Sem permissão para salvar esta alteração.' : '⚠️ Erro ao salvar: ' + (err?.message || err)));

acct.watchAuth(async (user) => {
  leaveSession();
  closeSheet();
  if (!user) {
    me = null; viewing = null; updateCtxBanner();
    view.innerHTML = '';
    return showAuthScreen();
  }
  if (creatingAccount) return; // o cadastro termina e chama startApp
  if (me && me.uid === user.uid && authMode === null) return; // já iniciado
  try { await startApp(user); }
  catch (err) { showAuthScreen('login', { error: acct.authMessage(err) }); }
});
