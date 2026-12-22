// Relatório da avaliação física em PDF (A4, uma página), gerado no aparelho com jsPDF (vendor/).
import { FOLDS, METHODS, foldsFor, evaluate } from './bodyfat.js';

const TEAL = [102, 204, 204], GRAY = [230, 230, 230], INK = [85, 85, 85], SOFT = [130, 130, 130], WHITE = [255, 255, 255];
const num = (v, d = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v, u = '') => `${v > 0 ? '+' : ''}${num(v)}${u}`;
// As fontes padrão do PDF só têm caracteres latinos (sem emoji).
const latin = (s) => String(s ?? '').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '').trim();
const dateBr = (k) => String(k).split('-').reverse().join('/');

// Gasto em 30 minutos, em kcal por kg de peso (mesmos valores do relatório de referência).
const EXERCISES = [['Pular corda rapidamente', 6.3], ['Andar', 2], ['Andar rápido', 2.885], ['Correr devagar', 3.5], ['Ioga', 2],
  ['Bicicleta', 3], ['Basquete', 3], ['Nadar', 3.5], ['Subir escadas', 2.1], ['Subir montanhas', 4.2]];

let lib;
function loadLib() {
  lib ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/jspdf.umd.min.js';
    s.onload = () => resolve(window.jspdf.jsPDF);
    s.onerror = () => { lib = null; s.remove(); reject(new Error('Não consegui carregar o gerador de PDF. Verifique a internet e tente de novo.')); };
    document.head.append(s);
  });
  return lib;
}

