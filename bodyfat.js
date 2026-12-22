// Percentual de gordura pelo adipômetro (dobras cutâneas).
//
// Fonte: tabelas do manual "Skinfold Caliper - A Body Fat Tester" (quadros 1 a 6),
// baseadas em Durnin & Womersley (4 dobras ou só tríceps) e Jackson & Pollock (3 dobras).
// Cada linha: [soma das dobras em mm, % de gordura em cada faixa de idade].
//
// O manual tem células com erro de impressão (fogem da curva da própria coluna; em algumas o %
// chega a cair quando a dobra aumenta). Elas estão corrigidas aqui e marcadas com "impresso".
// tests/bodyfat.test.mjs confere todas as células contra a curva. Não altere sem rodar os testes.
export const TABLES = {
  // Quadro 1: homens, soma de 4 dobras
  dw4m: [
    [16, 5.5, 9.3, 9.5, 9.7], // impresso: 6.7 (coluna 1)
    [18, 6.9, 10.8, 10.9, 11], // impresso: 7.9 (coluna 1)
    [20, 8.1, 12, 12.2, 12.5],
    [22, 9.2, 13, 13.5, 13.9],
    [24, 10.2, 13.9, 14.6, 15.1],
    [26, 11.2, 14.7, 15.7, 16.3],
    [28, 12.1, 15.5, 16.7, 17.4],
    [30, 12.9, 16.2, 17.6, 18.5],
    [35, 14.7, 17.8, 19.7, 20.8],
    [40, 16.3, 19.2, 21.5, 22.8],
    [45, 17.7, 20.4, 23.1, 24.7],
    [50, 19, 21.5, 24.6, 26.3],
    [55, 20.2, 22.5, 25.9, 27.8],
    [60, 21.2, 23.5, 27.1, 29.1],
    [65, 22.2, 24.3, 28.2, 30.4],
    [70, 23.2, 25.1, 29.3, 31.5],
    [75, 24, 25.9, 30.2, 32.6],
    [80, 24.8, 26.6, 31.2, 33.7],
    [85, 25.6, 27.6, 32.1, 34.6],
    [90, 26.3, 28.3, 32.9, 35.5],
    [95, 27, 29, 33.8, 36.5],
    [100, 27.6, 29.7, 34.5, 37.3],
    [110, 28.8, 30.9, 35.8, 38.8],
    [120, 29.9, 32, 37.1, 40.2],
    [130, 31, 33, 38.2, 41.5],
    [140, 31.9, 34, 39.4, 42.8],
    [150, 32.8, 34.8, 40.4, 43.9], // impresso: 45.0 (coluna 4)
    [160, 33.6, 35.7, 41.4, 45],
    [170, 34.4, 36.5, 42.3, 46], // impresso: 34.6 (coluna 1)
    [180, 35.2, 37.2, 43.1, 47],
    [190, 35.9, 37.9, 43.9, 47.9],
    [200, 36.5, 38.6, 44.7, 48.8],
  ],
  // Quadro 2: mulheres, soma de 4 dobras
  dw4f: [
    [14, 9.4, 12.7, 15.6, 17],
    [16, 11.2, 14.3, 17.2, 18.6],
    [18, 12.7, 15.7, 18.5, 20.1],
    [20, 14.1, 17, 19.8, 21.4],
    [22, 15.4, 18.1, 20.9, 22.6],
    [24, 16.5, 19.2, 22, 23.7],
    [26, 17.6, 20.1, 22.9, 24.8],
    [28, 18.6, 21.1, 23.8, 25.7],
    [30, 19.5, 21.9, 24.6, 26.6],
    [35, 21.6, 23.8, 26.5, 28.6], // impresso: 27.2 (coluna 3)
    [40, 23.4, 25.5, 28.1, 30.3],
    [45, 25, 27, 29.6, 31.9],
    [50, 26.5, 28.3, 30.9, 33.2],
    [55, 27.8, 29.5, 32.1, 34.6],
    [60, 29.1, 30.6, 33.2, 35.7],
    [65, 30.2, 31.6, 34.2, 36.7],
    [70, 31.2, 32.6, 35.1, 37.7],
    [75, 32.2, 33.5, 36.3, 38.6],
    [80, 33.1, 34.3, 37.5, 39.5],
    [85, 34, 35.2, 38.4, 40.4],
    [90, 34.8, 36, 39.1, 41.1],
    [95, 35.6, 36.7, 39.9, 41.9],
    [100, 36.3, 37.4, 40.6, 42.6], // impresso: 38.4 (coluna 2)
    [110, 37.7, 38.7, 41.8, 43.9],
    [120, 39, 39.9, 43, 45.1],
    [130, 40.2, 41.1, 44.1, 46.2],
    [140, 41.3, 42.1, 45.1, 47.3],
    [150, 42.3, 43.1, 46, 48.2],
    [160, 43.2, 44, 46.9, 49.1],
    [170, 44.1, 44.8, 47.8, 50], // impresso: 44.6 (coluna 1), 45.1 (coluna 2)
    [180, 45, 45.6, 48.5, 50.8],
    [190, 45.8, 46.4, 49.3, 51.6],
    [200, 46.6, 47.1, 50, 52.3],
  ],
  // Quadro 3: homens, só tríceps
  dw1m: [
    [3, null, null, 12.1],
    [4, null, 14.4, 15.7],
    [5, null, 16.6, 18.6],
    [6, 10.8, 18.6, 20.9],
    [7, 12.5, 20.2, 22.9],
    [8, 13.9, 21.5, 24.6],
    [9, 15.2, 22.6, 26.2],
    [10, 16.4, 23.6, 27.6],
    [11, 17.4, 24.5, 28.8],
    [12, 18.4, 25.3, 30], // impresso: 26.3 (coluna 2)
    [13, 19.3, 26.1, 31.1],
    [14, 20.1, 26.8, 32.1],
    [15, 20.9, 27.5, 33],
    [16, 21.6, 28.1, 33.9],
    [17, 22.3, 28.7, 34.7],
    [18, 22.9, 29.2, 35.5],
    [19, 23.5, 29.8, 36.2],
    [20, 24.1, 30.3, 36.9],
    [22, 25.2, 31.2, 38.2],
    [24, 26.2, 32.1, 39.5],
    [26, 27.1, 32.9, 40.6],
    [28, 28, 33.6, 41.6],
    [30, 28.8, 34.3, 42.6],
    [32, 29.5, 34.9, 43.5],
    [34, 30.3, 35.5, 44.3],
    [36, 30.9, 36.1, 45.2],
    [38, 31.6, 36.7, 45.9],
    [40, 32.2, 37.2, 46.7],
    [45, 33.6, 38.4, 48.4],
    [50, 34.8, 39.4, 49.9],
    [55, 35.9, 40.4, 51.3],
    [60, 37, 41.3, 52.5],
    [65, 37.9, 42.1, 53.7],
    [70, 38.8, 42.9, 54.8],
    [75, 39.7, 43.6, 55.8],
    [80, 40.5, 44.3, 56.8],
  ],
  // Quadro 4: mulheres, só tríceps
  dw1f: [
    [4, null, 11.2, 12.6],
    [5, 10.8, 14, 15.8],
    [6, 13.3, 16.4, 18.4],
    [7, 15.3, 18.5, 20.7],
    [8, 17.2, 20.2, 22.7],
    [9, 18.8, 21.8, 24.5],
    [10, 20.2, 23.2, 26.1],
    [11, 21.5, 24.5, 27.5],
    [12, 22.8, 25.7, 28.8],
    [13, 23.9, 26.8, 30.1],
    [14, 24.9, 27.8, 31.2],
    [15, 25.9, 28.8, 32.3],
    [16, 26.8, 29.7, 33.3],
    [17, 27.7, 30.5, 34.2],
    [18, 28.5, 31.3, 35.1],
    [19, 29.3, 32.1, 36],
    [20, 30, 32.8, 36.8],
    [22, 31.4, 34.1, 38.3],
    [24, 32.6, 35.4, 39.7],
    [26, 33.8, 36.5, 41.1],
    [28, 34.9, 37.6, 42.2],
    [30, 35.9, 38.6, 43.3],
    [32, 36.9, 39.5, 44.4],
    [34, 37.8, 40.4, 45.3],
    [36, 38.6, 41.2, 46.3],
    [38, 39.4, 42, 47.2],
    [40, 40.2, 42.8, 48],
    [45, 42, 44.5, 50],
    [50, 43.6, 46.1, 51.8],
    [55, 45, 47.5, 53.4],
    [60, 46.3, 48.8, 54.8],
    [65, 47.6, 50, 56.2],
    [70, 48.7, 51.1, 57.5],
    [75, 49.8, 52.2, 58.7],
    [80, 50.8, 53.1, 59.8],
  ],
  // Quadro 5: homens, soma de 3 dobras
  jp3m: [
    [9, 1.6, 2.7, 3.7, 4.8, 5.5],
    [12, 2.7, 3.6, 4.7, 5.8, 6.5],
    [15, 3.5, 4.6, 5.7, 6.8, 7.4],
    [18, 4.5, 5.6, 6.7, 7.7, 8.4],
    [21, 5.5, 6.6, 7.6, 8.7, 9.4],
    [24, 6.4, 7.5, 8.6, 9.7, 10.4],
    [27, 7.4, 8.5, 9.6, 10.7, 11.3],
    [30, 8.3, 9.4, 10.4, 11.6, 12.3],
    [33, 9.2, 10.3, 11.4, 12.6, 13.2],
    [36, 10.2, 11.3, 12.4, 13.5, 14.1],
    [39, 11.1, 12.2, 13.3, 14.4, 15.1],
    [42, 12, 13.1, 14.2, 15.3, 16],
    [45, 12.9, 14, 15.1, 16.2, 16.9],
    [48, 13.7, 14.9, 16, 17.1, 17.8],
    [51, 14.6, 15.7, 16.9, 18, 18.7],
    [54, 15.5, 16.6, 17.7, 18.9, 19.6],
    [57, 16.3, 17.5, 18.6, 19.8, 20.3],
    [60, 17.2, 18.3, 19.5, 20.6, 21.2],
    [63, 18, 19.2, 20.3, 21.5, 22.1],
    [66, 18.8, 20, 21.2, 22.3, 23], // impresso: 21.7 (coluna 3)
    [69, 19.7, 20.8, 22, 23.1, 23.8],
    [72, 20.5, 21.6, 22.8, 23.9, 24.6], // impresso: 23.8 (coluna 3)
    [75, 21.3, 22.4, 23.6, 24.7, 25.3],
    [78, 22, 23.2, 24.4, 25.5, 26.1],
    [81, 22.8, 24, 25.2, 26.3, 27],
    [84, 23.6, 24.7, 25.9, 27.1, 27.8], // impresso: 26.1 (coluna 4)
    [87, 24.3, 25.5, 26.7, 27.9, 28.5],
    [90, 25.1, 26.3, 27.4, 28.6, 29.3],
    [93, 25.8, 27, 28.2, 29.4, 30.1],
    [96, 26.5, 27.7, 28.9, 30.1, 30.8],
    [99, 27.2, 28.4, 29.7, 30.8, 31.5],
    [102, 27.9, 29.1, 30.3, 31.5, 32.1], // impresso: 29.7 (coluna 2)
    [105, 28.6, 29.8, 31, 32.2, 32.9],
    [108, 29.3, 30.5, 31.7, 32.9, 33.5],
  ],
  // Quadro 6: mulheres, soma de 3 dobras
  jp3f: [
    [24, 11, 11.7, 12.2, 12.8, 13.2], // impresso: 12.1 (coluna 1), 12.6 (coluna 2), 13.3 (coluna 3), 13.9 (coluna 4), 14.3 (coluna 5)
    [27, 12.1, 12.7, 13.2, 13.9, 14.3],
    [30, 13.3, 13.9, 14.5, 15.1, 15.5],
    [33, 14.4, 15, 15.6, 16.2, 16.6],
    [36, 15.5, 16.1, 16.7, 17.3, 17.7],
    [39, 16.5, 17.1, 17.8, 18.4, 18.8],
    [42, 17.6, 18.2, 18.8, 19.5, 19.9],
    [45, 18.7, 19.3, 19.9, 20.5, 20.9],
    [48, 19.7, 20.3, 20.9, 21.6, 22],
    [51, 20.7, 21.3, 22, 22.6, 23],
    [54, 21.7, 22.4, 23, 23.6, 24],
    [57, 22.7, 23.4, 24, 24.6, 25],
    [60, 23.7, 24.3, 25, 25.6, 26],
    [63, 24.7, 25.3, 26, 26.6, 27],
    [66, 25.6, 26.3, 26.9, 27.6, 28],
    [69, 26.6, 27.2, 27.9, 28.5, 28.9],
    [72, 27.5, 28.1, 28.8, 29.4, 29.8],
    [75, 28.4, 29, 29.7, 30.3, 30.8],
    [78, 29.3, 29.9, 30.6, 31.2, 31.7],
    [81, 30.2, 30.7, 31.5, 32.1, 32.5],
    [84, 31, 31.7, 32.3, 33, 33.4],
    [87, 31.9, 32.5, 33.2, 33.8, 34.3],
    [90, 32.7, 33.4, 34, 34.7, 35.1],
    [93, 33.5, 34.2, 34.8, 35.5, 35.9],
    [96, 34.3, 35, 35.6, 36.3, 36.7],
    [99, 35.1, 35.7, 36.4, 37.1, 37.5],
    [102, 35.8, 36.5, 37.2, 37.8, 38.3],
    [105, 36.6, 37.2, 37.9, 38.6, 39],
    [108, 37.3, 38, 38.6, 39.3, 39.7],
    [111, 38, 38.7, 39.3, 40, 40.5],
    [114, 38.7, 39.4, 40, 40.7, 41],
    [117, 39.4, 40, 40.7, 41.4, 41.8],
    [120, 40, 40.7, 41.4, 42, 42.5],
  ],
};

