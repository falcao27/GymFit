// Cálculo de metas e montagem do plano alimentar diário.
import { FOOD_ROWS } from './foods.js';

export const ACTIVITY = {
  sedentario: { label: 'Sedentário (pouco ou nenhum exercício)', f: 1.2 },
  leve: { label: 'Leve (treino 1–3x/semana)', f: 1.375 },
  moderado: { label: 'Moderado (treino 3–5x/semana)', f: 1.55 },
  alto: { label: 'Alto (treino 6–7x/semana)', f: 1.725 },
  atleta: { label: 'Muito alto (2x/dia ou trabalho físico)', f: 1.9 },
};

// kcalAdj: ajuste sobre o gasto total. prot/fat em g por kg de peso.
export const GOALS = {
  perder: { label: 'Perder gordura', kcalAdj: -0.2, prot: 2.2, fat: 0.8 },
  manter: { label: 'Manter peso / recomposição', kcalAdj: 0, prot: 1.8, fat: 0.9 },
  ganhar: { label: 'Ganhar massa muscular', kcalAdj: 0.1, prot: 2.0, fat: 1.0 },
};

export function calcTargets(p) {
  const w = +p.weight, h = +p.height, age = +p.age;
  if (!w || !h || !age || !p.sex || !ACTIVITY[p.activity] || !GOALS[p.goal]) return null;
  // Mifflin-St Jeor
  const bmr = 10 * w + 6.25 * h - 5 * age + (p.sex === 'm' ? 5 : -161);
  const tdee = bmr * ACTIVITY[p.activity].f;
  const g = GOALS[p.goal];
  const floor = p.sex === 'm' ? 1500 : 1200;
  const kcal = Math.max(floor, Math.round(tdee * (1 + g.kcalAdj) / 10) * 10);
  // Com sobrepeso (IMC > 27), proteína/gordura por kg usam o peso ajustado,
  // senão as metas ficam exageradas.
  const hm = h / 100;
  const refW = w / (hm * hm) > 27 ? 25 * hm * hm + 0.25 * (w - 25 * hm * hm) : w;
  const protein = Math.round(refW * g.prot);
  const fat = Math.round(refW * g.fat);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return {
    bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, protein, carbs, fat,
    water: Math.round(w * 35 / 100) / 10, // litros
  };
}

// Alimentos por 100 g (a lista fica em foods.js).
export const FOODS = FOOD_ROWS.map(([name, kcal, p, c, f]) => ({ name, kcal, p, c, f }));

export const food = (name) => FOODS.find((f) => f.name === name);

export function itemFromFood(f, grams) {
  const k = grams / 100;
  return {
    name: f.name, grams,
    kcal: Math.round(f.kcal * k), p: r1(f.p * k), c: r1(f.c * k), f: r1(f.f * k),
  };
}

export function sumItems(items) {
  return items.reduce(
    (a, i) => ({ kcal: a.kcal + (+i.kcal || 0), p: a.p + (+i.p || 0), c: a.c + (+i.c || 0), f: a.f + (+i.f || 0) }),
    { kcal: 0, p: 0, c: 0, f: 0 }
  );
}

/* ---------- Descrição "alimento + gramas" → itens ---------- */
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ');
const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'no', 'na', 'em', 'ao', 'file']);
// Ignora plural e gênero: "ovos" = "ovo", "pães" = "pão", "assada" = "assado", "crua" = "cru".
const stem = (w) => (w.length > 3 ? w.replace(/(oes|aes)$/, 'ao').replace(/s$/, '') : w).replace(/(ad|id|it)[oa]$/, '$1').replace(/^crua$/, 'cru');
// "com X" e "sem X" viram uma palavra só: "pão com queijo" não é "pão de queijo", "sem pele" não é "com pele".
export const foodWords = (s) => norm(s).replace(/contra file/g, 'contrafile').replace(/\b(com|sem)\s+(?=[a-z])/g, '$1').split(/\s+/)
  .filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d/.test(w)).map(stem);
const words = foodWords;
const key = (s) => words(s).join(' ');
const FOOD_WORDS = FOODS.map((f) => ({ f, t: words(f.name) }));

