// Medidas caseiras → gramas, sem IA: "2 ovos", "1 colher de sopa de azeite", "200 ml de leite", "meia maçã".
// Os pesos são médias de uso comum (parte comestível): servem de estimativa, e a tela deixa corrigir os gramas.
import { FOODS, matchFood, foodWords } from './nutrition.js';

// Líquidos e gorduras: g por ml. Copo, xícara, colheres e ml saem daqui.
const DENSITY = {
  'Leite integral': 1.03, 'Leite desnatado': 1.03, 'Leite de cabra': 1.03, 'Leite achocolatado': 1.03, 'Leite de soja': 1.03, 'Leite fermentado': 1.05, 'Leite de coco': 1, 'Creme de leite': 1,
  'Iogurte natural': 1.03, 'Iogurte natural desnatado': 1.03, 'Iogurte de morango': 1.05, 'Suco de laranja': 1.04, 'Água de coco': 1, 'Caldo de cana': 1.05, 'Café': 1, 'Cerveja': 1,
  'Refrigerante de cola': 1.04, 'Refrigerante de guaraná': 1.04, 'Azeite de oliva': 0.92, 'Azeite de dendê': 0.92, 'Óleo de soja': 0.92, 'Óleo de canola': 0.92, 'Óleo de milho': 0.92, 'Óleo de girassol': 0.92,
  'Mel': 1.4, 'Leite condensado': 1.3, 'Molho de tomate': 1.03,
};
const VOLUME = { ml: 1, litro: 1000, copo: 200, xicara: 240, sopa: 15, sobremesa: 10, cha: 5, cafe: 2.5 };

