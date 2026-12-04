// Função serverless da Vercel: analisa a foto da refeição com Claude.
// A chave da Anthropic fica só aqui (variável de ambiente ANTHROPIC_API_KEY), nunca no navegador.
// Só responde a usuários logados: valida o token do Firebase Authentication.
//
// Variáveis de ambiente (Vercel → Project → Settings → Environment Variables):
//   ANTHROPIC_API_KEY     sua chave da API Anthropic
//   FIREBASE_PROJECT_ID   o projectId do Firebase (o mesmo do firebase-config.js)
import Anthropic from '@anthropic-ai/sdk';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const GOOGLE_KEYS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);
const client = new Anthropic(); // lê ANTHROPIC_API_KEY

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['descricao', 'itens'],
  properties: {
    descricao: { type: 'string' },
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

const PROMPT = `Você é um nutricionista analisando a foto de uma refeição para um diário alimentar.
Identifique cada alimento visível, estime a porção em gramas (use o prato, talheres e embalagens como referência de tamanho)
e calcule kcal, proteína, carboidrato e gordura (em gramas) de cada item, usando a Tabela TACO quando possível.
Considere óleo/azeite de preparo quando for visível ou típico do preparo. Use nomes em português do Brasil.
Em "descricao", escreva uma frase curta resumindo a refeição. Se a foto não mostrar comida, devolva "itens" vazio e explique em "descricao".`;

// Limite simples por usuário (por instância da função): evita uso descontrolado.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const hits = new Map();
function allowed(uid) {
  const now = Date.now();
  const list = (hits.get(uid) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) return false;
  list.push(now);
  hits.set(uid, list);
  return true;
}

const round1 = (n) => Math.round(n * 10) / 10;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId || !process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'Servidor sem configuração (ANTHROPIC_API_KEY / FIREBASE_PROJECT_ID).' });
  }

  // 1) Usuário logado?
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  let uid;
  try {
    const { payload } = await jwtVerify(token, GOOGLE_KEYS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    uid = payload.sub;
  } catch {
    return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  }
  if (!allowed(uid)) return res.status(429).json({ error: 'Limite de análises por hora atingido. Tente mais tarde.' });

  // 2) Entrada válida?
  const { image, mediaType = 'image/jpeg', hint = '' } = req.body || {};
  if (typeof image !== 'string' || image.length < 100 || image.length > 3_000_000) {
    return res.status(400).json({ error: 'Imagem inválida ou grande demais.' });
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mediaType)) {
    return res.status(400).json({ error: 'Formato de imagem não suportado.' });
  }
  const safeHint = String(hint).slice(0, 300);

  // 3) Claude
  let msg;
  try {
    msg = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
          { type: 'text', text: PROMPT + (safeHint ? `\n\nObservação do usuário: ${safeHint}` : '') },
        ],
      }],
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return res.status(503).json({ error: 'Serviço de IA ocupado. Tente em instantes.' });
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      console.error('Anthropic auth error', err.status);
      return res.status(500).json({ error: 'Chave da IA inválida no servidor.' });
    }
    if (err instanceof Anthropic.APIConnectionError) return res.status(503).json({ error: 'IA indisponível. Tente novamente.' });
    if (err instanceof Anthropic.APIError) {
      console.error('Anthropic API error', err.status, err.message);
      return res.status(502).json({ error: 'Erro na análise da IA.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Erro inesperado.' });
  }

  if (msg.stop_reason === 'refusal') return res.status(422).json({ error: 'A análise desta imagem foi recusada. Registre os alimentos manualmente.' });
  if (msg.stop_reason === 'max_tokens') return res.status(502).json({ error: 'Resposta incompleta da IA. Tente novamente.' });
  const text = msg.content.find((b) => b.type === 'text')?.text;
  let data;
  try { data = JSON.parse(text); } catch { return res.status(502).json({ error: 'Resposta inválida da IA.' }); }

  return res.status(200).json({
    descricao: data.descricao,
    itens: data.itens.map((i) => ({
      name: i.nome, grams: Math.round(i.gramas),
      kcal: Math.round(i.kcal), p: round1(i.proteina), c: round1(i.carboidrato), f: round1(i.gordura),
    })),
  });
}