/** a: avaliação salva; prev: avaliação anterior (ou null). Retorna um File em PDF. */
export async function buildReport(a, prev = null) {
  const JsPDF = await loadLib();
  const doc = new JsPDF({ unit: 'mm', format: 'a4', compress: true });
  const r = evaluate(a), per = a.per || {}, bio = a.bio || {};

  const text = (s, x, y, { size = 8, color = INK, bold = false, align = 'left', max } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color);
    let t = latin(s);
    if (max) while (t.length > 1 && doc.getTextWidth(t) > max) t = t.slice(0, -1);
    doc.text(t, x, y, { align });
  };
  const rect = (x, y, w, h, c) => { doc.setFillColor(...c); doc.rect(x, y, w, h, 'F'); };
  const line = (x1, y1, x2, y2, c = GRAY, w = 0.25) => { doc.setDrawColor(...c).setLineWidth(w); doc.line(x1, y1, x2, y2); };

  /* ---------- cabeçalho ---------- */
  text('Relatório de avaliação física', 10, 16, { size: 19, bold: true });
  text('AppFit', 200, 15.5, { size: 13, bold: true, color: TEAL, align: 'right' });
  rect(10, 20, 190, 6.5, GRAY);
  text(`Nome: ${a.name || '-'}`, 13, 24.4, { max: 74 });
  text(`Sexo: ${a.sex === 'f' ? 'Feminino' : 'Masculino'}`, 90, 24.4);
  text(`Idade: ${a.age}`, 122, 24.4);
  text(`Altura: ${num(a.height / 100, 2)} m`, 142, 24.4);
  text(`Data: ${dateBr(a.date)}`, 197, 24.4, { align: 'right' });

  /* ---------- coluna esquerda ---------- */
  const LX = 10, LW = 112;
  let y = 34;
  const title = (s, x = LX, yy = y) => text(s, x, yy, { size: 11, bold: true });

  title('Análise da composição corporal'); y += 2.5;
  const cols = [30, 40, 20, 22];
  const row = (cells, head) => {
    let x = LX;
    cells.forEach((c, i) => {
      if (head) rect(x, y, cols[i] - 0.4, 5.6, TEAL);
      else if (i === 0 || i === 2) rect(x, y, cols[i] - 0.4, 5.2, GRAY);
      text(c, i === 0 ? x + 2 : x + cols[i] / 2, y + 3.8, { size: i === 0 ? 7.5 : 8, bold: i === 0 && !head, color: head ? WHITE : INK, align: i === 0 ? 'left' : 'center' });
      x += cols[i];
    });
    y += head ? 6 : 5.5;
    if (!head) line(LX, y - 0.2, LX + LW, y - 0.2);
  };
  const range = (v, rg) => `${num(v)}${rg ? `  (${num(rg[0])}-${num(rg[1])})` : ''}`;
  const share = (kg) => num((kg / a.weight) * 100);
  row(['', 'Medição (kg)', 'Proporção (%)', 'Avaliação'], true);
  row(['Peso', range(a.weight, r.weightRange), '100,0', r.weightLevel || '-']);
  row(['Massa gorda', range(r.fatKg, r.fatKgRange), num(r.fatPct), r.fatLevel || '-']);
  row(['Massa livre*', range(r.leanKg), num(100 - r.fatPct), '-']);
  for (const [k, label] of [['muscle', 'Massa muscular'], ['skeletal', 'Músculo esquelético'], ['water', 'Água corporal'], ['bone', 'Massa óssea'], ['protein', 'Massa proteica']]) {
    if (bio[k] > 0) row([label, num(bio[k]), share(bio[k]), '-']);
  }

  // Barras "baixo | padrão | alto": os limites da faixa ficam nas divisões.
  const B = { x: LX + 28, low: 24, std: 20, high: 40 };
  const bars = (name, rows) => {
    y += 6; title(name); y += 2.5;
    rect(LX, y, 27.6, 5, TEAL);
    rect(B.x, y, B.low - 0.4, 5, GRAY); rect(B.x + B.low, y, B.std - 0.4, 5, TEAL); rect(B.x + B.low + B.std, y, B.high, 5, GRAY);
    text('Baixo', B.x + B.low / 2, y + 3.5, { align: 'center' });
    text('Padrão', B.x + B.low + B.std / 2, y + 3.5, { align: 'center', color: WHITE });
    text('Alto', B.x + B.low + B.std + B.high / 2, y + 3.5, { align: 'center' });
    y += 5.4;
    for (const [label, v, rg] of rows) {
      rect(LX, y, 27.6, 8, GRAY);
      text(label, LX + 2, y + 5, { size: 7.5, bold: true });
      const [lo, hi] = rg, over = Math.min(1, (v - hi) / hi) * (B.high - 12);
      const w = v < lo ? (v / lo) * B.low : v <= hi ? B.low + ((v - lo) / (hi - lo)) * B.std : B.low + B.std + Math.max(0, over);
      line(B.x, y + 3, B.x + B.low + B.std + B.high, y + 3);
      for (const [p, t] of [[B.low, lo], [B.low + B.std, hi]]) {
        line(B.x + p, y + 2.2, B.x + p, y + 3.8, SOFT);
        text(num(t), B.x + p, y + 1.9, { size: 5.5, color: SOFT, align: 'center' });
      }
      rect(B.x, y + 4.6, w, 1.8, TEAL);
      text(num(v), B.x + w + 1.2, y + 6.4, { size: 8, bold: true, color: [60, 175, 175] });
      line(LX, y + 8.1, LX + LW, y + 8.1);
      y += 8.5;
    }
  };
  if (r.fatRange) {
    bars('Análise de peso e gordura', [['Peso (kg)', a.weight, r.weightRange], ['Massa gorda (kg)', r.fatKg, r.fatKgRange]]);
    bars('Análise de obesidade', [['IMC (kg/m²)', r.bmi, [18.5, 24.9]], ['Gordura (%)', r.fatPct, r.fatRange]]);
  }

  /* perímetros: membros na figura, tronco na tabela */
  y += 6;
  title('Membros (cm)'); title('Tronco (cm)', LX + 74);
  const fy = y + 4, cx = LX + 34;
  body(doc, cx, fy, a.sex);
  text('D', cx - 12, fy + 3, { size: 7, bold: true, color: SOFT, align: 'center' });
  text('E', cx + 12, fy + 3, { size: 7, bold: true, color: SOFT, align: 'center' });
  const LIMBS = [['armRelaxed', 'Braço relaxado', 6, 8.6, 17], ['armFlexed', 'Braço contraído', 15, 8.8, 19], ['forearm', 'Antebraço', 24, 10.6, 27], ['thigh', 'Coxa', 36, 5, 40], ['calf', 'Panturrilha', 47, 4.6, 53]];
  for (const [k, label, ty, dx, py] of LIMBS) for (const side of ['R', 'L']) {
    const s = side === 'R' ? -1 : 1, x0 = cx + s * 34; // direita do aluno = esquerda da folha (de frente)
    const v = per[k + side];
    text(v > 0 ? num(v) : '-', x0, fy + ty, { size: 9, bold: true, align: s < 0 ? 'left' : 'right' });
    text(label, x0, fy + ty + 3.4, { size: 6, color: SOFT, align: s < 0 ? 'left' : 'right' });
    line(x0, fy + ty + 0.9, cx + s * 17, fy + ty + 0.9, SOFT, 0.15);
    line(cx + s * 17, fy + ty + 0.9, cx + s * dx, fy + py, SOFT, 0.15);
  }
  let ty = y + 5;
  for (const [k, label] of [['neck', 'Pescoço'], ['shoulder', 'Ombro'], ['chestRelaxed', 'Tórax relaxado'], ['chestInhaled', 'Tórax inspirado'], ['waist', 'Cintura'], ['abdomen', 'Abdome'], ['hip', 'Quadril'], ['wrist', 'Biestiloide'], ['elbow', 'Biepicôndilo umeral']]) {
    text(label, LX + 74, ty + 1.5, { size: 7.5 });
    text(per[k] > 0 ? num(per[k]) : '-', LX + LW, ty + 1.5, { bold: true, align: 'right' });
    line(LX + 74, ty + 3, LX + LW, ty + 3);
    ty += 5.6;
  }
  y = fy + 60;

  /* dobras cutâneas */
  y += 3; title('Dobras cutâneas (mm)'); y += 2.5;
  const names = foldsFor(a.method, a.sex);
  if (names.length) {
    const cells = [...names.map((k) => [FOLDS[k].label, num(a.folds[k])]), ['Soma', num(r.sum)], ['% gordura', num(r.fatPct)]];
    const w = LW / cells.length;
    cells.forEach(([h, v], i) => {
      rect(LX + i * w, y, w - 0.4, 5.2, TEAL); rect(LX + i * w, y + 5.5, w - 0.4, 6, GRAY);
      text(h, LX + i * w + w / 2, y + 3.6, { size: 7, color: WHITE, align: 'center' });
      text(v, LX + i * w + w / 2, y + 9.6, { size: 8.5, bold: true, align: 'center' });
    });
  } else text('Não medidas: % de gordura informado pela bioimpedância.', LX, y + 4, { color: SOFT });
  y += 12;

  /* ---------- coluna direita ---------- */
  const RX = 130, RW = 70;
  let ry = 34;
  const rTitle = (s) => { title(s, RX, ry); ry += 1.8; line(RX, ry, RX + RW, ry); ry += 4.6; };
  const kv = (k, v) => { text(k, RX, ry); text(v, RX + RW, ry, { align: 'right' }); ry += 4.8; };

  rTitle('Percentual de gordura');
  ry += 5;
  text(num(r.fatPct), RX, ry, { size: 26, bold: true, color: TEAL });
  doc.setFont('helvetica', 'bold').setFontSize(26);
  text('%', RX + doc.getTextWidth(num(r.fatPct)) + 1.5, ry, { size: 14 });
  if (r.fatLevel) text(r.fatLevel, RX + RW, ry, { size: 11, bold: true, align: 'right' });
  ry += 4.5;
  text(`Método: ${METHODS[a.method].label}`, RX, ry, { size: 6.5, color: SOFT }); ry += 3;
  if (r.fatRange) { text(`Faixa desejável para a idade: ${r.fatRange[0]}% a ${r.fatRange[1]}%`, RX, ry, { size: 6.5, color: SOFT }); ry += 3; }
  ry += 4;

  if (r.targetWeight) {
    rTitle('Controle de peso');
    kv('Peso-alvo (mantendo a massa livre)', `${num(r.targetWeight)} kg`);
    kv('Controle de peso', r.weightControl ? signed(r.weightControl, ' kg') : 'Manter');
    ry += 3;
  }

  const seg = (label, value, names2, active) => {
    rect(RX, ry - 3.4, RW, 12.6, [242, 242, 242]);
    text(label, RX + 1.5, ry); text(value, RX + RW - 1.5, ry, { bold: true, align: 'right' });
    const w = RW / names2.length;
    names2.forEach((n, i) => {
      rect(RX + i * w, ry + 2.4, w - 0.4, 1, i === active ? TEAL : [205, 205, 205]);
      text(n, RX + i * w + w / 2, ry + 6.8, { size: 6, bold: i === active, color: i === active ? INK : SOFT, align: 'center' });
    });
    ry += 14;
  };
  if (r.fatRange) {
    rTitle('Avaliação');
    const bmiN = ['Abaixo do peso', 'Peso normal', 'Sobrepeso', 'Obesidade'], lv = ['Baixo', 'Padrão', 'Alto'], rk = ['Baixo', 'Moderado', 'Alto', 'Muito alto'];
    seg('IMC', num(r.bmi), bmiN, bmiN.indexOf(r.bmiClass));
    seg('Percentual de gordura', `${num(r.fatPct)}%`, lv, lv.indexOf(r.fatLevel));
    if (r.rcqRisk) seg('Risco pela cintura/quadril', num(r.rcq, 2), rk, rk.indexOf(r.rcqRisk));
    ry += 1;
  }

  rTitle('Outros indicadores');
  kv('Taxa metabólica basal (estimada)', `${r.bmr} kcal`);
  if (!r.fatRange) kv('IMC', num(r.bmi));
  if (r.rcq && !r.rcqRisk) kv('Relação cintura/quadril', num(r.rcq, 2));
  if (bio.fatPct > 0 && a.method !== 'bio') kv('Gordura pela bioimpedância', `${num(bio.fatPct)}%`);
  if (bio.visceral > 0) kv('Gordura visceral (nível)', num(bio.visceral, 0));
  if (bio.metAge > 0) kv('Idade metabólica', `${num(bio.metAge, 0)} anos`);
  ry += 3;

  const diffs = [['armRelaxed', 'Braço relaxado'], ['forearm', 'Antebraço'], ['thigh', 'Coxa'], ['calf', 'Panturrilha']].filter(([k]) => per[k + 'R'] > 0 && per[k + 'L'] > 0);
  if (diffs.length) {
    rTitle('Diferença entre os lados');
    for (const [k, label] of diffs) {
      const d = Math.round((per[k + 'R'] - per[k + 'L']) * 10) / 10;
      kv(label, d ? `${num(Math.abs(d))} cm (${d > 0 ? 'direita' : 'esquerda'} maior)` : 'Iguais');
    }
    ry += 3;
  }

  if (prev) {
    const p = evaluate(prev);
    rTitle(`Evolução desde ${dateBr(prev.date)}`);
    kv('Peso', signed(a.weight - prev.weight, ' kg'));
    if (p.fatPct != null) {
      kv('Massa gorda', signed(r.fatKg - p.fatKg, ' kg'));
      kv('Massa livre de gordura', signed(r.leanKg - p.leanKg, ' kg'));
      if (prev.method !== a.method) { text('Métodos diferentes: compare com cautela.', RX, ry - 1, { size: 6, color: SOFT }); ry += 3; }
    }
    ry += 3;
  }

  // Só entra se couber na página (as demais seções são mais importantes).
  if (ry + 6.5 + EXERCISES.length * 4.2 + 3 < 274) {
    rTitle('Gasto em exercícios (30 min)');
    for (const [n, k] of EXERCISES) { text(n, RX, ry); text(`${Math.round(a.weight * k)} kcal`, RX + RW, ry, { align: 'right' }); ry += 4.2; }
  }

  /* ---------- rodapé ---------- */
  y = 278;
  if (a.note) {
    doc.setFont('helvetica', 'normal').setFontSize(7);
    const lines = doc.splitTextToSize(`Observações: ${latin(a.note.replace(/\s+/g, ' '))}`, 190).slice(0, 3);
    lines.forEach((l, i) => text(l, 10, y + i * 3, { size: 7 }));
  }
  line(10, 287, 200, 287);
  text(`Avaliador(a): ${a.evaluator || '-'}`, 10, 290.5, { size: 7, max: 80 });
  text('* Massa livre de gordura. Valores estimados. Não substituem avaliação médica ou nutricional.', 200, 290.5, { size: 6.5, color: SOFT, align: 'right' });

  const slug = latin(a.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'aluno';
  return new File([doc.output('blob')], `avaliacao-${slug}-${a.date}.pdf`, { type: 'application/pdf' });
}