// Idade inicial de cada coluna das tabelas.
const AGE_COLS = { dw4: [16, 30, 40, 50], dw1: [16, 30, 50], jp3: [18, 28, 38, 48, 58] };

export const FOLDS = {
  triceps: { label: 'Tríceps', how: 'Atrás do braço, no meio entre o ombro e o cotovelo. Dobra vertical.' },
  biceps: { label: 'Bíceps', how: 'Na frente do braço, na mesma altura do tríceps. Dobra vertical.' },
  subscapular: { label: 'Subescapular', how: 'Nas costas, logo abaixo da escápula. Dobra inclinada a 45°.' },
  suprailiac: { label: 'Supra-ilíaca', how: 'Logo acima do osso do quadril, um pouco à frente da lateral. Dobra quase horizontal.' },
  chest: { label: 'Peitoral', how: 'Entre a axila e o mamilo. Dobra diagonal.' },
  abdomen: { label: 'Abdominal', how: 'Ao lado do umbigo. Dobra vertical.' },
  thigh: { label: 'Coxa', how: 'Na frente da coxa, no meio entre o quadril e o joelho. Dobra vertical.' },
};

export const METHODS = {
  dw4: { label: '4 dobras (Durnin/Womersley)', hint: 'O mais indicado pelo manual para a maioria das pessoas.' },
  jp3: { label: '3 dobras (Jackson/Pollock)', hint: 'Indicado pelo manual para jovens atléticos: homens abaixo de 12% e mulheres abaixo de 15%.' },
  dw1: { label: '1 dobra: só tríceps', hint: 'Mais rápido, porém bem menos preciso que 4 dobras.' },
  bio: { label: 'Bioimpedância (sem adipômetro)', hint: 'Usa o % de gordura informado pela balança.' },
};