// Gramas de uma unidade (un), fatia, filé/bife (file), colher de sopa/chá, concha, escumadeira, xícara, lata, pote, folha, punhado...
const P = {
  'Ovo cozido': { un: 50 }, 'Ovo frito': { un: 50 }, 'Ovo cru': { un: 50 }, 'Clara de ovo cozida': { un: 33 }, 'Gema de ovo cozida': { un: 17 }, 'Ovo de codorna': { un: 10 },
  'Pão francês': { un: 50 }, 'Pão integral': { un: 25, fatia: 25 }, 'Pão de forma de aveia': { un: 25, fatia: 25 }, 'Pão de forma de milho': { un: 25, fatia: 25 }, 'Pão de queijo': { un: 40 }, 'Pão sovado': { un: 50 },
  'Torrada': { un: 8 }, 'Biscoito cream cracker': { un: 6 }, 'Biscoito maisena': { un: 5 }, 'Biscoito recheado de chocolate': { un: 13 },
  'Bolo de chocolate': { fatia: 60 }, 'Bolo de coco': { fatia: 60 }, 'Bolo de milho': { fatia: 60 }, 'Bolo de aipim': { fatia: 60 },
  'Arroz branco cozido': { sopa: 25, escumadeira: 85, xicara: 160 }, 'Arroz integral cozido': { sopa: 25, escumadeira: 85, xicara: 160 },
  'Macarrão cozido': { sopa: 25, escumadeira: 110, xicara: 140 }, 'Macarrão à bolonhesa': { escumadeira: 110 }, 'Macarrão instantâneo seco': { pacote: 80, un: 80 },
  'Aveia em flocos': { sopa: 12, xicara: 80 }, 'Granola': { sopa: 11, xicara: 100 }, 'Farinha de trigo': { sopa: 10, xicara: 120 }, 'Fubá': { sopa: 10, xicara: 130 }, 'Amido de milho': { sopa: 8 }, 'Tapioca (goma)': { sopa: 15 },
  'Farofa pronta': { sopa: 15 }, 'Farinha de mandioca': { sopa: 15 }, 'Milho verde em conserva': { sopa: 24, lata: 170 }, 'Ervilha em conserva': { sopa: 25, lata: 170 },
  'Batata inglesa cozida': { un: 140, sopa: 30 }, 'Batata-doce cozida': { un: 150, fatia: 35 }, 'Mandioca cozida': { pedaco: 100, sopa: 30 }, 'Batata frita': { sopa: 25 },
  'Abóbora cabotiá cozida': { sopa: 36 }, 'Abóbora moranga refogada': { sopa: 36 }, 'Abobrinha cozida': { sopa: 30 }, 'Abobrinha refogada': { sopa: 30 }, 'Chuchu cozido': { sopa: 20 }, 'Beterraba cozida': { sopa: 20, fatia: 12 },
  'Cenoura crua': { un: 100, sopa: 12 }, 'Cenoura cozida': { sopa: 25 }, 'Couve refogada': { sopa: 20 }, 'Espinafre refogado': { sopa: 25 }, 'Brócolis cozido': { sopa: 15 }, 'Tomate': { un: 100, fatia: 15 }, 'Alface': { folha: 10 },
  'Alho': { un: 3 }, 'Azeitona verde': { un: 4 }, 'Azeitona preta': { un: 4 }, 'Cebola': { un: 100, sopa: 10 },
  'Banana prata': { un: 70 }, 'Banana nanica': { un: 90 }, 'Banana maçã': { un: 65 }, 'Banana-da-terra': { un: 120 }, 'Maçã': { un: 130 }, 'Pera': { un: 130 }, 'Laranja': { un: 130 }, 'Tangerina': { un: 120 }, 'Mamão': { un: 270, fatia: 100 },
  'Mamão formosa': { fatia: 170 }, 'Goiaba': { un: 170 }, 'Kiwi': { un: 75 }, 'Manga haden': { un: 200 }, 'Manga palmer': { un: 250 }, 'Manga tommy': { un: 250 }, 'Ameixa': { un: 50 }, 'Pêssego': { un: 100 }, 'Caqui': { un: 110 },
  'Figo': { un: 50 }, 'Morango': { un: 12, xicara: 150 }, 'Uva': { un: 8, xicara: 150 }, 'Acerola': { un: 8 }, 'Abacaxi': { fatia: 75 }, 'Melancia': { fatia: 200 }, 'Melão': { fatia: 90 }, 'Abacate': { un: 400, sopa: 30 }, 'Maracujá': { un: 45 },
  'Peito de frango grelhado': { file: 100 }, 'Frango à milanesa': { file: 120 }, 'Peito de frango cozido': { sopa: 20 }, 'Tilápia grelhada': { file: 100 }, 'Merluza assada': { file: 100 }, 'Merluza frita': { file: 100 }, 'Pescada frita': { file: 100 },
  'Salmão grelhado': { file: 100 }, 'Patinho grelhado': { file: 100 }, 'Alcatra grelhada': { file: 100 }, 'Contrafilé grelhado sem gordura': { file: 100 }, 'Contrafilé grelhado com gordura': { file: 100 }, 'Filé mignon grelhado': { file: 100 },
  'Bife à milanesa': { un: 100 }, 'Fígado bovino grelhado': { file: 100 }, 'Bisteca de porco grelhada': { un: 100 }, 'Bisteca de porco frita': { un: 100 }, 'Carne moída refogada': { sopa: 25 },
  'Hambúrguer bovino grelhado': { un: 80 }, 'Hambúrguer bovino frito': { un: 80 }, 'Almôndega frita': { un: 30 }, 'Linguiça de porco grelhada': { un: 60 }, 'Linguiça de porco frita': { un: 60 }, 'Linguiça de frango grelhada': { un: 60 },
  'Coxa de frango cozida sem pele': { un: 40 }, 'Coxa de frango assada com pele': { un: 55 }, 'Sobrecoxa de frango assada sem pele': { un: 65 }, 'Sobrecoxa de frango assada com pele': { un: 80 }, 'Coração de frango grelhado': { un: 8 },
  'Estrogonofe de frango': { sopa: 25, concha: 130 }, 'Estrogonofe de carne': { sopa: 25, concha: 130 }, 'Atum em água': { lata: 120, sopa: 20 }, 'Atum em óleo': { lata: 120, sopa: 20 }, 'Sardinha em óleo': { lata: 85 },
  'Queijo mussarela': { fatia: 20 }, 'Queijo prato': { fatia: 20 }, 'Queijo minas frescal': { fatia: 30 }, 'Queijo minas meia cura': { fatia: 30 }, 'Queijo ricota': { fatia: 30, sopa: 20 }, 'Queijo cottage': { sopa: 25 }, 'Queijo parmesão': { sopa: 10 },
  'Presunto sem gordura': { fatia: 15 }, 'Presunto com gordura': { fatia: 15 }, 'Apresuntado': { fatia: 15 }, 'Mortadela': { fatia: 15 }, 'Salame': { fatia: 5 },
  'Iogurte natural': { un: 170, pote: 170 }, 'Iogurte natural desnatado': { un: 170, pote: 170 }, 'Leite fermentado': { un: 80, pote: 80 }, 'Leite em pó integral': { sopa: 10 }, 'Leite em pó desnatado': { sopa: 10 }, 'Whey protein': { scoop: 30, sopa: 10 },
  'Manteiga': { sopa: 14, cha: 5 }, 'Margarina': { sopa: 14, cha: 5 }, 'Maionese': { sopa: 14, cha: 5 }, 'Pasta de amendoim': { sopa: 15, cha: 5 }, 'Doce de leite': { sopa: 20 }, 'Açúcar refinado': { sopa: 12, cha: 4 }, 'Açúcar mascavo': { sopa: 12, cha: 4 },
  'Achocolatado em pó': { sopa: 12, cha: 4 }, 'Gergelim': { sopa: 9, cha: 3 }, 'Linhaça': { sopa: 10, cha: 3 }, 'Castanha-do-pará': { un: 4, punhado: 30 }, 'Castanha de caju': { un: 2.5, punhado: 30 }, 'Amêndoa': { un: 1.2, punhado: 30 }, 'Nozes': { un: 5, punhado: 30 },
  'Amendoim torrado': { punhado: 30, sopa: 15 }, 'Paçoca': { un: 20 }, 'Pé de moleque': { un: 20 }, 'Refrigerante de cola': { lata: 364 }, 'Refrigerante de guaraná': { lata: 364 }, 'Cerveja': { lata: 350 },
};
const BEANS = ['Feijão carioca cozido', 'Feijão preto cozido', 'Feijão fradinho cozido', 'Feijão jalo cozido', 'Feijão rajado cozido', 'Feijão rosinha cozido', 'Feijão roxo cozido', 'Lentilha cozida', 'Feijoada'];
for (const b of BEANS) P[b] = { sopa: 20, concha: 100, xicara: 170 };