// Silhueta simples (de frente), com ~58 mm de altura a partir de y.
function body(doc, cx, y, sex) {
  const f = sex === 'f', sh = f ? 6.2 : 7.4, wa = f ? 4 : 5, hp = f ? 6 : 5.4;
  doc.setFillColor(...TEAL).setDrawColor(...TEAL).setLineCap('round').setLineJoin('round');
  doc.ellipse(cx, y + 4, 2.9, 3.7, 'F');
  doc.rect(cx - 1.3, y + 7, 2.6, 3, 'F');
  const limb = (w, ...p) => { doc.setLineWidth(w); for (let i = 2; i < p.length; i += 2) doc.line(p[i - 2], p[i - 1], p[i], p[i + 1]); };
  doc.setLineWidth(1.4);
  doc.lines([[sh * 2, 0], [wa - sh, 12], [hp - wa, 7], [-hp * 2, 0], [hp - wa, -7]], cx - sh, y + 10.5, [1, 1], 'FD', true);
  for (const s of [-1, 1]) {
    limb(3, cx + s * (sh + 0.3), y + 11.8, cx + s * (sh + 1.8), y + 20.5);
    limb(2.3, cx + s * (sh + 1.8), y + 20.5, cx + s * (sh + 3.6), y + 30.5);
    limb(4.8, cx + s * (hp - 2.4), y + 31, cx + s * 3.4, y + 42);
    limb(3.4, cx + s * 3.4, y + 43, cx + s * 3.3, y + 56);
  }
  doc.setLineCap('butt');
}
