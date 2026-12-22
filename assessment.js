// Tela de avaliação física: o personal registra (medidas, adipômetro, bioimpedância); o aluno consulta e baixa o PDF.
import { db, uid, dataOwner } from './db.js';
import { FOLDS, METHODS, foldsFor, evaluate } from './bodyfat.js';
import { guideSvg, PER_HOW } from './guides.js';

const PER = [['neck', 'Pescoço'], ['shoulder', 'Ombro'], ['armRelaxed', 'Braço relaxado', 2], ['armFlexed', 'Braço contraído', 2], ['forearm', 'Antebraço', 2],
  ['chestRelaxed', 'Tórax relaxado'], ['chestInhaled', 'Tórax inspirado'], ['waist', 'Cintura'], ['abdomen', 'Abdome'], ['hip', 'Quadril'],
  ['thigh', 'Coxa', 2], ['calf', 'Panturrilha', 2], ['wrist', 'Biestiloide (punho)'], ['elbow', 'Biepicôndilo (cotovelo)']];
const BIO = [['fatPct', 'Gordura (%)', 2, 75], ['muscle', 'Massa muscular (kg)', 5, 200], ['skeletal', 'Músculo esquelético (kg)', 5, 150], ['water', 'Água corporal (L)', 5, 150],
  ['bone', 'Massa óssea (kg)', 0.5, 15], ['protein', 'Proteína (kg)', 1, 50], ['visceral', 'Gordura visceral (nível)', 1, 60], ['metAge', 'Idade metabólica (anos)', 5, 120]];

// Todos os campos numéricos: caminho no registro → { rótulo, mínimo, máximo }.
const FIELDS = {
  age: { label: 'Idade', min: 5, max: 100, int: true }, height: { label: 'Altura (m)', min: 1, max: 2.5 }, weight: { label: 'Peso (kg)', min: 20, max: 400 },
};
for (const [k, f] of Object.entries(FOLDS)) FIELDS['folds.' + k] = { label: `${f.label} (mm)`, min: 1, max: 100 };
for (const [k, label, sides] of PER) {
  const lim = { min: k === 'wrist' || k === 'elbow' ? 2 : 10, max: k === 'wrist' || k === 'elbow' ? 15 : 250 };
  if (sides) { FIELDS[`per.${k}R`] = { label: `${label} direito(a)`, ...lim }; FIELDS[`per.${k}L`] = { label: `${label} esquerdo(a)`, ...lim }; } else FIELDS['per.' + k] = { label, ...lim };
}
for (const [k, label, min, max] of BIO) FIELDS['bio.' + k] = { label, min, max };

// Só aceita número inteiro ou decimal bem escrito ("12", "12,5", "12.5"): "1.2.3" ou "12a" são erro, não 12.
const strictNum = (s) => (/^\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN);
const fmtIn = (v) => (v == null || v === '' ? '' : String(v).replace('.', ','));

/** Formulário (textos) → { a, errors }. */
function parse(d) {
  const a = { id: d.id, date: d.date, name: d.name, sex: d.sex, method: d.method, note: d.v.note?.trim() || '', folds: {}, per: {}, bio: {} };
  const errors = {};
  const used = foldsFor(d.method, d.sex);
  for (const [path, f] of Object.entries(FIELDS)) {
    const [group, key] = path.split('.');
    if (group === 'folds' && !used.includes(key)) continue;
    const raw = (d.v[path] || '').trim();
    if (!raw) continue;
    const n = strictNum(raw);
    if (Number.isNaN(n) || (f.int && !Number.isInteger(n))) errors[path] = `${f.label}: digite só o número, ex.: ${f.int ? '25' : '12,5'}.`;
    else if (n < f.min || n > f.max) errors[path] = `${f.label}: valor fora do possível (${fmtIn(f.min)} a ${fmtIn(f.max)}).`;
    else if (key) a[group][key] = n;
    else a[path] = path === 'height' ? Math.round(n * 100) : n;
  }
  return { a, errors };
}