/** Dobras que cada método exige. */
export function foldsFor(method, sex) {
  if (method === 'dw4') return ['triceps', 'biceps', 'subscapular', 'suprailiac'];
  if (method === 'dw1') return ['triceps'];
  if (method === 'jp3') return sex === 'f' ? ['triceps', 'suprailiac', 'thigh'] : ['chest', 'abdomen', 'thigh'];
  return [];
}

const r1 = (n) => Math.round((n + Number.EPSILON) * 10) / 10;
const br = (n) => String(n).replace('.', ',');

/**
 * Dobras (mm) → { pct, sum } ou { error }. Entre duas linhas da tabela, interpola.
 * Fora da tabela NÃO estima: devolve erro.
 */
export function fatFromFolds({ method, sex, age, folds }) {
  const cols = AGE_COLS[method];
  if (!cols) return { error: 'Escolha o método de medição.' };
  if (sex !== 'm' && sex !== 'f') return { error: 'Informe o sexo.' };
  if (!Number.isInteger(age)) return { error: 'Informe a idade em anos completos.' };
  if (age < cols[0] || age > 100) return { error: `Este método vale a partir de ${cols[0]} anos.` };
  const names = foldsFor(method, sex);
  const missing = names.filter((k) => !(folds?.[k] > 0));
  if (missing.length) return { error: `Falta medir: ${missing.map((k) => FOLDS[k].label).join(', ')}.` };
  const sum = r1(names.reduce((a, k) => a + folds[k], 0));
  const col = cols.filter((a) => age >= a).length; // 1ª coluna de % = índice 1
  const rows = TABLES[method + sex].filter((r) => Number.isFinite(r[col]));
  const min = rows[0][0], max = rows.at(-1)[0];
  if (sum < min || sum > max) {
    return { sum, error: `Soma de ${br(sum)} mm fora da tabela do manual (${min} a ${max} mm). Confira as medidas.` };
  }
  const i = rows.findIndex((r) => r[0] >= sum);
  const hi = rows[i], lo = rows[Math.max(0, i - 1)];
  const pct = hi[0] === sum ? hi[col] : lo[col] + ((sum - lo[0]) / (hi[0] - lo[0])) * (hi[col] - lo[col]);
  return { sum, pct: r1(pct) };
}