const NUM = { meio: 0.5, meia: 0.5, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const Q = '(?:\\d+\\s+(?:e\\s+)?\\d\\/\\d|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?(?:\\s+e\\s+mei[oa])?|(?:' + Object.keys(NUM).join('|') + ')(?:\\s+e\\s+mei[oa])?)';
// [expressão, medida, nome para mostrar]
const UNITS = [
  ['ml|mililitros?', 'ml', 'ml'], ['l|litros?', 'litro', 'litro'],
  ['colher(?:es)?\\s+(?:de\\s+|\\()?sobremesa\\)?', 'sobremesa', 'colher de sobremesa'], ['colher(?:es)?\\s+(?:de\\s+|\\()?cha\\)?', 'cha', 'colher de chá'], ['colher(?:es)?\\s+(?:de\\s+|\\()?cafe\\)?', 'cafe', 'colher de café'],
  ['colher(?:es)?\\s+(?:de\\s+|\\()?sopa\\)?|colher(?:es)?', 'sopa', 'colher de sopa'], ['xicaras?(?:\\s+(?:de\\s+|\\()?cha\\)?(?=\\s+de\\s))?', 'xicara', 'xícara'], ['copos?(?:\\s+americanos?)?', 'copo', 'copo'],
  ['conchas?', 'concha', 'concha'], ['escumadeiras?|pegador(?:es)?', 'escumadeira', 'escumadeira'], ['fatias?', 'fatia', 'fatia'], ['pedacos?', 'pedaco', 'pedaço'], ['files?|bifes?|postas?', 'file', 'filé'],
  ['latas?|latinhas?', 'lata', 'lata'], ['potes?|potinhos?|frascos?', 'pote', 'pote'], ['pacotes?', 'pacote', 'pacote'], ['folhas?', 'folha', 'folha'], ['punhados?', 'punhado', 'punhado'], ['scoops?|dosador(?:es)?|doses?|medidas?', 'scoop', 'dose'],
  ['unidades?|unids?|unds?|un|gomos?|dentes?', 'un', 'unidade'],
].map(([re, key, label]) => ({ re: new RegExp(`^(?:${re})(?=\\s|$)\\s*`), key, label }));
const SIZE = [[/\b(pequen[oa]s?)\b/, 0.75], [/\b(grandes?)\b/, 1.3], [/\b(medi[oa]s?|chei[oa]s?|ras[oa]s?|nivelad[oa]s?)\b/, 1]];

// Sem acento e em minúsculas, mantendo números e frações.
const plain = (s) => String(s).toLowerCase().replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-:=]+/g, ' ').replace(/\s+/g, ' ').trim();