// Nome curto do dia a dia → alimento da tabela (o tipo mais comum).
const COMMON = new Map(Object.entries({
  arroz: 'Arroz branco cozido', feijão: 'Feijão carioca cozido', macarrão: 'Macarrão cozido', massa: 'Macarrão cozido', espaguete: 'Macarrão cozido', miojo: 'Macarrão instantâneo seco',
  pão: 'Pão francês', 'pão de sal': 'Pão francês', 'pão de forma integral': 'Pão integral', cuscuz: 'Cuscuz de milho cozido', aveia: 'Aveia em flocos', milho: 'Milho verde em conserva', 'milho verde': 'Milho verde em conserva',
  batata: 'Batata inglesa cozida', aipim: 'Mandioca cozida', macaxeira: 'Mandioca cozida', mandioca: 'Mandioca cozida', 'aipim frito': 'Mandioca frita', 'batata baroa': 'Mandioquinha cozida', farofa: 'Farofa pronta',
  tapioca: 'Tapioca (goma)', goma: 'Tapioca (goma)', cenoura: 'Cenoura crua', beterraba: 'Beterraba cozida', abóbora: 'Abóbora cabotiá cozida', jerimum: 'Abóbora cabotiá cozida', abobrinha: 'Abobrinha cozida',
  couve: 'Couve refogada', brócolis: 'Brócolis cozido', salada: 'Salada (folhas e legumes)', pimentão: 'Pimentão verde', azeitona: 'Azeitona verde',
  banana: 'Banana prata', mamão: 'Mamão', 'mamão papaia': 'Mamão', manga: 'Manga haden', mexerica: 'Tangerina', bergamota: 'Tangerina', ponkan: 'Tangerina', uvas: 'Uva', pêra: 'Pera',
  frango: 'Peito de frango grelhado', 'frango grelhado': 'Peito de frango grelhado', 'peito de frango': 'Peito de frango grelhado', 'frango cru': 'Peito de frango cru', 'frango desfiado': 'Peito de frango cozido',
  patinho: 'Patinho grelhado', 'carne moída': 'Carne moída refogada', alcatra: 'Alcatra grelhada', hambúrguer: 'Hambúrguer bovino grelhado', linguiça: 'Linguiça de porco grelhada', 'linguiça toscana': 'Linguiça de porco grelhada',
  charque: 'Charque cozido', tilápia: 'Tilápia grelhada', atum: 'Atum em água', camarão: 'Camarão cozido', bisteca: 'Bisteca de porco grelhada',
  ovo: 'Ovo cozido', clara: 'Clara de ovo cozida', gema: 'Gema de ovo cozida', omelete: 'Omelete de queijo', leite: 'Leite integral', 'leite em pó': 'Leite em pó integral', iogurte: 'Iogurte natural',
  'queijo branco': 'Queijo minas frescal', 'queijo minas': 'Queijo minas frescal', cottage: 'Queijo cottage', mussarela: 'Queijo mussarela', muçarela: 'Queijo mussarela', mozarela: 'Queijo mussarela', 'queijo muçarela': 'Queijo mussarela',
  parmesão: 'Queijo parmesão', ricota: 'Queijo ricota', presunto: 'Presunto sem gordura', whey: 'Whey protein', amendoim: 'Amendoim torrado', 'castanha do brasil': 'Castanha-do-pará', noz: 'Nozes',
  azeite: 'Azeite de oliva', óleo: 'Óleo de soja', açúcar: 'Açúcar refinado', chocolate: 'Chocolate ao leite', achocolatado: 'Achocolatado em pó', nescau: 'Achocolatado em pó', 'café preto': 'Café', 'café sem açúcar': 'Café',
  coca: 'Refrigerante de cola', 'coca cola': 'Refrigerante de cola', guaraná: 'Refrigerante de guaraná', estrogonofe: 'Estrogonofe de frango', strogonoff: 'Estrogonofe de frango', coxinha: 'Coxinha de frango',
}).map(([k, v]) => [key(k), v]));
// Vagos demais para chutar (as calorias mudam muito).
const VAGUE = new Set(['pasta', 'bife', 'peito', 'carne', 'castanha', 'queijo', 'doce', 'bolo', 'biscoito', 'bolacha', 'molho', 'creme', 'suco', 'caldo', 'polpa', 'farinha', 'água', 'conserva', 'file'].map(stem).map((w) => norm(w)));
const close = (list) => { const k = list.map((x) => x.f.kcal), lo = Math.min(...k), hi = Math.max(...k); return hi - lo <= 10 || hi <= lo * 1.15; };

