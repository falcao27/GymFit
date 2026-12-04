// Análise da foto da refeição: chama a função da Vercel (/api/analyze-meal),
// que guarda a chave da Anthropic no servidor e só atende usuários logados.
import { auth } from './db.js';

export async function analyzeMealPhoto(base64, mediaType, hint = '') {
  const user = auth.currentUser;
  if (!user) throw new Error('Entre na sua conta para usar a análise por foto.');
  const token = await user.getIdToken();
  let res;
  try {
    res = await fetch('/api/analyze-meal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ image: base64, mediaType, hint }),
    });
  } catch {
    throw new Error('Sem conexão. Verifique a internet.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Falha na análise (${res.status}).`);
  return data;
}