function toNumber(s) {
  let extra = 0;
  s = s.replace(/\s+e\s+mei[oa]$/, () => { extra = 0.5; return ''; }).replace(/\s+e\s+/, ' ');
  if (s in NUM) return NUM[s] + extra;
  const n = s.split(' ').reduce((a, x) => { const [t, b] = x.replace(',', '.').split('/'); return a + Number(t) / (b === undefined ? 1 : Number(b)); }, 0) + extra;
  return n > 0 && n <= 5000 ? n : NaN;
}

const gramsPer = (name, unit) => P[name]?.[unit] ?? (DENSITY[name] && VOLUME[unit] ? DENSITY[name] * VOLUME[unit] : null);
const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('pt-BR');

/** "2 colheres de sopa de azeite" → { qty, unit, label, rest, size } ou null se não houver quantidade. */
const HALF_AFTER = new RegExp(`^(${Q})\\s+([a-z]+(?:\\s+de\\s+(?:sopa|cha|sobremesa|cafe))?)\\s+e\\s+mei[oa](?=\\s+de\\s|$)`);
// "2 a 3 ovos", "100-150 g": não dá para saber quanto foi.
const RANGE = /\d\s*(?:a|ou|-|–)\s*\d/i;
// "2 x 100 g de arroz", "2 bananas de 80 g", "3 bifes 90 g cada": os gramas são de cada um.
const EACH = [new RegExp(`^(${Q})\\s*x\\s*\\d`), new RegExp(`^(${Q})\\s+[a-z].*\\sde\\s+\\d+(?:[.,]\\d+)?\\s*(?:g|gr|grs|gramas?|kg)(?:\\s+cada)?$`), new RegExp(`^(${Q})\\s.*\\scada$`)];

