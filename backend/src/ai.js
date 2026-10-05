/**
 * Camada de IA do Cinepipo.
 *
 * Com AI_PROVIDER=none usa o motor local. Com gemini/openai/anthropic faz uma
 * chamada real e normaliza a saida para o mesmo contrato:
 *   { message: string, recommendations: [{ movieId, why }] }
 *
 * Se a API falhar, cai no motor local e marca `degraded` — o chat nunca fica
 * sem resposta.
 */

const { buildSystemPrompt } = require('./prompts');
const { recommend } = require('./localEngine');
const { catalog } = require('./data/catalog');
const movies = require('./movies');

const CONFIG = {
  provider: (process.env.AI_PROVIDER || 'none').toLowerCase(),
  gemini: { key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || 'gemini-2.0-flash' },
  openai: { key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL || 'gpt-4o-mini' },
  anthropic: { key: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5' },
  openrouter: {
    key: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL || 'anthropic/claude-sonnet-4.5',
    baseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    // OpenRouter recomenda identificar a app para aparecer no ranking.
    referer: process.env.OPENROUTER_SITE_URL || 'http://localhost:4200',
    title: process.env.OPENROUTER_APP_NAME || 'CineMatch',
  },
};

/** O provedor esta configurado com credencial? */
function aiAvailable() {
  switch (CONFIG.provider) {
    case 'gemini':
      return Boolean(CONFIG.gemini.key);
    case 'openai':
      return Boolean(CONFIG.openai.key);
    case 'anthropic':
      return Boolean(CONFIG.anthropic.key);
    case 'openrouter':
      return Boolean(CONFIG.openrouter.key);
    default:
      return false;
  }
}

/**
 * Extrai o JSON de uma resposta possivelmente envolvida em cercas de codigo,
 * ou precedido de raciocinio em prosa (comum em modelos com reasoning).
 */
function parseJson(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [];

  if (fenced) candidates.push(fenced[1]);

  // Varre cada objeto {...} balanceado: pega o JSON mesmo com lixo antes/depois.
  const src = fenced ? fenced[1] : text;
  let depth = 0;
  let start = -1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0 && start !== -1) {
        candidates.push(src.slice(start, i + 1));
        start = -1;
      }
      if (depth < 0) depth = 0;
    }
  }
  if (!candidates.length && src.includes('{')) candidates.push(src);

  // Do mais especifico ao mais amplo; o primeiro que parsear vence.
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c.trim());
      if (parsed && typeof parsed === 'object' && typeof parsed.message === 'string') {
        return parsed;
      }
    } catch {
      /* tenta o proximo */
    }
  }
  return null;
}

/**
 * Descarta ids que nao existem no acervo ancorado e trunca a lista em 4.
 * O acervo vem do grounding da propria chamada, entao acompanha o catalogo real.
 */
function sanitize(payload, ground) {
  if (!payload || typeof payload.message !== 'string') return null;
  const known = new Set(ground.map((m) => m.id));
  const recs = Array.isArray(payload.recommendations)
    ? payload.recommendations
        .filter((r) => r && known.has(Number(r.movieId)))
        .slice(0, 4)
        .map((r) => ({
          movieId: Number(r.movieId),
          why: String(r.why || '').slice(0, 240),
        }))
    : [];
  return { message: payload.message.trim().slice(0, 1200), recommendations: recs };
}

async function callGemini(messages) {
  const { key, model } = CONFIG.gemini;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: messages.system }] },
      contents: messages.history.map((m) => ({
        role: m.role === 'bot' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.85,
        maxOutputTokens: 1024,
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
}

async function callOpenAI(messages) {
  const { key, model } = CONFIG.openai;
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: messages.system },
        ...messages.history.map((m) => ({
          role: m.role === 'bot' ? 'assistant' : 'user',
          content: m.content,
        })),
      ],
      response_format: { type: 'json_object' },
      temperature: 0.85,
      // Mesmo motivo do OpenRouter: reserve espaco para o raciocinio do modelo.
      max_tokens: 2000,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function callAnthropic(messages) {
  const { key, model } = CONFIG.anthropic;
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      system: messages.system,
      max_tokens: 900,
      temperature: 0.85,
      messages: messages.history.map((m) => ({
        role: m.role === 'bot' ? 'assistant' : 'user',
        content: m.content,
      })),
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return (data?.content || []).map((c) => c.text || '').join('');
}

/**
 * OpenRouter e OpenAI-compativel, entao reaproveita o formato de structured
 * output. Modelo vem de OPENROUTER_MODEL (formato "vendor/modelo", como em
 * https://openrouter.ai/anthropic/claude-sonnet-4.5).
 */
async function callOpenRouter(messages) {
  const { key, model, baseUrl, referer, title } = CONFIG.openrouter;
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
      'HTTP-Referer': referer,
      'X-Title': title,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: messages.system },
        ...messages.history.map((m) => ({
          role: m.role === 'bot' ? 'assistant' : 'user',
          content: m.content,
        })),
      ],
      response_format: { type: 'json_object' },
      temperature: 0.85,
      // >= 1200: modelos com reasoning (GLM, Claude, DeepSeek) gastam tokens
      // com raciocinio antes de emitir o JSON. Com teto menor a resposta chega
      // truncada em finish_reason=length e content=null.
      max_tokens: 2000,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

