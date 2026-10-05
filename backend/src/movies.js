/**
 * Servico de filmes: abstrai a origem dos dados (TMDB real ou catalogo demo).
 * A UI nunca sabe qual das duas esta ativa.
 */

const { catalog, byId, genres, IMG, BACKDROP } = require('./data/catalog');

const CONFIG = {
  useTmdb: String(process.env.USE_TMDB || '').toLowerCase() === 'true',
  apiKey: process.env.TMDB_API_KEY || '',
  baseUrl: process.env.TMDB_BASE_URL || 'https://api.themoviedb.org/3',
  language: process.env.TMDB_LANGUAGE || 'pt-BR',
};

const activeSource = () => (CONFIG.useTmdb && CONFIG.apiKey ? 'tmdb' : 'demo');

/** Mapeia um filme do TMDB para o formato interno da UI. */
function normalizeTmdb(m) {
  return {
    id: m.id,
    title: m.title || m.original_title,
    original_title: m.original_title || m.title,
    year: Number((m.release_date || '').slice(0, 4)) || null,
    rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : null,
    runtime: m.runtime ?? null,
    genres: (m.genres || []).map((g) => g.name),
    director: m.director || null,
    cast: (m.cast || []).slice(0, 5).map((c) => c.name),
    overview: m.overview || 'Sem sinopse disponivel.',
    poster_path: m.poster_path || null,
    poster: m.poster_path ? `${IMG}${m.poster_path}` : null,
    backdrop_path: m.backdrop_path || null,
    backdrop: m.backdrop_path ? `${BACKDROP}${m.backdrop_path}` : null,
    trailer: m.video || null,
    // /discover e /search devolvem so `genre_ids`; /movie devolve `genres`.
    // Preservamos os ids para o enrich() resolver os nomes depois.
    genre_ids: m.genre_ids || null,
  };
}