function readQuantity(text) {
  // "1 banana e meia", "2 colheres e meia de arroz" → "1 e meia banana", "2 e meia colheres de arroz"
  const s = plain(text).replace(HALF_AFTER, '$1 e meia $2');
  let m = s.match(new RegExp(`^(${Q})(?=[\\sa-z])\\s*(.+)$`));
  if (!m) { // "arroz 4 colheres de sopa", "ovos 2"
    const t = s.match(new RegExp(`^(\\D+?)\\s+(${Q})(?:\\s*([a-z][a-z ()]*))?$`));
    if (!t) return null;
    if (t[3] && !UNITS.some((u) => { const r = t[3].match(u.re); return r && !t[3].slice(r[0].length).trim(); })) return null;
    m = [s, t[2], `${t[3] || 'un'} ${t[1]}`];
  }
  const qty = toNumber(m[1]);
  if (!(qty > 0)) return null;
  let size = 1, body = m[2];
  for (const [re, k] of SIZE) if (re.test(body)) { size *= k; body = body.replace(re, ' ').replace(/\s+/g, ' ').trim(); }
  const unit = UNITS.find((u) => u.re.test(body));
  const rest = unit ? body.replace(unit.re, '').replace(/^(de|do|da)\s+/, '') : body;
  return { qty, size, unit: unit?.key || 'un', label: unit?.label || 'unidade', rest, body };
}

/**
 * Uma linha da refeição (de parseFoodLines) → { food, grams, measure } calculado no aparelho,
 * ou { food?, grams?, missing: 'food' | 'grams' } quando falta algo para a pessoa completar.
 */
export function resolveLine(line) {
  const text = plain(line.text);
  if (RANGE.test(line.text)) {
    const f = matchFood(text.replace(/\d+(?:[.,]\d+)?\s*(?:a|ou|-|–)?|\b(?:g|gr|grs|gramas?|kg|ml)\b/g, ' ').trim());
    return f ? { food: f, missing: 'grams' } : { missing: 'food' };
  }
  if (line.grams) {
    const each = EACH.map((re) => text.match(re)).find(Boolean);
    const grams = Math.round(line.grams * (each ? toNumber(each[1]) || 1 : 1));
    const name = line.name.replace(/^\s*\S+\s*x\s+/i, '').replace(/^de\s+|\s+cada$/gi, '').trim();
    const f = matchFood(name) || matchFood(readQuantity(name)?.rest || '');
    return f ? { food: f, grams } : { grams, missing: 'food' };
  }
  const q = readQuantity(line.text);
  if (!q) { const f = matchFood(line.name); return f ? { food: f, missing: 'grams' } : { missing: 'food' }; }
  // 1º com a medida separada ("1 filé de frango"); 2º tudo como nome ("1 bife à milanesa").
  let known = null;
  for (const [name, unit, label] of [[q.rest, q.unit, q.label], [q.body, 'un', 'unidade']]) {
    const f = matchFood(name);
    if (!f) continue;
    known ??= f;
    const each = gramsPer(f.name, unit);
    if (!each) continue;
    const size = unit === 'ml' || unit === 'litro' ? 1 : q.size;
    const g = q.qty * each * size;
    return { food: f, grams: g < 10 ? Math.round(g * 10) / 10 : Math.round(g), measure: `${fmt(q.qty)} × ${label}${size < 1 ? ' pequena' : size > 1 ? ' grande' : ''}` };
  }
  return known ? { food: known, missing: 'grams' } : { missing: 'food' };
}

// Diferença de letras entre duas palavras (para erros de digitação).
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Alimentos da tabela parecidos com o que foi digitado, para a pessoa escolher. */
export function suggestFoods(text, max = 5) {
  const q = foodWords(readQuantity(text)?.rest || text).filter((w) => w.length >= 3);
  return FOODS.map((f, i) => {
    const t = foodWords(f.name);
    let score = 0;
    q.forEach((w, qi) => {
      const hit = Math.max(0, ...t.map((n, ti) => (n === w ? 3 : w.length >= 4 && n.length >= 4 && distance(w, n) <= (w.length > 6 ? 2 : 1) ? 2 : w.length >= 4 && n.startsWith(w) ? 1.5 : 0) * (ti === 0 ? 1.5 : 1)));
      score += hit * (qi === 0 ? 1.2 : 1);
    });
    return { f, score: score && score - t.length * 0.1, i };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, max).map((x) => x.f);
}

export const PORTION_NAMES = [...new Set([...Object.keys(P), ...Object.keys(DENSITY)])]; // usado nos testes
