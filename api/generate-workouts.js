// Função serverless da Vercel: monta as fichas de treino de um aluno com Claude,
// a partir do nível de experiência, objetivo e dados do perfil.
// Só responde a usuários logados. Não recebe nome nem e-mail do aluno.
import Anthropic from '@anthropic-ai/sdk';
import { verifyUser, rateLimiter, configMissing, configMessage, canUseAI } from './_lib/firebase-auth.js';

const client = new Anthropic(); // lê ANTHROPIC_API_KEY
const allowed = rateLimiter(10); // gerações por hora por usuário

const LEVELS = {
  iniciante: 'Iniciante: nunca treinou musculação ou está parado há muito tempo',
  intermediario: 'Já treina: pratica musculação com regularidade há 6 meses ou mais',
  atleta: 'Atleta / avançado: treina há anos, domina a técnica e tolera alto volume e intensidade',
};
const GOALS = {
  perder: 'Perder gordura',
  manter: 'Manter o peso / recomposição corporal',
  ganhar: 'Ganhar massa muscular (hipertrofia)',
};
const PLACES = {
  academia: 'Academia completa (máquinas, polias, barras e halteres)',
  casa: 'Em casa com halteres e elásticos (sem máquinas)',
  corpo: 'Só peso do corpo (sem equipamentos)',
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['resumo', 'treinos'],
  properties: {
    resumo: { type: 'string' },
    treinos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nome', 'dia', 'exercicios'],
        properties: {
          nome: { type: 'string' },
          dia: { type: 'string' },
          exercicios: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['nome', 'series', 'repeticoes', 'descanso_seg', 'observacoes', 'busca_video'],
              properties: {
                nome: { type: 'string' },
                series: { type: 'integer' },
                repeticoes: { type: 'string' },
                descanso_seg: { type: 'integer' },
                observacoes: { type: 'string' },
                busca_video: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
};

const SYSTEM = `Você é um personal trainer experiente (CREF) montando a divisão de treino de musculação de um aluno.
Monte um programa seguro, eficiente e realista para o nível, o objetivo, o local e o tempo informados.

Diretrizes:
- Uma ficha por dia de treino da semana (ex.: 3 dias = 3 fichas). Escolha a divisão adequada ao nível e à frequência
  (ex.: corpo inteiro/AB para iniciantes, ABC/ABCD para quem já treina, divisões com mais volume para atletas).
- Nome da ficha no formato "Treino A - Peito e Tríceps". Em "dia", sugira os dias da semana (ex.: "Seg e Qui").
- Iniciante: priorize máquinas e movimentos simples, 2–3 séries, 10–15 repetições, foco em técnica, 5–7 exercícios.
- Já treina: 3–4 séries, faixas de 6–12 repetições, combine compostos e isolados, 6–8 exercícios.
- Atleta: maior volume e intensidade, pode usar pirâmides (ex.: "12,10,8,6") e técnicas avançadas com moderação.
- Perder gordura: mantenha o treino de força (preserva massa muscular) e use descansos um pouco menores.
- Ganhar massa: priorize volume progressivo e descansos adequados nos compostos (90–180 s).
- Respeite o tempo disponível por sessão (aquecimento incluso) e use apenas equipamentos do local informado.
- Se houver lesões/limitações, evite ou adapte os exercícios que agravem e explique em "observacoes".
- "repeticoes": use "10", "8-12" ou uma meta por série separada por vírgula ("15,12,10,8").
- "observacoes": 1 frase curta e prática de técnica ou segurança (em português do Brasil).
- "busca_video": termo curto para buscar a execução no YouTube (ex.: "supino reto com barra execução").
- Use nomes de exercícios comuns nas academias brasileiras.
- "resumo": 2–3 frases explicando a divisão escolhida e como progredir a carga.`;

const clampInt = (v, min, max, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  const missing = configMissing();
  if (missing.length) return res.status(500).json({ error: configMessage(missing) });

  const uid = await verifyUser(req);
  if (!uid) return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  if (!(await canUseAI(uid, req))) {
    return res.status(403).json({ error: 'A IA está disponível para alunos vinculados a um personal. Entre com o código do seu personal em Perfil → Conta.' });
  }
  if (!allowed(uid)) return res.status(429).json({ error: 'Limite de gerações por hora atingido. Tente mais tarde.' });

  const b = req.body || {};
  if (!LEVELS[b.level]) return res.status(400).json({ error: 'Informe o nível de experiência no Perfil.' });
  if (!GOALS[b.goal]) return res.status(400).json({ error: 'Informe o objetivo no Perfil.' });
  const days = clampInt(b.days, 1, 7, 3);
  const minutes = clampInt(b.minutes, 20, 180, 60);
  const place = PLACES[b.place] ? b.place : 'academia';
  const sex = b.sex === 'f' ? 'Feminino' : b.sex === 'm' ? 'Masculino' : 'Não informado';
  const age = clampInt(b.age, 10, 100, null);
  const weight = Number(b.weight) > 0 ? Math.round(Number(b.weight) * 10) / 10 : null;
  const height = Number(b.height) > 0 ? Math.round(Number(b.height)) : null;
  const limits = String(b.limitations || '').slice(0, 400).trim();
  const extra = String(b.notes || '').slice(0, 300).trim();

  const profile = [
    `Nível: ${LEVELS[b.level]}`,
    `Objetivo: ${GOALS[b.goal]}`,
    `Sexo: ${sex}`,
    age ? `Idade: ${age} anos` : null,
    weight ? `Peso: ${weight} kg` : null,
    height ? `Altura: ${(height / 100).toFixed(2)} m` : null,
    `Dias de treino por semana: ${days}`,
    `Tempo por sessão: ${minutes} minutos`,
    `Local/equipamentos: ${PLACES[place]}`,
    `Lesões/limitações: ${limits || 'nenhuma informada'}`,
    extra ? `Preferências: ${extra}` : null,
  ].filter(Boolean).join('\n');

  let msg;
  try {
    msg = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: `Monte o programa de treino para este aluno:\n\n${profile}` }],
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
      return res.status(502).json({ error: 'Erro ao gerar os treinos.' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Erro inesperado.' });
  }

  if (msg.stop_reason === 'refusal') return res.status(422).json({ error: 'A IA não conseguiu montar este treino. Ajuste as informações e tente de novo.' });
  if (msg.stop_reason === 'max_tokens') return res.status(502).json({ error: 'Resposta incompleta da IA. Tente com menos dias.' });
  const text = msg.content.find((c) => c.type === 'text')?.text;
  let data;
  try { data = JSON.parse(text); } catch { return res.status(502).json({ error: 'Resposta inválida da IA.' }); }

  return res.status(200).json({
    resumo: data.resumo,
    treinos: data.treinos.slice(0, 7).map((t) => ({
      name: t.nome,
      day: t.dia,
      exercises: t.exercicios.slice(0, 15).map((e) => ({
        name: e.nome,
        sets: clampInt(e.series, 1, 10, 3),
        reps: String(e.repeticoes).slice(0, 30),
        rest: clampInt(e.descanso_seg, 0, 600, 60),
        notes: e.observacoes,
        videoSearch: String(e.busca_video || e.nome).slice(0, 100),
      })),
    })),
  });
}