/** Faixa desejável de % de gordura do manual (página 6). */
export function fatRange(sex, age) {
  const i = age < 30 ? 0 : age < 50 ? 1 : 2;
  return (sex === 'f' ? [[14, 21], [15, 23], [16, 25]] : [[9, 15], [11, 17], [12, 19]])[i];
}

// Risco pela relação cintura/quadril (Bray & Gray), por década a partir dos 20 anos: limites baixo | moderado | alto.
const RCQ = {
  m: [[0.83, 0.88, 0.94], [0.84, 0.91, 0.96], [0.88, 0.95, 1.00], [0.90, 0.96, 1.02], [0.91, 0.98, 1.03]],
  f: [[0.71, 0.77, 0.82], [0.72, 0.78, 0.84], [0.73, 0.79, 0.87], [0.74, 0.81, 0.88], [0.76, 0.83, 0.90]],
};
export function rcqRisk(rcq, sex, age) {
  if (age < 20 || age > 69 || !RCQ[sex] || !rcq) return null;
  const [low, mod, high] = RCQ[sex][Math.floor(age / 10) - 2];
  return rcq < low ? 'Baixo' : rcq <= mod ? 'Moderado' : rcq <= high ? 'Alto' : 'Muito alto';
}

const level = (v, [lo, hi]) => (v < lo ? 'Baixo' : v > hi ? 'Alto' : 'Padrão');

