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
const { recommend, analyze } = require('./localEngine');
const { catalog } = require('./data/catalog');
const { runQuery } = require('./catalogQuery');
const movies = require('./movies');

const CONFIG = {
  provider: (process.env.AI_PROVIDER || 'none').toLowerCase(),
  gemini: { key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || 'gemini-2.0-flash' },
  openai: { key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL || 'gpt-4o-mini' },
  anthropic: { key: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5' },
  openrouter: {
    key: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL || 'anthropic/claude-sonnet-4.5',
    // Reservas usadas quando o principal da 429/404/erro ou responde sem JSON.
    // Lista separada por virgula em OPENROUTER_FALLBACKS.
    fallbacks: (process.env.OPENROUTER_FALLBACKS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    baseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    // OpenRouter recomenda identificar a app para aparecer no ranking.
    referer: process.env.OPENROUTER_SITE_URL || 'http://localhost:4200',
    title: process.env.OPENROUTER_APP_NAME || 'CineMatch',
  },
  ollama: {
    key: process.env.OLLAMA_API_KEY,
    model: process.env.OLLAMA_MODEL || 'gpt-oss:20b',
    baseUrl: process.env.OLLAMA_BASE_URL || 'https://ollama.com',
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
    case 'ollama':
      return Boolean(CONFIG.ollama.key);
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
  // O segundo argumento permite aceitar objetos que nao tem "message"
  // (o planejador devolve {genres, text, decadeFrom...}).
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c.trim());
      if (parsed && typeof parsed === 'object') {
        const hasMessage = typeof parsed.message === 'string';
        const hasPlan = Array.isArray(parsed.genres) || 'decadeFrom' in parsed || 'text' in parsed;
        if (hasMessage || hasPlan) return parsed;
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

async function callGemini(messages, maxTokens = 2000) {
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
        maxOutputTokens: maxTokens,
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { text: data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '', model: data.modelVersion || model };
}

async function callOpenAI(messages, maxTokens = 2000) {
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
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { text: data?.choices?.[0]?.message?.content || '', model: data.model || model };
}

async function callAnthropic(messages, maxTokens = 2000) {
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
      max_tokens: maxTokens,
      temperature: 0.85,
      messages: messages.history.map((m) => ({
        role: m.role === 'bot' ? 'assistant' : 'user',
        content: m.content,
      })),
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { text: (data?.content || []).map((c) => c.text || '').join(''), model: data.model || model };
}

/**
 * OpenRouter e OpenAI-compativel, entao reaproveita o formato de structured
 * output. Modelo vem de OPENROUTER_MODEL (formato "vendor/modelo", como em
 * https://openrouter.ai/anthropic/claude-sonnet-4.5).
 */
async function callOpenRouter(messages, maxTokens = 2000) {
  const { key, model, baseUrl, referer, title } = CONFIG.openrouter;
  // Cadeia de fallback: o modelo principal vem de OPENROUTER_MODEL e os
  // reservas de OPENROUTER_FALLBACKS (separados por virgula). O OpenRouter
  // free e instavel por natureza (429/rate-limit/modelo fora do ar), entao
  // tentar o proximo da lista evita cair no motor local sem necessidade.
  const chain = [model, ...CONFIG.openrouter.fallbacks].filter(Boolean);
  let lastErr;

  for (const candidate of chain) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${key}`,
          'HTTP-Referer': referer,
          'X-Title': title,
        },
        body: JSON.stringify({
          model: candidate,
          messages: [
            { role: 'system', content: messages.system },
            ...messages.history.map((m) => ({
              role: m.role === 'bot' ? 'assistant' : 'user',
              content: m.content,
            })),
          ],
          response_format: { type: 'json_object' },
          temperature: 0.3,
          ...(process.env.OPENROUTER_DISABLE_REASONING === 'true' ? { reasoning: { enabled: false } } : {}),
          // >= 1200: modelos com reasoning gastam tokens com raciocinio antes
          // de emitir o JSON; com teto menor a resposta chega truncada.
          max_tokens: maxTokens,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        lastErr = new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 150)}`);
        console.warn(`[openrouter] ${candidate} falhou (${res.status}); tentando o proximo.`);
        continue;
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || '';
      // Alguns modelos gratuitos devolvem resposta de safety-check em vez do
      // JSON pedido; isso nao serve e deve tentar o proximo da cadeia.
      if (!content.includes('{')) {
        lastErr = new Error(`OpenRouter ${candidate} devolveu resposta sem JSON`);
        console.warn(`[openrouter] ${candidate} sem JSON; tentando o proximo.`);
        continue;
      }
      if (candidate !== model) console.warn(`[openrouter] respondido por ${candidate}`);
      return { text: content, model: data.model || candidate, modelFallback: candidate !== model };
    } catch (err) {
      clearTimeout(timeout);
      lastErr = err;
      console.warn(`[openrouter] ${candidate} erro (${err.message}); tentando o proximo.`);
    }
  }
  throw lastErr || new Error('OpenRouter: nenhum modelo da cadeia respondeu');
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
 * Etapa 1: a IA traduz a mensagem do usuario em uma CONSULTA de catalogo.
 * Chamada curta e barata — so precisa extrair filtros, nao redigir nada.
 */
const PLANNER_SYSTEM = `Voce converte o pedido de um usuario em filtros de busca de filmes.

Responda SOMENTE com este objeto JSON, sem nenhuma explicacao antes ou depois:
{"genres":[],"person":"","text":"","language":"","decadeFrom":null,"decadeTo":null,"minRating":null,"maxRuntime":null,"sort":"popular"}

Regras dos campos:
- genres: generos em portugues. "assustador"/"medo" -> Terror. "pra chorar"/"emocionante" -> Drama. "leve"/"divertido" -> Comedia. Escolha no maximo 3.
- person: NOME PROPRIO de diretor, ator ou roteirista, quando o usuario citar uma pessoa. "algo do Kubrick" -> "Stanley Kubrick". "com a Charlize Theron" -> "Charlize Theron". Senao string vazia.
- text: titulo, franchise ou tema central, quando NAO for nome de pessoa. Senao string vazia.
- Mensagens curtas de continuacao (\"e os baianos?\", \"mostre o catalogo deles\") herdam do contexto anterior o titulo ou a franquia em text. Preencha text com o NOME DO FILME OU FRANQUIA (ex.: Maze Runner), nunca com frases.
- language: codigo ISO 639-1 quando o usuario citar pais/origem. "brasileiro" -> "pt". "japones" -> "ja". "coreano" -> "ko". Senao vazio.
- decadeFrom / decadeTo: anos, quando o usuario citar epoca. "dos anos 90" -> 1990 e 1999.
- minRating: nota minima 0-10, quando o usuario pedir "nota alta".
- maxRuntime: em minutos, quando o usuario citar limite de tempo.
- sort: "popular" por padrao, "rating" quando o usuario pedir por nota.

Nao escreva raciocinio. Devolva o JSON imediatamente.`;

async function planQuery(trimmed, history = []) {
  // Contexto recente: "e os baianos?" ou "mostre o catalogo deles" so fazem sentido com a conversa.
  const recent = history.slice(-4).map(h => ({ role: h.role, content: h.content.slice(0, 300) }));
  const messages = {
    system: PLANNER_SYSTEM,
    history: [...recent, { role: 'user', content: trimmed }],
  };
  // >= 1200: modelos com reasoning (GLM, Claude) gastam tokens pensando antes
  // do JSON. Com teto menor a resposta sai truncada em prosa, sem JSON nenhum.
  const raw = await callProvider(messages, { maxTokens: 1600 });
  const plan = parseJson(raw.text);
  if (!plan) throw new Error('planejador fora do contrato');

  return {
    genres: Array.isArray(plan.genres) ? plan.genres.filter(Boolean).slice(0, 3) : [],
    person: typeof plan.person === 'string' ? plan.person.slice(0, 60) : '',
    text: typeof plan.text === 'string' ? plan.text.slice(0, 80) : '',
    language: typeof plan.language === 'string' && /^[a-z]{2}$/.test(plan.language) ? plan.language : '',
    decadeFrom: Number.isFinite(plan.decadeFrom) ? plan.decadeFrom : null,
    decadeTo: Number.isFinite(plan.decadeTo) ? plan.decadeTo : null,
    minRating: Number.isFinite(plan.minRating) ? plan.minRating : null,
    maxRuntime: Number.isFinite(plan.maxRuntime) ? plan.maxRuntime : null,
    sort: plan.sort === 'rating' ? 'rating' : 'popular',
  };
}

/**
 * Ollama Cloud (https://ollama.com) — modelos gratuitos como gpt-oss:20b,
 * nemotron-3-nano:30b e gemma4:31b. Endpoint proprio /api/chat, nao o
 * /v1/chat/completions do OpenAI.
 */
async function callOllama(messages, maxTokens = 2000) {
  const { key, model, baseUrl } = CONFIG.ollama;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        stream: false,
        // Ollama aceita `format: 'json'` para forcar saida JSON valida — sem
        // isso o modelo responde em prosa e o parse do contrato falha.
        format: 'json',
        messages: [
          { role: 'system', content: messages.system },
          ...messages.history.map((m) => ({
            role: m.role === 'bot' ? 'assistant' : 'user',
            content: m.content,
          })),
        ],
        options: { temperature: 0.85, num_predict: Math.max(maxTokens, 2400) },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    return { text: data?.message?.content || '', model: data.model || model };
  } catch (err) {
    clearTimeout(timeout);
    throw err;
  }
}

/** Despacha para o provedor configurado. */
async function callProvider(messages, { maxTokens = 2000 } = {}) {
  switch (CONFIG.provider) {
    case 'gemini':
      return callGemini(messages, maxTokens);
    case 'openai':
      return callOpenAI(messages, maxTokens);
    case 'anthropic':
      return callAnthropic(messages, maxTokens);
    case 'openrouter':
      return callOpenRouter(messages, maxTokens);
    case 'ollama':
      return callOllama(messages, maxTokens);
    default:
      return '';
  }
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
    .map((h) => ({
      role: h.role,
      content: h.content.slice(0, 1000),
      movieIds: Array.isArray(h.movieIds) ? h.movieIds.map(Number).filter(Number.isFinite).slice(0, 12) : [],
    }));

  const tmdbMode = movies.activeSource() === 'tmdb';

  // Sem IA: com acervo demo o motor por regras ja conhece os filmes; com TMDB
  // ele nao pode sugerir ids do demo (apontariam para outros filmes no TMDB).
  if (!aiAvailable() && !tmdbMode) {
    return { ...recommend(trimmed, safeHistory), provider: 'local', model: null, recommendationSource: 'rules' };
  }

  let ground = [];
  try {
    // Etapa 1: entender o pedido (com o contexto recente) -> consulta de catalogo.
    const shown = new Set(safeHistory.flatMap(h => h.movieIds || []));
    // "mostre mais", "existem mais?", "catalogo deles": herda o assunto do ultimo pedido.
    const lastUser = [...safeHistory].reverse().find(h => h.role === 'user' && !CONTINUATION.test(h.content.slice(0, 80)))?.content
      || [...safeHistory].reverse().find(h => h.role === 'user')?.content;
    const more = CONTINUATION.test(trimmed) && trimmed.length <= 80 && Boolean(lastUser);
    const request = more ? `${lastUser}. ${trimmed}` : trimmed;
    const explicit = analyze(request);
    const regions = [...new Set((request.match(new RegExp(REGION.source, 'gi')) || []).map(r => r.toLowerCase()))];
    const region = regions[0] || '';
    const plan = aiAvailable()
      ? await planQuery(request, safeHistory)
      : { genres: [], person: '', text: '', language: '', decadeFrom: null, decadeTo: null, minRating: null, maxRuntime: null, sort: 'popular' };
    const durationLimit = explicit.maxRuntime ?? plan.maxRuntime;
    const normalizeGenre = text => String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    if (explicit.explicitGenres.length) plan.genres = explicit.explicitGenres;
    // O TMDB nao tem estado/regiao de origem: busca o termo no titulo e na sinopse
    // e nao deixa o humor ("triste" -> Drama) apagar o pedido regional.
    if (region) { plan.text = region; plan.genres = []; plan.person = ''; }
    const specific = Boolean(region || plan.text || plan.person || plan.genres.length || plan.language || plan.decadeFrom || plan.decadeTo || plan.minRating || durationLimit);
    plan.maxRuntime = durationLimit;

    // Etapa 2: consultar o catalogo REAL.
    let candidates = await runQuery({ ...plan, limit: 40 });
    for (const extra of regions.slice(1)) {
      const more2 = await runQuery({ ...plan, text: extra, limit: 40 });
      candidates = [...candidates, ...more2.filter(m => !candidates.some(c => c.id === m.id))];
    }
    const available = candidates.length > 0 ? candidates : await groundingMovies();
    const genreOk = m => {
      const genres = (m.genres || []).map(normalizeGenre);
      return !explicit.negated.some(g => genres.includes(normalizeGenre(g))) &&
        (!explicit.explicitGenres.length || explicit.explicitGenres.some(g => genres.includes(normalizeGenre(g))));
    };
    // Listas do TMDB nao trazem duracao nem nomes de genero: completa os
    // primeiros candidatos (com cache) para que o filtro e o prompt vejam fatos reais.
    const pool = tmdbMode
      ? await Promise.all(available.slice(0, 24).map(async m => {
        if (Number.isFinite(m.runtime) && m.runtime > 0 && (m.genres || []).length) return m;
        try { return { ...m, ...(await movies.facts(m.id)) }; } catch { return m; }
      }))
      : available;
    const regionKeys = regions.map(r => normText(r).slice(0, 5));
    if (process.env.CHAT_DEBUG) console.log("[debug] request=", request, "| more=", more, "| region=", region, "| text=", plan.text, "| cand=", candidates.length, "| pool=", pool.length);
    ground = pool
      .filter(m => !shown.has(m.id) || !more)
      .filter(m => !regionKeys.length || regionKeys.some(k => normText(`${m.title} ${m.original_title || ''} ${m.overview || ''}`).includes(k)))
      .filter(m => !durationLimit || (Number.isFinite(m.runtime) && m.runtime > 0 && m.runtime <= durationLimit))
      .filter(genreOk)
      .slice(0, 16);
    if (!ground.length) {
      const why = more
        ? `Já mostrei todos os títulos que encontrei sobre esse assunto${region ? ` ("${regions.join('/')}")` : ''}; não tenho mais novidades no catálogo.`
        : region
        ? `O catálogo não informa o estado ou a região de origem dos filmes, e não achei títulos que citem "${regions.join("/")}" no nome ou na sinopse.`
        : more
          ? 'Esses são todos os filmes que encontrei sobre esse assunto; não tenho mais títulos novos para mostrar.'
          : 'Não achei filmes no catálogo que satisfaçam essas restrições.';
      return { message: why, recommendations: [], provider: 'local', model: null, recommendationSource: 'rules' };
    }

    if (!aiAvailable()) return groundedFallback(ground, { degraded: false });

    // Etapa 3: a IA escolhe entre os candidatos e escreve a resposta.
    const messages = {
      system: buildSystemPrompt(ground),
      history: [...safeHistory, { role: 'user', content: trimmed }],
    };

    const raw = await callProvider(messages);
    const parsed = sanitize(parseJson(raw.text), ground);
    if (!parsed) throw new Error('Resposta da IA fora do contrato esperado');

    // Titulos da lista citados no texto sem card viram card (texto e cards coerentes).
    for (const m of mentionedGround(parsed.message, ground)) {
      if (parsed.recommendations.length >= 4) break;
      if (!parsed.recommendations.some(r => r.movieId === m.id)) {
        parsed.recommendations.push({ movieId: m.id, why: [m.year, (m.genres || []).slice(0, 2).join(' / '), m.runtime ? `${m.runtime} min` : null].filter(Boolean).join(' · ') });
      }
    }
    // O texto livre do modelo nao pode afirmar filmes fora dos candidatos:
    // titulos citados entre aspas precisam existir na lista fundamentada.
    const foreign = quotedTitlesOutside(parsed.message, ground);
    const text = foreign.length
      ? (parsed.recommendations.length
        ? 'Estes são os filmes do catálogo que melhor combinam com o seu pedido.'
        : null)
      : parsed.message;

    // Sem cards validos do modelo: monta os cards a partir dos MESMOS candidatos
    // reais, nunca de outro acervo.
    if (parsed.recommendations.length === 0) {
      // Se o modelo respondeu com uma pergunta ou disse que nao ha correspondencia,
      // respeita a decisao: nada de cards soltos que contradizem o texto.
      if (/\?\s*$/.test(parsed.message) || foreign.length && /\?/.test(parsed.message)) {
        return { message: parsed.message, recommendations: [], provider: CONFIG.provider, model: raw.model, modelFallback: Boolean(raw.modelFallback), recommendationSource: 'model', candidates: ground.length };
      }
      if (!specific) {
        return { message: parsed.message || 'Me diz um título, gênero, época ou duração que eu procuro no catálogo.', recommendations: [], provider: CONFIG.provider, model: raw.model, modelFallback: Boolean(raw.modelFallback), recommendationSource: 'model', candidates: ground.length };
      }
      const fb = groundedFallback(ground, { degraded: false });
      return {
        message: foreign.length || !parsed.message ? fb.message : parsed.message,
        recommendations: fb.recommendations,
        provider: CONFIG.provider,
        model: raw.model,
        modelFallback: Boolean(raw.modelFallback),
        recommendationSource: 'rules',
        candidates: ground.length,
        completed: true,
      };
    }

    return {
      message: text,
      recommendations: parsed.recommendations,
      provider: CONFIG.provider,
      model: raw.model,
      modelFallback: Boolean(raw.modelFallback),
      recommendationSource: 'model',
      candidates: ground.length,
      ...(foreign.length ? { messageReplaced: true } : {}),
    };
  } catch (err) {
    // Degradacao graceful: a IA cai, o curador local assume.
    console.warn(`[chat] ${CONFIG.provider} falhou (${err.name}); usando motor local.`);
    if (tmdbMode && ground.length) return groundedFallback(ground, { degraded: true });
    if (tmdbMode) {
      return { message: 'Não consegui consultar o catálogo agora. Tente de novo em instantes.', recommendations: [], provider: 'local', model: null, recommendationSource: 'rules', degraded: true };
    }
    return {
      ...recommend(trimmed, safeHistory),
      provider: 'local',
      model: null,
      recommendationSource: 'rules',
      degraded: true,
    };
  }
}

/** Cards montados so com filmes da lista real, com motivo factual (sem inventar enredo). */
function groundedFallback(ground, { degraded }) {
  const picks = [...ground].sort((a, b) => (b.votes || 0) - (a.votes || 0)).slice(0, 4);
  return {
    message: picks.length
      ? 'Estes são os filmes do catálogo que melhor combinam com o seu pedido.'
      : 'Não encontrei no catálogo filmes que correspondam a esse pedido.',
    recommendations: picks.map(m => ({
      movieId: m.id,
      why: [m.year, (m.genres || []).slice(0, 2).join(' / '), m.runtime ? `${m.runtime} min` : null, m.rating ? `nota ${m.rating}` : null].filter(Boolean).join(' · ') || 'Corresponde ao seu pedido.',
    })),
    provider: 'local',
    model: null,
    recommendationSource: 'rules',
    ...(degraded ? { degraded: true } : {}),
  };
}

const CONTINUATION = /\b(mais|outros?|outras?|alem|deles|delas|catalogos?|lista|existem|existe|tem mais)\b/i;
const REGION = /\b(baian[oa]s?|nordestin[oa]s?|pernambucan[oa]s?|cearens[ea]s?|mineir[oa]s?|ga[uú]ch[oa]s?|carioca?s?|paulistan[oa]s?|sertanej[oa]s?)\b/i;
const normText = s => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Filmes da lista cujo titulo aparece (sem aspas) no texto do modelo. */
function mentionedGround(message, ground) {
  const text = ` ${normText(message).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ')} `;
  return ground.filter(m => {
    const t = normText(m.title).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return t.length >= 6 && text.includes(` ${t} `);
  });
}

/** Titulos entre aspas no texto do modelo que nao constam nos candidatos. */
function quotedTitlesOutside(message, ground) {
  const norm = s => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const known = ground.flatMap(m => [norm(m.title), norm(m.original_title)]).filter(Boolean);
  const out = [];
  for (const m of String(message || '').matchAll(/['"“‘]([A-ZÀ-Ý0-9][^'"”’]{2,70})['"”’]/g)) {
    const t = norm(m[1]);
    if (t && !known.some(k => k.includes(t) || t.includes(k))) out.push(m[1]);
  }
  return out;
}

module.exports = { chat, aiAvailable, activeProvider: () => (aiAvailable() ? CONFIG.provider : 'local') };