/**
 * Acha o alimento da tabela. Na dúvida devolve null (o alimento vai para a IA) em vez de dar um palpite:
 * - todas as palavras digitadas precisam existir, inteiras, no nome ("melancia" não é "mel");
 * - a primeira palavra do nome precisa ter sido digitada ("água" não é "Atum em água");
 * - alimento cru só se a pessoa escreveu "cru";
 * - se sobrar mais de uma opção, só aceita quando as calorias são parecidas.
 */
export function matchFood(text) {
  const q = words(text);
  if (!q.length) return null;
  const exact = FOOD_WORDS.find(({ t }) => t.length === q.length && q.every((w) => t.includes(w)));
  const usual = COMMON.get(q.join(' '));
  if (usual) return food(usual);
  if (exact) return exact.f;
  if (q.length === 1 && VAGUE.has(q[0])) return null;
  const found = FOOD_WORDS.filter(({ t }) => q.includes(t[0]) && q.every((w) => t.includes(w)) && (!t.includes('cru') || q.includes('cru')));
  if (!found.length) return null;
  // "batata cozida": entre as opções está o tipo mais comum (inglesa).
  const def = found.find((x) => x.f.name === COMMON.get(x.t[0]));
  if (def) return def.f;
  return close(found) ? found.sort((a, b) => a.t.length - b.t.length)[0].f : null;
}

/**
 * "Arroz 120 g\nFrango grelhado 150g; feijão 80g" → [{ text, name, grams }].
 * grams = null quando a linha não tem um peso em gramas (ex.: "2 ovos").
 */
export function parseFoodLines(text) {
  return String(text || '')
    .split(/\n|;|,(?!\d)/)
    .map((l) => l.trim().replace(/^[-•*]\s*/, ''))
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grs|gramas?)\b/i) || line.match(/(\d+(?:[.,]\d+)?)\s*(kg)\b/i);
      let grams = null;
      const kg = m?.[2]?.toLowerCase() === 'kg';
      // "1.500 g" é mil e quinhentos (ponto de milhar); "1.500 kg" é um quilo e meio.
      if (m) grams = parseFloat(!kg && /^\d{1,3}\.\d{3}$/.test(m[1]) ? m[1].replace('.', '') : m[1].replace(',', '.')) * (kg ? 1000 : 1);
      const name = m ? line.replace(m[0], '').replace(/\s*[-:=]\s*$|^\s*[-:=]\s*/g, '').replace(/\s+de\s*$/i, '').trim() : line;
      return { text: line, name: name || line, grams: grams > 0 ? Math.round(grams) : null };
    });
}

/** Situação das calorias do dia em relação à meta (faixa de ±10%). */
export function kcalStatus(kcal, target) {
  if (!target) return { key: 'none', diff: 0 };
  if (!(kcal > 0)) return { key: 'none', diff: -target };
  const diff = Math.round(kcal - target);
  if (kcal < target * 0.9) return { key: 'under', diff };
  if (kcal > target * 1.1) return { key: 'over', diff };
  return { key: 'ok', diff };
}

const r1 = (n) => Math.round(n * 10) / 10;
const r5 = (n) => Math.round(n / 5) * 5;

// Estrutura das refeições: % das metas do dia + opções de alimentos.
export const SLOTS = {
  cafe: {
    label: 'Café da manhã', share: 0.25,
    protein: ['Ovo cozido', 'Iogurte natural', 'Queijo cottage'],
    carb: ['Pão integral', 'Aveia em flocos', 'Tapioca (goma)', 'Cuscuz de milho cozido', 'Pão francês'],
    fixed: [[['Banana prata', 'Mamão', 'Morango', 'Maçã'], 100]],
    boost: ['Whey protein', 'Clara de ovo cozida'],
    fat: [],
  },
  almoco: {
    label: 'Almoço', share: 0.35,
    protein: ['Peito de frango grelhado', 'Patinho grelhado', 'Tilápia grelhada', 'Carne moída refogada'],
    carb: ['Arroz branco cozido', 'Arroz integral cozido', 'Batata-doce cozida', 'Macarrão cozido'],
    fixed: [[['Feijão carioca cozido', 'Feijão preto cozido'], 100], [['Salada (folhas e legumes)'], 150]],
    fat: ['Azeite de oliva'],
  },
  lanche: {
    label: 'Lanche', share: 0.15,
    protein: ['Whey protein', 'Iogurte natural', 'Queijo cottage'],
    carb: ['Banana prata', 'Aveia em flocos', 'Pão integral', 'Maçã'],
    fixed: [],
    boost: ['Whey protein'],
    fat: ['Pasta de amendoim', 'Castanha-do-pará'],
  },
  jantar: {
    label: 'Jantar', share: 0.25,
    protein: ['Peito de frango grelhado', 'Tilápia grelhada', 'Patinho grelhado', 'Atum em água'],
    carb: ['Batata-doce cozida', 'Arroz branco cozido', 'Mandioca cozida', 'Batata inglesa cozida'],
    fixed: [[['Brócolis cozido', 'Salada (folhas e legumes)'], 120]],
    fat: ['Azeite de oliva', 'Abacate'],
  },
};

