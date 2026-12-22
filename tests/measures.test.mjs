import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFoodLines, food } from '../nutrition.js';
import { resolveLine, suggestFoods, PORTION_NAMES } from '../measures.js';
const r = (s) => resolveLine(parseFoodLines(s)[0]);

test('toda medida cadastrada aponta para um alimento da tabela', () => { for (const n of PORTION_NAMES) assert.ok(food(n), n); });

test('medidas caseiras em gramas', () => {
  for (const [s, n, g] of [['2 ovos', 'Ovo cozido', 100], ['dois ovos fritos', 'Ovo frito', 100], ['1 colher de sopa de azeite', 'Azeite de oliva', 14], ['1 colher (sopa) de azeite', 'Azeite de oliva', 14], ['2 colheres de chá de açúcar', 'Açúcar refinado', 8],
    ['200 ml de leite', 'Leite integral', 206], ['200ml leite desnatado', 'Leite desnatado', 206], ['Leite 200 ml', 'Leite integral', 206], ['1 copo de suco de laranja', 'Suco de laranja', 208], ['meia maçã', 'Maçã', 65], ['1/2 maçã', 'Maçã', 65], ['½ maçã', 'Maçã', 65],
    ['1 e 1/2 banana', 'Banana prata', 105], ['uma banana nanica', 'Banana nanica', 90], ['1 banana grande', 'Banana prata', 91], ['4 colheres de arroz', 'Arroz branco cozido', 100], ['arroz 4 colheres de sopa', 'Arroz branco cozido', 100],
    ['1 concha de feijão preto', 'Feijão preto cozido', 100], ['2 fatias de pão integral', 'Pão integral', 50], ['1 pão francês', 'Pão francês', 50], ['2 pães de queijo', 'Pão de queijo', 80], ['3 fatias de mussarela', 'Queijo mussarela', 60],
    ['1 filé de frango', 'Peito de frango grelhado', 100], ['1 bife de alcatra', 'Alcatra grelhada', 100], ['1 bife à milanesa', 'Bife à milanesa', 100], ['1 lata de atum', 'Atum em água', 120], ['1 scoop de whey', 'Whey protein', 30],
    ['1 xícara de chá de arroz', 'Arroz branco cozido', 160], ['1 xícara de café', 'Café', 240], ['1,5 litro de água de coco', 'Água de coco', 1500], ['10 castanhas de caju', 'Castanha de caju', 25], ['Ovos: 3', 'Ovo cozido', 150], ['1 fatia de melancia', 'Melancia', 200], ['1 banana e meia', 'Banana prata', 105], ['2 colheres e meia de arroz', 'Arroz branco cozido', 63], ['2 colheres de sopa e meia de arroz', 'Arroz branco cozido', 63]]) {
    const x = r(s); assert.deepEqual([x.food?.name, x.grams, x.missing], [n, g, undefined], s);
  }
});

test('gramas escritos valem mais que a medida', () => {
  assert.equal(r('1 colher de azeite 8 g').grams, 8); assert.equal(r('2 ovos 110 g').grams, 110); assert.equal(r('2 ovos 110 g').food.name, 'Ovo cozido'); assert.equal(r('Arroz 150 g').grams, 150);
  for (const [s, n, g] of [['2 x 100 g de arroz', 'Arroz branco cozido', 200], ['2x100g arroz', 'Arroz branco cozido', 200], ['2 bananas de 80 g', 'Banana prata', 160], ['3 ovos 50 g cada', 'Ovo cozido', 150], ['1 bife de alcatra de 120 g', 'Alcatra grelhada', 120], ['150 g de arroz', 'Arroz branco cozido', 150], ['Arroz: 1,5 kg', 'Arroz branco cozido', 1500]]) { const x = r(s); assert.deepEqual([x.food?.name, x.grams], [n, g], s); }
});

test('sem certeza: pede para completar, não inventa', () => {
  for (const [s, miss] of [['arroz', 'grams'], ['2 a 3 ovos', 'grams'], ['2-3 ovos', 'grams'], ['100 a 150 g de arroz', 'grams'], ['1 ovo e meia banana', 'food'], ['2 ovos e 1 banana', 'food'], ['1 picanha', 'food'], ['200 ml de arroz', 'grams'], ['1 frango', 'grams'], ['1 fatia de pizza', 'food'], ['2 sorvetes', 'food'], ['1 fatia de queijo', 'food'], ['0 ovos', 'grams'], ['1/0 ovo', 'grams'], ['1 bife', 'food']]) {
    const x = r(s); assert.equal(x.missing, miss, s); assert.equal(x.grams, undefined, s);
  }
});

test('sugestões para nome vago ou digitado errado', () => {
  const has = (q, n) => assert.ok(suggestFoods(q).some((f) => f.name === n), `${q}: ${suggestFoods(q).map((f) => f.name)}`);
  has('1 picanha', 'Picanha grelhada com gordura'); has('mortadella', 'Mortadela'); has('melansia 200 g', 'Melancia'); has('1 fatia de queijo', 'Queijo prato'); has('brocolis no vapor', 'Brócolis cozido');
  assert.equal(suggestFoods('pizza').length, 0);
});