/** Todos os resultados da avaliação. a: { sex, age, height (cm), weight (kg), method, folds, per, bio } */
export function evaluate(a) {
  const { sex, age, weight, height } = a;
  const fat = a.method === 'bio'
    ? (a.bio?.fatPct > 0 ? { pct: r1(a.bio.fatPct) } : { error: 'Informe o % de gordura da bioimpedância.' })
    : fatFromFolds(a);
  const out = { fatPct: fat.pct ?? null, sum: fat.sum ?? null, fatError: fat.error || null };
  const adult = age >= 18; // faixas de IMC e gordura do app são de adultos
  if (weight > 0 && height > 0) {
    const h2 = (height / 100) ** 2;
    out.bmi = r1(weight / h2);
    if (sex && age > 0) out.bmr = Math.round(10 * weight + 6.25 * height - 5 * age + (sex === 'm' ? 5 : -161)); // Mifflin-St Jeor, igual à dieta
    if (adult) {
      out.bmiClass = out.bmi < 18.5 ? 'Abaixo do peso' : out.bmi < 25 ? 'Peso normal' : out.bmi < 30 ? 'Sobrepeso' : 'Obesidade';
      out.weightRange = [r1(18.5 * h2), r1(24.9 * h2)];
      out.weightLevel = out.bmi < 18.5 ? 'Baixo' : out.bmi < 25 ? 'Padrão' : 'Alto';
    }
  }
  if (weight > 0 && fat.pct != null) {
    out.fatKg = r1((weight * fat.pct) / 100);
    out.leanKg = r1(weight - out.fatKg);
    if (adult) {
      const [lo, hi] = out.fatRange = fatRange(sex, age);
      out.fatLevel = level(fat.pct, out.fatRange);
      out.fatKgRange = [r1((weight * lo) / 100), r1((weight * hi) / 100)];
      // Peso para o % desejado (manual, página 8): só quando está fora da faixa.
      const goal = fat.pct > hi ? hi : fat.pct < lo ? lo : null;
      out.targetWeight = goal === null ? weight : r1((weight * (100 - fat.pct)) / (100 - goal));
      out.weightControl = r1(out.targetWeight - weight);
    }
  }
  if (a.per?.waist > 0 && a.per?.hip > 0) {
    out.rcq = Math.round((a.per.waist / a.per.hip) * 100) / 100;
    out.rcqRisk = rcqRisk(out.rcq, sex, age);
  }
  return out;
}
