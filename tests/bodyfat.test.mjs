// Rode com: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { TABLES, fatFromFolds, evaluate, rcqRisk } from '../bodyfat.js';

const f = (method, sex, age, ...v) => fatFromFolds({ method, sex, age, folds:
  method === 'dw4' ? { triceps: v[0], biceps: v[1], subscapular: v[2], suprailiac: v[3] }
  : method === 'dw1' ? { triceps: v[0] }
  : sex === 'm' ? { chest: v[0], abdomen: v[1], thigh: v[2] } : { triceps: v[0], suprailiac: v[1], thigh: v[2] } });

test('mais dobra = mais gordura em todas as colunas', () => {
  for (const [k, t] of Object.entries(TABLES)) for (let c = 1; c < t[0].length; c++) {
    const col = t.filter((r) => r[c] !== null);
    for (let i = 1; i < col.length; i++) assert.ok(col[i][0] > col[i - 1][0] && col[i][c] > col[i - 1][c], `${k} coluna ${c}, ${col[i][0]} mm`);
  }
});

test('nenhuma célula foge das vizinhas (erro de digitação ou impressão)', () => {
  for (const [k, t] of Object.entries(TABLES)) for (let c = 1; c < t[0].length; c++) {
    const col = t.filter((r) => r[c] !== null);
    for (let i = 1; i < col.length - 1; i++) {
      const [a, b, d] = [col[i - 1], col[i], col[i + 1]], L = k.startsWith('jp') ? (x) => x : Math.log;
      const exp = a[c] + ((L(b[0]) - L(a[0])) / (L(d[0]) - L(a[0]))) * (d[c] - a[c]);
      assert.ok(Math.abs(exp - b[c]) <= 0.35, `${k} coluna ${c}, ${b[0]} mm: ${b[c]} (vizinhas indicam ${exp.toFixed(2)})`);
    }
  }
});

test('valores do manual', () => {
  assert.equal(f('dw4', 'm', 25, 10, 5, 10, 10).pct, 14.7);
  assert.equal(f('dw4', 'm', 30, 10, 5, 10, 10).pct, 17.8);
  assert.equal(f('dw4', 'm', 49, 10, 5, 10, 10).pct, 19.7);
  assert.equal(f('dw4', 'm', 50, 10, 5, 10, 10).pct, 20.8);
  assert.equal(f('dw4', 'f', 29, 15, 10, 15, 20).pct, 29.1);
  assert.equal(f('dw1', 'm', 49, 10).pct, 23.6);
  assert.equal(f('dw1', 'f', 50, 80).pct, 59.8);
  assert.equal(f('jp3', 'm', 27, 10, 15, 14).pct, 11.1);
  assert.equal(f('jp3', 'm', 28, 10, 15, 14).pct, 12.2);
  assert.equal(f('jp3', 'f', 58, 40, 40, 40).pct, 42.5);
});

test('interpola entre linhas', () => {
  assert.equal(f('dw4', 'm', 25, 10, 5, 10, 7.5).pct, 13.8); // 32,5 mm: entre 12,9 e 14,7
  assert.equal(f('jp3', 'm', 20, 10, 10, 11.5).pct, 8.8); // 31,5 mm: entre 8,3 e 9,2
});

test('fora da tabela, dobra faltando ou idade inválida: erro, nunca um número', () => {
  for (const r of [f('dw4', 'm', 25, 3, 3, 3, 3), f('dw4', 'm', 25, 60, 60, 60, 60), f('dw1', 'm', 25, 5), f('dw4', 'm', 25, 10, 5, 10),
    f('dw4', 'm', 15, 10, 5, 10, 10), f('jp3', 'f', 17, 10, 10, 10), f('dw4', '', 25, 10, 5, 10, 10), f('dw4', 'm', NaN, 10, 5, 10, 10)]) {
    assert.ok(r.error); assert.equal(r.pct, undefined);
  }
});

test('peso para o % desejado: exemplo do manual (145 lb, 32% → 21% = 125 lb)', () => {
  const r = evaluate({ sex: 'f', age: 25, height: 165, weight: 145, method: 'bio', bio: { fatPct: 32 } });
  assert.equal(Math.round(r.targetWeight), 125);
});

test('confere com a ficha da academia (IMC 22,8; massa gorda 9,6 kg; RCQ 0,87)', () => {
  const r = evaluate({ sex: 'm', age: 25, height: 179, weight: 73.2, method: 'bio', bio: { fatPct: 13.1 }, per: { waist: 83, hip: 95 } });
  assert.equal(r.bmi, 22.8); assert.equal(r.fatKg, 9.6); assert.equal(r.leanKg, 63.6);
  assert.equal(r.rcq, 0.87); assert.equal(r.rcqRisk, 'Moderado'); assert.equal(r.fatLevel, 'Padrão'); assert.equal(r.weightControl, 0);
  assert.equal(rcqRisk(0.95, 'm', 25), 'Muito alto');
});