/**
 * Monta a lista de filmes que a IA pode recomendar.
 * Com TMDB ligado, busca do acervo real (top rated + popular) para que o
 * grounding acompanhe o catalogo visivel. Sem chave, usa o catalogo demo.
 * Cacheia por 30 min: montar isso custa 2 chamadas ao TMDB.
 */
let groundingCache = { at: 0, movies: null };

async function groundingMovies() {
  if (groundingCache.movies && Date.now() - groundingCache.at < 30 * 60 * 1000) {
    return groundingCache.movies;
  }

  if (movies.activeSource() !== 'tmdb') {
    groundingCache = { at: Date.now(), movies: catalog };
    return catalog;
  }

  const ids = await movies.popularIds();
  // 60 filmes ja cobrem o genero com folga. Cada um custa 3 chamadas ao TMDB
  // (detalhe + credits + videos), entao 120 significaria 360 requests e uma
  // latencia de primeira resposta alta demais para um chat.
  const fetched = await Promise.all(
    ids.slice(0, 60).map((id) =>
      movies
        .detail(id)
        .then((m) => m)
        .catch(() => null),
    ),
  );

  const valid = fetched.filter(Boolean);
  // Se o TMDB falhar, nunca deixar a IA sem grounding: volta pro demo.
  const result = valid.length > 0 ? valid : catalog;
  groundingCache = { at: Date.now(), movies: result };
  return result;
}

/**
 * Ponto de entrada do chat.
 * @param {string} message
 * @param {Array<{role:'user'|'bot', content:string}>} history
 * @returns {Promise<{message, recommendations, degraded?}>}
 */
async function chat(message, history = []) {
  const trimmed = String(message || '').trim();
  if (!trimmed) {
    return { message: 'Me manda uma vibe, um sentimento, ou ate o tempo que voce tem.', recommendations: [] };
  }

  // Historico seguro: no max 12 turnos, conteudo limitado.
  const safeHistory = (Array.isArray(history) ? history : [])
    .filter((h) => h && (h.role === 'user' || h.role === 'bot') && typeof h.content === 'string')
    .slice(-12)
    .map((h) => ({ role: h.role, content: h.content.slice(0, 1000) }));

  if (!aiAvailable()) {
    return { ...recommend(trimmed, safeHistory), provider: 'local' };
  }

  try {
    const ground = await groundingMovies();
    const messages = {
      system: buildSystemPrompt(ground),
      history: [...safeHistory, { role: 'user', content: trimmed }],
    };

    let raw;
    switch (CONFIG.provider) {
      case 'gemini':
        raw = await callGemini(messages);
        break;
      case 'openai':
        raw = await callOpenAI(messages);
        break;
      case 'anthropic':
        raw = await callAnthropic(messages);
        break;
      case 'openrouter':
        raw = await callOpenRouter(messages);
        break;
      default:
        raw = '';
    }

    const parsed = sanitize(parseJson(raw), ground);
    if (!parsed) throw new Error('Resposta da IA fora do contrato esperado');

    return { ...parsed, provider: CONFIG.provider };
  } catch (err) {
    // Degradacao graceful: a IA cai, o curador local assume.
    console.warn(`[chat] ${CONFIG.provider} falhou (${err.message}); usando motor local.`);
    return {
      ...recommend(trimmed, safeHistory),
      provider: 'local',
      degraded: true,
    };
  }
}

module.exports = { chat, aiAvailable, activeProvider: () => (aiAvailable() ? CONFIG.provider : 'local') };
