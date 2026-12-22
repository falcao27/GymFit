import test from 'node:test';
import assert from 'node:assert/strict';
import { FOODS, matchFood, parseFoodLines, calcTargets, buildPlan, sumItems, food } from '../nutrition.js';

test('todo alimento da tabela é achado pelo próprio nome', () => {
  for (const f of FOODS) assert.equal(matchFood(f.name)?.name, f.name);
});

test('tabela sem nomes repetidos e com energia coerente', () => {
  assert.equal(new Set(FOODS.map((f) => f.name)).size, FOODS.length);
  for (const f of FOODS) {
    assert.ok([f.kcal, f.p, f.c, f.f].every((v) => Number.isFinite(v) && v >= 0) && f.p + f.c + f.f <= 103, f.name);
    const k = f.p * 4 + f.c * 4 + f.f * 9;
    if (!['Cerveja', 'Limão'].includes(f.name)) assert.ok(Math.abs(k - f.kcal) <= Math.max(30, f.kcal * 0.2), `${f.name}: ${f.kcal} x ${Math.round(k)}`);
  }
});

test('na dúvida vai para a IA, não vira outro alimento', () => {
  for (const q of ['ovomaltine', 'água', 'sal', 'doce', 'pasta', 'queijo', 'carne', 'castanha', 'bife', 'suco', 'bolo', 'peixe', 'peito de peru', 'pão com queijo', 'pão com manteiga', 'arroz com feijão', 'café com leite',
    'café com açúcar', 'leite com achocolatado', 'coca zero', 'frango frito', 'ovo mexido', 'picanha', 'coxa de frango', 'sardinha', 'grão de bico', 'melado', 'uva passa', 'banana frita', 'mamão com açúcar', '']) assert.equal(matchFood(q), null, q);
});

test('nomes comuns, plurais e preparo', () => {
  for (const [q, n] of [['arroz', 'Arroz branco cozido'], ['arroz cru', 'Arroz cru'], ['Feijão', 'Feijão carioca cozido'], ['feijão preto', 'Feijão preto cozido'], ['batata', 'Batata inglesa cozida'], ['batata cozida', 'Batata inglesa cozida'],
    ['batata doce', 'Batata-doce cozida'], ['batata frita', 'Batata frita'], ['ovos', 'Ovo cozido'], ['ovos cozidos', 'Ovo cozido'], ['ovo frito', 'Ovo frito'], ['pães', 'Pão francês'], ['pão de queijo', 'Pão de queijo'],
    ['bananas', 'Banana prata'], ['banana nanica', 'Banana nanica'], ['leite', 'Leite integral'], ['leite desnatado', 'Leite desnatado'], ['leite em pó', 'Leite em pó integral'], ['leite condensado', 'Leite condensado'],
    ['frango grelhado', 'Peito de frango grelhado'], ['filé de frango', 'Peito de frango grelhado'], ['filé de frango à milanesa', 'Frango à milanesa'], ['peito de frango cru', 'Peito de frango cru'],
    ['mel', 'Mel'], ['melancia', 'Melancia'], ['melão', 'Melão'], ['aipim', 'Mandioca cozida'], ['salada', 'Salada (folhas e legumes)'], ['milho', 'Milho verde em conserva'], ['água de coco', 'Água de coco'],
    ['doce de leite', 'Doce de leite'], ['castanha de caju', 'Castanha de caju'], ['mussarela', 'Queijo mussarela'], ['queijo muçarela', 'Queijo mussarela'], ['picanha com gordura', 'Picanha grelhada com gordura'],
    ['contra filé sem gordura', 'Contrafilé grelhado sem gordura'], ['coxa de frango sem pele', 'Coxa de frango cozida sem pele'], ['carne moída', 'Carne moída refogada'], ['salmão', 'Salmão grelhado'], ['atum em óleo', 'Atum em óleo'],
    ['suco de laranja', 'Suco de laranja'], ['café', 'Café'], ['manga', 'Manga haden'], ['feijoada', 'Feijoada']]) assert.equal(matchFood(q)?.name, n, q);
});

test('gramas: vírgula, ponto de milhar e kg', () => {
  const g = (s) => parseFoodLines(s)[0].grams;
  assert.equal(g('Arroz 1.500 g'), 1500); assert.equal(g('Arroz 1,5 kg'), 1500); assert.equal(g('Arroz 1.500 kg'), 1500);
  assert.equal(g('Arroz 120,5 g'), 121); assert.equal(g('150g de arroz'), 150); assert.equal(g('2 ovos'), null);
});

test('plano do dia fica perto da meta, com porções dentro do limite', () => {
  let total = 0, off = 0;
  for (const goal of ['perder', 'manter', 'ganhar']) for (const sex of ['m', 'f']) for (const activity of ['sedentario', 'moderado', 'atleta'])
    for (const [weight, height] of [[50, 158], [70, 172], [90, 180], [130, 178]]) for (const age of [20, 45]) {
      const t = calcTargets({ goal, sex, activity, weight, height, age });
      for (let d = 10; d < 24; d++) {
        const items = buildPlan(t, `2026-11-${d}`, d % 3).flatMap((x) => x.items), s = sumItems(items);
        total++; if (Math.abs(s.kcal / t.kcal - 1) > 0.1) off++;
        assert.ok(Math.abs(s.kcal / t.kcal - 1) <= 0.15, `${goal} ${sex} ${weight} kg ${activity}: ${Math.round(s.kcal)} de ${t.kcal} kcal`);
        assert.ok(s.p >= t.protein * 0.85, `proteína ${goal} ${sex} ${weight}`);
        for (const i of items) assert.ok(food(i.name) && i.grams >= 5 && i.grams <= 350, `${i.name} ${i.grams} g`);
      }
    }
  assert.ok(off / total < 0.01, `${off} de ${total} planos fora de ±10%`);
});