async function tmdbGet(path, params = {}) {
  // Concatenacao manual, e nao new URL(): um path com barra inicial
  // descartaria o "/3" do base e a chamada cairia em /discover/movie (404).
  const base = CONFIG.baseUrl.replace(/\/+$/, '');
  const url = new URL(`${base}${path.startsWith('/') ? path : `/${path}`}`);
  url.searchParams.set('api_key', CONFIG.apiKey);
  url.searchParams.set('language', CONFIG.language);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`TMDB ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

/** Lista com filtros combinaveis. */
async function list({ genre, yearFrom, yearTo, minRating, page = 1 } = {}) {
  if (activeSource() === 'tmdb') {
    const withGenres = genre
      ? { with_genres: await genreId(genre) }
      : {};
    const data = await tmdbGet('/discover/movie', {
      sort_by: 'popularity.desc',
      'vote_average.gte': minRating || undefined,
      'primary_release_date.gte': yearFrom ? `${yearFrom}-01-01` : undefined,
      'primary_release_date.lte': yearTo ? `${yearTo}-12-31` : undefined,
      page,
      ...withGenres,
    });
    const results = (await enrich(data.results.map(normalizeTmdb)));
    return { results, total: data.total_results, source: 'tmdb' };
  }

  // Demo: filtros aplicados localmente.
  let list = [...catalog];
  if (genre) list = list.filter((m) => m.genres.includes(genre));
  if (yearFrom) list = list.filter((m) => m.year >= Number(yearFrom));
  if (yearTo) list = list.filter((m) => m.year <= Number(yearTo));
  if (minRating) list = list.filter((m) => m.rating >= Number(minRating));
  list.sort((a, b) => b.rating - a.rating);
  return { results: list, total: list.length, source: 'demo' };
}

/**
 * O /discover do TMDB nao devolve `genres` por filme (so ids). Sem isso os
 * cards aparecem sem chips de genero. Busca o mapa genero-id -> nome uma vez
 * e decora, em vez de pedir /movie/{id} para cada card da grade.
 */
let genreNameCache = { key: '', map: new Map() };
async function genreNames() {
  if (genreNameCache.key === CONFIG.apiKey) return genreNameCache.map;
  try {
    const data = await tmdbGet('/genre/movie/list');
    const map = new Map((data.genres || []).map((g) => [g.id, g.name]));
    genreNameCache = { key: CONFIG.apiKey, map };
    return map;
  } catch {
    return new Map();
  }
}

/** Enriquece a lista com nomes de genero e diretor quando faltarem. */
async function enrich(results) {
  const needsGenres = results.some((m) => !m.genres?.length);
  const map = needsGenres ? await genreNames() : new Map();
  return results.map((m) => {
    const out = { ...m };
    if (!out.genres?.length && out.genre_ids?.length) {
      out.genres = out.genre_ids.map((id) => map.get(id)).filter(Boolean);
      delete out.genre_ids;
    }
    if (!out.genres) out.genres = [];
    return out;
  });
}

/** Busca por titulo ou ator, com debounce no cliente. */
async function search(q) {
  const term = String(q || '').trim();
  if (!term) return { results: [], total: 0, source: activeSource() };

  if (activeSource() === 'tmdb') {
    const data = await tmdbGet('/search/multi', { query: term, include_adult: 'false' });
    const results = (await enrich(
      data.results.filter((r) => r.media_type === 'movie').map(normalizeTmdb),
    ));
    return { results, total: results.length, source: 'tmdb' };
  }

  const needle = term
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const hit = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .includes(needle);

  const results = catalog.filter(
    (m) =>
      hit(m.title) ||
      hit(m.original_title) ||
      hit(m.director) ||
      m.cast.some(hit) ||
      m.genres.some(hit),
  );
  return { results, total: results.length, source: 'demo' };
}

/** Detalhes completos + trailer do YouTube. */
async function detail(id) {
  const movieId = Number(id);

  if (activeSource() === 'tmdb') {
    const [m, credits, videos] = await Promise.all([
      tmdbGet(`/movie/${movieId}`),
      tmdbGet(`/movie/${movieId}/credits`),
      tmdbGet(`/movie/${movieId}/videos`),
    ]);
    const crew = credits.credits || [];
    const trailer =
      (videos.results || []).find((v) => v.type === 'Trailer' && v.site === 'YouTube') ||
      (videos.results || []).find((v) => v.site === 'YouTube');
    return {
      ...normalizeTmdb({ ...m, runtime: m.runtime, video: trailer?.key || null }),
      director: crew.find((c) => c.job === 'Director')?.name || null,
      cast: (crew || []).filter((c) => c.job === 'Actor').map((c) => c.name).slice(0, 5),
    };
  }

  const m = byId.get(movieId);
  if (!m) return null;
  return m;
}

async function genreId(genre) {
  const data = await tmdbGet('/genre/movie/list');
  const found = (data.genres || []).find(
    (g) => g.name.toLowerCase() === String(genre).toLowerCase(),
  );
  return found?.id;
}

async function listGenres() {
  if (activeSource() === 'tmdb') {
    const data = await tmdbGet('/genre/movie/list');
    return data.genres.map((g) => g.name);
  }
  return genres;
}

/**
 * IDs dos filmes populares, usados para ancorar a IA no acervo certo.
 * Com TMDB ligado busca do próprio TMDB; sem chave, cai no catalogo demo.
 * Existe para que o grounding da IA acompanhe o catalogo que o usuario ve.
 */
let popularCache = { key: '', ids: [] };
async function popularIds() {
  if (activeSource() !== 'tmdb') return catalog.map((m) => m.id);
  if (popularCache.key === CONFIG.apiKey) return popularCache.ids;

  try {
    const data = await tmdbGet('/movie/top_rated', { 'vote_count.gte': 500, page: 1 });
    // Segunda pagina em paralelo: mais contexto sem custo de latencia extra.
    const p2 = tmdbGet('/movie/popular', { page: 1 });
    const more = await p2.catch(() => ({ results: [] }));
    const ids = [...(data.results || []), ...(more.results || [])]
      .map((m) => m.id)
      .filter((id) => Number.isInteger(id));
    popularCache = { key: CONFIG.apiKey, ids };
    return ids;
  } catch (err) {
    console.warn('[grounding] nao foi possível popular do TMDB:', err.message);
    return catalog.map((m) => m.id);
  }
}

module.exports = { list, search, detail, listGenres, activeSource, catalog, popularIds };
