// Chamada ao Claude compartilhada pelas funções da Vercel + mensagens de erro claras em português.
import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic(); // lê ANTHROPIC_API_KEY

const errText = (err) => String(err?.error?.error?.message || err?.message || '').toLowerCase();

/**
 * Chama o Claude com o fallback automático (beta) e, se a conta não aceitar o recurso beta,
 * repete a mesma chamada sem ele.
 */
export async function callClaude(params) {
  try {
    return await client.beta.messages.create({
      ...params,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
  } catch (err) {
    const t = errText(err);
    const betaProblem = err instanceof Anthropic.BadRequestError && /fallback|beta|anthropic-beta|unexpected|not supported|extra inputs/.test(t);
    if (!betaProblem) throw err;
    console.warn('Recurso beta indisponível; repetindo sem fallback:', err.status, t.slice(0, 200));
    return client.messages.create(params);
  }
}

/** Converte erros da API em { status, message } para o usuário (sem expor detalhes internos). */
export function claudeError(err) {
  const t = errText(err);
  console.error('Anthropic API error', err?.status, t.slice(0, 500));
  if (t.includes('credit balance')) {
    return { status: 402, message: 'A conta da Anthropic está sem créditos. Adicione créditos em console.anthropic.com → Billing.' };
  }
  if (/spend limit|usage limit|monthly limit|exceeded your/.test(t)) {
    return { status: 402, message: 'O limite de gastos da conta da Anthropic foi atingido. Aumente em console.anthropic.com → Limits.' };
  }
  if (err instanceof Anthropic.AuthenticationError) {
    return { status: 500, message: 'A chave da Anthropic na Vercel é inválida (ANTHROPIC_API_KEY). Gere outra e atualize.' };
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return { status: 500, message: 'A chave da Anthropic não tem permissão para este modelo.' };
  }
  if (err instanceof Anthropic.NotFoundError) {
    return { status: 500, message: 'O modelo de IA não está disponível para esta conta da Anthropic.' };
  }
  if (err instanceof Anthropic.RateLimitError) return { status: 503, message: 'Muitas requisições à IA agora. Tente em instantes.' };
  if (err instanceof Anthropic.APIConnectionError) return { status: 503, message: 'Não foi possível conectar à IA. Tente novamente.' };
  if (err?.status === 529 || t.includes('overloaded')) return { status: 503, message: 'A IA está sobrecarregada no momento. Tente em alguns minutos.' };
  if (err instanceof Anthropic.APIError) {
    return { status: 502, message: `Erro na IA (código ${err.status ?? '?'}). Tente novamente; se continuar, veja os logs da Vercel.` };
  }
  return { status: 500, message: 'Erro inesperado na IA.' };
}