const drafts = new Map(); // avaliação em preenchimento, por aluno (não se perde ao trocar de aba)

export function createAssessmentScreen({ $, esc, n1, toast, delegate, view, dateKey, fmtDateLong, openSheet, closeSheet, isStale, token, go, getProfile, canEdit, evaluatorName, needsStudent, renderPicker }) {
  const byDate = (x, y) => String(y.date).localeCompare(String(x.date)) || (y.createdAt || 0) - (x.createdAt || 0);

  async function render(tk = token()) {
    if (needsStudent()) return renderPicker(tk);
    const owner = dataOwner();
    let list;
    try { list = (await db.all('assessments')).sort(byDate); } catch (err) {
      if (isStale(tk)) return;
      view.innerHTML = `<p class="empty">Não foi possível carregar as avaliações.<br>${err?.code === 'permission-denied'
        ? 'As regras do Firestore precisam ser atualizadas: publique o arquivo firestore.rules.' : 'Verifique a internet e tente de novo.'}</p>`;
      return;
    }
    if (isStale(tk)) return;
    if (canEdit() && drafts.has(owner)) return renderForm(drafts.get(owner), list, owner);
    renderList(list, owner);
  }

  function renderList(list, owner) {
    view.innerHTML = `
      ${canEdit() ? '<button class="btn primary block" data-act="new">+ Nova avaliação</button>' : ''}
      ${list.length ? '' : `<p class="empty">${canEdit() ? 'Nenhuma avaliação ainda. Registre a primeira!' : 'Seu personal ainda não registrou nenhuma avaliação.'}</p>`}
      ${list.map((a) => { const r = evaluate(a); return `
        <section class="card">
          <div class="row between"><h3>${esc(fmtDateLong(a.date))} de ${esc(String(a.date).slice(0, 4))}</h3>
            ${canEdit() ? `<button class="icon-btn" data-act="del" data-id="${esc(a.id)}" aria-label="Excluir avaliação">🗑</button>` : ''}</div>
          <div class="tgrid">
            <div><b>${r.fatPct == null ? '-' : n1(r.fatPct) + '%'}</b><span>gordura</span></div>
            <div><b>${n1(+a.weight)}</b><span>kg</span></div>
            <div><b>${r.leanKg ? n1(r.leanKg) : '-'}</b><span>kg livres de gordura</span></div>
            <div><b>${r.bmi ? n1(r.bmi) : '-'}</b><span>IMC</span></div>
          </div>
          <div class="row gap">
            <button class="btn primary grow" data-act="pdf" data-id="${esc(a.id)}">📄 PDF</button>
            ${canEdit() ? `<button class="btn ghost" data-act="edit" data-id="${esc(a.id)}">Editar</button>` : ''}
          </div>
        </section>`; }).join('')}`;
    const find = (id) => list.find((a) => a.id === id);
    delegate(view, {
      new: async () => { drafts.set(owner, await newDraft(list[0])); render(); },
      edit: (d) => { drafts.set(owner, toDraft(find(d.id))); render(); },
      pdf: (d, btn) => emitPdf(find(d.id), list, btn),
      del: async (d) => {
        const a = find(d.id);
        if (!confirm(`Excluir a avaliação de ${fmtDateLong(a.date)}? O peso registrado em Progresso é mantido.`)) return;
        await db.del('assessments', a.id); toast('Avaliação excluída.'); render();
      },
    });
  }

  async function newDraft(last) {
    const p = await getProfile();
    return {
      id: uid(), isNew: true, date: dateKey(), name: p.name || '', sex: p.sex || '', method: last?.method || 'dw4',
      v: { age: fmtIn(p.age), height: p.height ? (p.height / 100).toFixed(2).replace('.', ',') : '', weight: '' },
    };
  }
  function toDraft(a) {
    const v = { age: fmtIn(a.age), height: (a.height / 100).toFixed(2).replace('.', ','), weight: fmtIn(a.weight), note: a.note || '' };
    for (const g of ['folds', 'per', 'bio']) for (const [k, n] of Object.entries(a[g] || {})) v[`${g}.${k}`] = fmtIn(n);
    return { id: a.id, date: a.date, name: a.name || '', sex: a.sex, method: METHODS[a.method] ? a.method : 'dw4', v, createdAt: a.createdAt, evaluator: a.evaluator };
  }

  function renderForm(d, list, owner) {
    const input = (path, label, ph = '') => `<label>${esc(label)}<input type="text" inputmode="decimal" autocomplete="off" maxlength="7" data-p="${path}" value="${esc(d.v[path] || '')}" placeholder="${esc(ph)}" /></label>`;
    const folds = foldsFor(d.method, d.sex);
    // Linha padrão: figura (toque amplia) + nome, instrução e campo(s).
    const measure = (key, label, how, fields) => `<div class="measure">
      <button type="button" class="guide-btn" data-act="zoom" data-k="${key}" aria-label="Ampliar figura: ${esc(label)}">${guideSvg(key, esc(label))}</button>
      <div class="measure-info"><b>${esc(label)}</b><p class="muted small">${esc(how)}</p><div class="measure-in">${fields}</div></div>
    </div>`;
    // Seções fechadas por padrão; o que a pessoa abriu continua aberto quando a tela é redesenhada.
    d.open ??= { bio: BIO.some(([k]) => d.v['bio.' + k]) };
    const section = (key, title, html) => `<details class="card av-sec" data-sec="${key}" ${d.open[key] ? 'open' : ''}>
      <summary><h3>${title}</h3><span class="muted small" data-count="${key}"></span><span class="chev" aria-hidden="true">▾</span></summary>${html}</details>`;
    const openSection = (path) => { const el = view.querySelector(`[data-sec="${path.split('.')[0]}"]`); if (el) el.open = true; };
    const field = (path, unit, name, ph) => `<label>${esc(unit)}<input type="text" inputmode="decimal" autocomplete="off" maxlength="7" data-p="${path}" aria-label="${esc(name)}" value="${esc(d.v[path] || '')}" placeholder="${esc(ph)}" /></label>`;
    const last = list.filter((a) => a.id !== d.id && a.date <= d.date)[0];
    const prevOf = (g, k) => (last?.[g]?.[k] ? `ant. ${fmtIn(last[g][k])}` : '');
    view.innerHTML = `
      <section class="card">
        <h3>${d.isNew ? 'Nova avaliação' : 'Editar avaliação'}${d.name ? ' · ' + esc(d.name) : ''}</h3>
        <div class="grid2">
          <label>Data<input type="date" id="av-date" value="${esc(d.date)}" max="${dateKey()}" /></label>
          <label>Sexo<select id="av-sex"><option value="">Escolha</option><option value="m" ${d.sex === 'm' ? 'selected' : ''}>Masculino</option><option value="f" ${d.sex === 'f' ? 'selected' : ''}>Feminino</option></select></label>
          ${input('age', 'Idade', 'ex.: 25')}${input('height', 'Altura (m)', 'ex.: 1,79')}${input('weight', 'Peso (kg)', last ? `última: ${fmtIn(last.weight)}` : 'ex.: 73,2')}
        </div>
      </section>
      ${section('folds', 'Adipômetro (% de gordura)', `
        <label>Método<select id="av-method">${Object.entries(METHODS).map(([k, m]) => `<option value="${k}" ${d.method === k ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
        <p class="muted small">${esc(METHODS[d.method].hint)}</p>
        ${folds.length ? (d.sex ? `
          <p class="hint">Meça sempre do lado direito, 2 ou 3 vezes em cada ponto, e anote a média em milímetros.</p>
          ${folds.map((k) => measure('folds.' + k, FOLDS[k].label, FOLDS[k].how, field('folds.' + k, 'mm', `${FOLDS[k].label} (mm)`, prevOf('folds', k)))).join('')}`
          : '<p class="check warn">Escolha o sexo acima para ver as dobras.</p>')
          : '<p class="muted small">Preencha "Gordura (%)" em Bioimpedância, abaixo.</p>'}`)}
      ${section('per', 'Perímetros (cm)', PER.map(([k, label, sides]) => measure('per.' + k, label, PER_HOW[k], sides
          ? field(`per.${k}R`, 'Lado direito', `${label}, lado direito (cm)`, prevOf('per', k + 'R')) + field(`per.${k}L`, 'Lado esquerdo', `${label}, lado esquerdo (cm)`, prevOf('per', k + 'L'))
          : field('per.' + k, 'cm', `${label} (cm)`, prevOf('per', k)))).join(''))}
      ${section('bio', `Bioimpedância${d.method === 'bio' ? '' : ' (opcional)'}`, `<div class="grid2">${BIO.map(([k, label]) => input('bio.' + k, label, prevOf('bio', k))).join('')}</div>`)}
      <section class="card">
        <label>Observações<textarea rows="2" maxlength="300" data-p="note">${esc(d.v.note || '')}</textarea></label>
        <h3 class="section">Resultado</h3>
        <div id="av-result" aria-live="polite"></div>
      </section>
      <button class="btn primary block" data-act="save">💾 Salvar e gerar PDF</button>
      <button class="btn ghost danger block" data-act="cancel">Descartar</button>`;

    view.querySelectorAll('.av-sec').forEach((el) => el.addEventListener('toggle', () => { d.open[el.dataset.sec] = el.open; }));

    const showResult = () => {
      const { a, errors } = parse(d), r = evaluate(a);
      view.querySelectorAll('[data-count]').forEach((el) => {
        const inputs = [...view.querySelectorAll(`[data-p^="${el.dataset.count}."]`)];
        el.textContent = inputs.length ? `${inputs.filter((i) => i.value.trim()).length} de ${inputs.length}` : '';
      });
      view.querySelectorAll('input[data-p]').forEach((el) => el.setAttribute('aria-invalid', el.dataset.p in errors));
      const errs = Object.values(errors);
      $('#av-result').innerHTML = `
        ${errs.map((e) => `<p class="check under">${esc(e)}</p>`).join('')}
        ${!errs.length && r.fatError ? `<p class="check warn">${esc(r.fatError)}</p>` : ''}
        ${!errs.length && r.fatPct != null ? `
          <p><span class="big">${n1(r.fatPct)}%</span> <span class="muted">de gordura${r.fatLevel ? ` · ${r.fatLevel} (faixa ${r.fatRange[0]}% a ${r.fatRange[1]}%)` : ''}</span></p>
          <p class="small muted">${r.sum ? `Soma das dobras: ${n1(r.sum)} mm. ` : ''}${r.fatKg ? `Gordura ${n1(r.fatKg)} kg · livre de gordura ${n1(r.leanKg)} kg. ` : ''}${r.bmi ? `IMC ${n1(r.bmi)}. ` : ''}${r.rcq ? `Cintura/quadril ${r.rcq.toFixed(2).replace('.', ',')}${r.rcqRisk ? ` (risco ${r.rcqRisk.toLowerCase()})` : ''}.` : ''}</p>
          ${d.method === 'dw4' && r.fatPct < (d.sex === 'm' ? 12 : 15) ? '<p class="hint">Percentual baixo: para jovens atléticos, o manual sugere conferir com o método de 3 dobras.</p>' : ''}` : ''}`;
    };
    showResult();
    view.oninput = (e) => { if (e.target.dataset.p) { d.v[e.target.dataset.p] = e.target.value; showResult(); } };
    view.onchange = (e) => {
      const { id, value } = e.target;
      if (id === 'av-date') d.date = value;
      else if (id === 'av-sex' || id === 'av-method') { d[id === 'av-sex' ? 'sex' : 'method'] = value; if (id === 'av-method' && value === 'bio') d.open.bio = true; renderForm(d, list, owner); $('#' + id).focus(); }
    };
    delegate(view, {
      zoom: ({ k }) => {
        const [g, key] = k.split('.');
        const label = g === 'folds' ? FOLDS[key].label : PER.find((x) => x[0] === key)[1];
        openSheet(label, `<div class="guide-big">${guideSvg(k, esc(label))}</div><p>${esc(g === 'folds' ? FOLDS[key].how : PER_HOW[key])}</p>`);
      },
      cancel: () => { if (confirm('Descartar o que foi preenchido?')) { drafts.delete(owner); render(); } },
      save: async (_, btn) => {
        const { a, errors } = parse(d), r = evaluate(a);
        const problem = !d.date || d.date > dateKey() ? 'Informe uma data válida (até hoje).' : !d.sex ? 'Informe o sexo.'
          : Object.values(errors)[0] || (!a.age && 'Informe a idade.') || (!a.height && 'Informe a altura.') || (!a.weight && 'Informe o peso.') || r.fatError;
        if (problem) {
          toast(problem, 4000);
          const first = Object.keys(errors)[0];
          if (first) { openSection(first); view.querySelector(`[data-p="${first}"]`)?.focus(); }
          else if (a.weight && a.height && a.age && r.fatError) openSection(d.method === 'bio' ? 'bio' : 'folds');
          return;
        }
        btn.disabled = true;
        try {
          Object.assign(a, { createdAt: d.createdAt || Date.now(), updatedAt: Date.now(), evaluator: d.evaluator || evaluatorName(), fatPct: r.fatPct });
          await db.put('assessments', a);
          const all = [a, ...list.filter((x) => x.id !== a.id)].sort(byDate);
          await syncProgress(a, all);
          drafts.delete(owner);
          await emitPdf(a, all, null, true);
          if (dataOwner() === owner) go('avaliacao');
        } catch (err) { btn.disabled = false; toast('⚠️ Erro ao salvar: ' + (err?.message || err), 5000); }
      },
    });
  }

  // Leva peso, % de gordura e cintura para os gráficos de Progresso; se for a mais recente, atualiza o perfil (metas da dieta).
  async function syncProgress(a, all) {
    const weights = await db.all('weights');
    const old = weights.find((w) => w.id === a.date);
    await db.put('weights', { ...old, id: a.date, date: a.date, kg: a.weight, fat: a.fatPct, waist: a.per.waist || old?.waist || null });
    if (all[0].id !== a.id) return;
    const p = await getProfile();
    const newer = weights.some((w) => w.date > a.date);
    await db.put('kv', { ...p, sex: a.sex, age: a.age, height: a.height, ...(newer ? {} : { weight: a.weight }) });
  }

  async function emitPdf(a, list, btn, saved = false) {
    if (btn) btn.disabled = true;
    toast(saved ? 'Avaliação salva! Gerando o PDF...' : 'Gerando o PDF...');
    try {
      const { buildReport } = await import('./report.js');
      const prev = [...list].sort(byDate).find((x) => x.id !== a.id && byDate(a, x) < 0) || null;
      const file = await buildReport(a, prev);
      const url = URL.createObjectURL(file);
      const download = () => { const l = document.createElement('a'); l.href = url; l.download = file.name; l.click(); };
      const canShare = !!navigator.canShare?.({ files: [file] });
      const body = openSheet(saved ? 'Avaliação salva ✅' : 'Relatório em PDF', `
        <p class="small">O PDF <b>${esc(file.name)}</b> está pronto${saved ? ' e o download já começou' : ''}.</p>
        ${canShare ? '<button class="btn primary block" data-act="share">📤 Enviar (WhatsApp, e-mail...)</button>' : ''}
        <button class="btn ${canShare ? 'ghost' : 'primary'} block" data-act="down">⬇ Baixar PDF</button>
        <button class="btn ghost block" data-act="close">Fechar</button>`);
      delegate(body, { down: download, close: closeSheet, share: () => navigator.share({ files: [file], title: 'Avaliação física' }).catch(() => {}) });
      if (saved) download();
    } catch (err) {
      toast(`${saved ? 'Avaliação salva, mas o PDF falhou. ' : ''}${err?.message || 'Não consegui gerar o PDF.'}`, 5000);
    } finally { if (btn) btn.disabled = false; }
  }

  return { render };
}
