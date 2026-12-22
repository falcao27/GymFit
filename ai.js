// Chamadas às funções de IA da Vercel (/api/*). A chave da Anthropic fica no servidor;
// as funções só atendem usuários logados (token do Firebase).
import { auth, appCheckToken } from './db.js';

async function callApi(path, body) {
  const user = auth.currentUser;
  if (!user) throw new Error('Entre na sua conta para usar a IA.');
  if (!navigator.onLine) throw new Error('Sem internet. Tente quando estiver conectado.');
  const [token, proof] = await Promise.all([user.getIdToken(), appCheckToken()]);
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(proof ? { 'X-Firebase-AppCheck': proof } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Sem conexão. Verifique a internet.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Falha na IA (${res.status}).`);
  return data;
}

/**
 * Foto da balança (opcional) + alimentos descritos → { descricao, pesoBalanca, itens: [{ name, grams, kcal, p, c, f }] }
 * foods: ["Frango frito 150 g", "2 ovos"]; total: peso da balança informado (g); known: gramas de itens já calculados.
 */
export const analyzeMeal = ({ image = null, mediaType = 'image/jpeg', foods = [], total = 0, known = 0 }) =>
  callApi('/api/analyze-meal', { image, mediaType, foods, total, known });

/** Perfil + preferências → { resumo, treinos: [{ name, day, exercises: [...] }] } */
export const generateWorkouts = (params) => callApi('/api/generate-workouts', params);
