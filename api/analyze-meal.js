// Função serverless da Vercel: lê o peso na foto da balança e calcula os alimentos descritos pelo usuário, com Claude.
// A chave da Anthropic fica só aqui (variável de ambiente ANTHROPIC_API_KEY), nunca no navegador.
// Só responde a usuários logados: valida o token do Firebase Authentication.
//
// Variáveis de ambiente (Vercel → Project → Settings → Environment Variables):
//   ANTHROPIC_API_KEY     sua chave da API Anthropic
//   FIREBASE_PROJECT_ID   o projectId do Firebase (o mesmo do firebase-config.js)
import { callClaude, claudeError } from './_lib/claude.js';
import { verifyUser, rateLimiter, configMissing, configMessage } from './_lib/firebase-auth.js';
import { checkAccess, spend } from './_lib/quota.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['descricao', 'peso_balanca', 'itens'],
  properties: {
    descricao: { type: 'string' },
    peso_balanca: { type: 'number' },
    itens: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nome', 'gramas', 'kcal', 'proteina', 'carboidrato', 'gordura'],
        properties: {
          nome: { type: 'string' },
          gramas: { type: 'number' },
          kcal: { type: 'number' },
          proteina: { type: 'number' },
          carboidrato: { type: 'number' },
          gordura: { type: 'number' },
        },
      },
    },
  },
};

const PROMPT = `Você é um nutricionista ajudando a registrar uma refeição num diário alimentar.
A foto (quando houver) mostra a refeição sobre uma balança de cozinha; o visor da balança mostra o peso TOTAL em gramas.

Tarefas:
1. "peso_balanca": leia o número no visor da balança, em gramas (se estiver em kg, converta). Se não houver foto, o visor não estiver legível
   ou o usuário já informou o peso total, devolva o peso informado pelo usuário ou 0.
2. "itens": um item para CADA alimento da lista do usuário, na mesma ordem. Use exatamente os gramas que o usuário informou.
   Se um alimento estiver sem gramas (ex.: "2 ovos", "1 colher de azeite"), converta a quantidade para gramas;
   se não der, use o que sobra do peso total da balança menos os outros itens (peso já ocupado pelos alimentos já registrados também conta).
   Calcule kcal, proteína, carboidrato e gordura (em gramas) para esses gramas, usando a Tabela TACO quando possível.
   Use nomes em português do Brasil, com o preparo (ex.: "Frango frito").
3. "descricao": uma frase curta resumindo a refeição. Se a lista estiver vazia, devolva "itens" vazio (só leia a balança).`;

const allowed = rateLimiter(30); // análises por hora por usuário

const round1 = (n) => Math.round(n * 10) / 10;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  const missing = configMissing();
  if (missing.length) return res.status(500).json({ error: configMessage(missing) });

  // 1) Usuário logado?
  const uid = await verifyUser(req);
  if (!uid) return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  const access = await checkAccess(uid, req);
  if (!access.ok) return res.status(access.status).json({ error: access.error });
  if (!allowed(uid)) return res.status(429).json({ error: 'Limite de análises por hora atingido. Tente mais tarde.' });

  // 2) Entrada válida?
  const { image = null, mediaType = 'image/jpeg', foods = [], total = 0, known = 0 } = req.body || {};
  if (image !== null && (typeof image !== 'string' || image.length < 100 || image.length > 3_000_000)) {
    return res.status(400).json({ error: 'Imagem inválida ou grande demais.' });
  }
  if (image && !['image/jpeg', 'image/png', 'image/webp'].includes(mediaType)) {
    return res.status(400).json({ error: 'Formato de imagem não suportado.' });
  }
  if (!Array.isArray(foods) || foods.length > 30) return res.status(400).json({ error: 'Lista de alimentos inválida.' });
  const lines = foods.map((f) => String(f?.text ?? f).replace(/\s+/g, ' ').slice(0, 120).trim()).filter(Boolean);
  if (!image && !lines.length) return res.status(400).json({ error: 'Envie a foto da balança ou a lista de alimentos.' });
  const num = (v) => (Number.isFinite(+v) && +v > 0 && +v < 20000 ? Math.round(+v) : 0);
  const userTotal = num(total), knownGrams = num(known);

  const context = [
    `Peso total informado pelo usuário: ${userTotal ? userTotal + ' g' : 'não informado'}.`,
    knownGrams ? `Alimentos já registrados (fora desta lista) somam ${knownGrams} g.` : '',
    lines.length ? `Alimentos:\n${lines.map((l) => '- ' + l).join('\n')}` : 'Alimentos: (nenhum — apenas leia a balança)',
  ].filter(Boolean).join('\n');

  // 3) Ainda tem limite? (só conta pedidos válidos)
  const used = await spend(uid, access, req);
  if (!used.ok) return res.status(used.status).json({ error: used.error });

  // 4) Claude
  let msg;
  try {
    msg = await callClaude({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{
        role: 'user',
        content: [
          ...(image ? [{ type: 'image', source: { type: 'base64', media_type: mediaType, data: image } }] : []),
          { type: 'text', text: `${PROMPT}\n\n<dados_do_usuario>\n${context}\n</dados_do_usuario>` },
        ],
      }],
    });
  } catch (err) {
    const e = claudeError(err);
    return res.status(e.status).json({ error: e.message });
  }


  if (msg.stop_reason === 'refusal') return res.status(422).json({ error: 'A análise desta imagem foi recusada. Registre os alimentos manualmente.' });
  if (msg.stop_reason === 'max_tokens') return res.status(502).json({ error: 'Resposta incompleta da IA. Tente novamente.' });
  const text = msg.content.find((b) => b.type === 'text')?.text;
  let data;
  try { data = JSON.parse(text); } catch { return res.status(502).json({ error: 'Resposta inválida da IA.' }); }

  return res.status(200).json({
    descricao: data.descricao,
    pesoBalanca: num(data.peso_balanca),
    itens: data.itens.map((i) => ({
      name: i.nome, grams: Math.round(i.gramas),
      kcal: Math.round(i.kcal), p: round1(i.proteina), c: round1(i.carboidrato), f: round1(i.gordura),
    })),
  });
}