// Porções máximas realistas por refeição (g).
const MAX_G = {
  'Iogurte natural': 250, 'Ovo cozido': 150, 'Queijo cottage': 200, 'Whey protein': 40, 'Clara de ovo cozida': 200,
  'Patinho grelhado': 250, 'Carne moída refogada': 250, 'Atum em água': 170,
  'Pão integral': 100, 'Pão francês': 100, 'Aveia em flocos': 80, 'Tapioca (goma)': 100, 'Granola': 60,
  'Banana prata': 200, 'Maçã': 200, 'Cuscuz de milho cozido': 250,
  'Azeite de oliva': 20, 'Pasta de amendoim': 30, 'Castanha-do-pará': 30, 'Abacate': 120,
};
const maxG = (f) => MAX_G[f.name] ?? 350;

function hash(str) {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// Monta o plano do dia; `variant` muda as escolhas de alimentos.
export function buildPlan(targets, dateKey, variant = 0) {
  const plan = [];
  let left = { p: 0, c: 0, f: 0 }; // o que faltou (ou sobrou) numa refeição é compensado na próxima
  for (const [key, s] of Object.entries(SLOTS)) {
    const pick = (arr, salt) => arr[(hash(dateKey + key + salt) + variant) % arr.length];
    let remP = targets.protein * s.share + left.p, remC = targets.carbs * s.share + left.c, remF = targets.fat * s.share + left.f;
    const items = [];
    const add = (f, g) => {
      g = r5(g);
      if (g < 5) return;
      const it = itemFromFood(f, g);
      items.push(it);
      remP -= it.p; remC -= it.c; remF -= it.f;
    };
    for (const [opts, grams] of s.fixed) add(food(pick(opts, 'fx' + grams)), grams);
    // Resolve juntos os gramas da fonte de proteína (g1) e de carboidrato (g2):
    //   p1*g1 + p2*g2 = remP ;  c1*g1 + c2*g2 = remC   (valores por grama)
    const pf = food(pick(s.protein, 'p'));
    const cf = food(pick(s.carb, 'c'));
    const p1 = pf.p / 100, c1 = pf.c / 100, p2 = cf.p / 100, c2 = cf.c / 100;
    const det = p1 * c2 - p2 * c1;
    let g1 = det ? (Math.max(0, remP) * c2 - p2 * Math.max(0, remC)) / det : 0;
    g1 = Math.min(maxG(pf), Math.max(0, g1));
    add(pf, g1);
    add(cf, Math.min(maxG(cf), Math.max(0, remC) / cf.c * 100));
    // Porção de carboidrato no limite (metas altas): completa com outras fontes da mesma refeição.
    const start = s.carb.indexOf(cf.name);
    for (let i = 1; i < s.carb.length && remC > 10; i++) {
      const xf = food(s.carb[(start + i) % s.carb.length]);
      add(xf, Math.min(maxG(xf), remC / xf.c * 100));
    }
    // Se a porção de proteína bateu no limite, completa com uma fonte extra.
    if (remP > 8 && s.boost) {
      const bf = food(pick(s.boost, 'b'));
      add(bf, Math.min(maxG(bf), remP / bf.p * 100));
    }
    if (s.fat.length && remF > 3) {
      const ff = food(pick(s.fat, 'f'));
      add(ff, Math.min(maxG(ff), remF / ff.f * 100));
    }
    left = { p: remP, c: remC, f: remF };
    plan.push({ slot: key, label: s.label, items, total: sumItems(items) });
  }
  return plan;
}
