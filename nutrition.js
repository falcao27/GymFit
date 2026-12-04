// Cálculo de metas e montagem do plano alimentar diário.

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

// Valores aproximados por 100 g (base: Tabela TACO / USDA).
export const FOODS = [
  ['Arroz branco cozido', 128, 2.5, 28.1, 0.2],
  ['Arroz integral cozido', 124, 2.6, 25.8, 1.0],
  ['Feijão carioca cozido', 76, 4.8, 13.6, 0.5],
  ['Feijão preto cozido', 77, 4.5, 14.0, 0.5],
  ['Batata-doce cozida', 77, 0.6, 18.4, 0.1],
  ['Batata inglesa cozida', 52, 1.2, 11.9, 0.0],
  ['Mandioca cozida', 125, 0.6, 30.1, 0.3],
  ['Macarrão cozido', 157, 5.8, 30.9, 0.9],
  ['Cuscuz de milho cozido', 113, 2.2, 25.3, 0.7],
  ['Pão francês', 300, 8.0, 58.6, 3.1],
  ['Pão integral', 253, 9.4, 49.9, 3.7],
  ['Aveia em flocos', 394, 13.9, 66.6, 8.5],
  ['Tapioca (goma)', 240, 0.0, 59.5, 0.0],
  ['Granola', 420, 10.0, 64.0, 14.0],
  ['Peito de frango grelhado', 159, 32.0, 0.0, 2.5],
  ['Patinho grelhado', 219, 35.9, 0.0, 7.3],
  ['Carne moída refogada', 212, 26.7, 0.0, 10.9],
  ['Tilápia grelhada', 128, 26.2, 0.0, 2.7],
  ['Atum em água', 118, 26.0, 0.0, 1.0],
  ['Ovo cozido', 146, 13.3, 0.6, 9.5],
  ['Clara de ovo cozida', 52, 10.9, 0.7, 0.2],
  ['Whey protein', 400, 80.0, 8.0, 6.0],
  ['Iogurte natural', 51, 4.1, 1.9, 3.0],
  ['Leite desnatado', 35, 3.4, 5.0, 0.1],
  ['Leite integral', 60, 3.0, 4.7, 3.2],
  ['Queijo minas frescal', 264, 17.4, 3.2, 20.2],
  ['Queijo cottage', 98, 11.1, 3.4, 4.3],
  ['Banana prata', 98, 1.3, 26.0, 0.1],
  ['Maçã', 56, 0.3, 15.2, 0.0],
  ['Mamão', 40, 0.5, 10.4, 0.1],
  ['Morango', 30, 0.9, 6.8, 0.3],
  ['Laranja', 46, 1.0, 11.5, 0.1],
  ['Abacate', 96, 1.2, 6.0, 8.4],
  ['Brócolis cozido', 25, 2.1, 4.4, 0.5],
  ['Salada (folhas e legumes)', 20, 1.2, 3.8, 0.2],
  ['Tomate', 15, 1.1, 3.1, 0.2],
  ['Cenoura crua', 34, 1.3, 7.7, 0.2],
  ['Azeite de oliva', 884, 0.0, 0.0, 100.0],
  ['Pasta de amendoim', 588, 25.0, 20.0, 50.0],
  ['Castanha-do-pará', 643, 14.5, 15.1, 63.5],
  ['Mel', 309, 0.4, 84.0, 0.0],
].map(([name, kcal, p, c, f]) => ({ name, kcal, p, c, f }));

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
const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'e', 'a', 'o', 'no', 'na', 'em', 'ao']);
const FOOD_TOKENS = FOODS.map((f) => ({ f, t: norm(f.name).split(/\s+/).filter(Boolean) }));

/** Acha o alimento da tabela cujo nome contém todas as palavras digitadas (ex.: "frango grelhado"). */
export function matchFood(text) {
  const q = norm(text).split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w) && !/^\d/.test(w));
  if (!q.length) return null;
  let best = null;
  for (const { f, t } of FOOD_TOKENS) {
    const ok = q.every((w) => t.some((n) => n.startsWith(w) || (w.length >= 4 && w.startsWith(n) && n.length >= 3)));
    if (ok && (!best || t.length < best.t.length)) best = { f, t }; // o nome mais simples ganha
  }
  return best?.f || null;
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
      if (m) grams = parseFloat(m[1].replace(',', '.')) * (m[2]?.toLowerCase() === 'kg' ? 1000 : 1);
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
  for (const [key, s] of Object.entries(SLOTS)) {
    const pick = (arr, salt) => arr[(hash(dateKey + key + salt) + variant) % arr.length];
    let remP = targets.protein * s.share, remC = targets.carbs * s.share, remF = targets.fat * s.share;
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
    // Se a porção de proteína bateu no limite, completa com uma fonte extra.
    if (remP > 8 && s.boost) {
      const bf = food(pick(s.boost, 'b'));
      add(bf, Math.min(maxG(bf), remP / bf.p * 100));
    }
    if (s.fat.length && remF > 3) {
      const ff = food(pick(s.fat, 'f'));
      add(ff, Math.min(maxG(ff), remF / ff.f * 100));
    }
    plan.push({ slot: key, label: s.label, items, total: sumItems(items) });
  }
  return plan;
}
