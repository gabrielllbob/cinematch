/**
 * Consulta ao catalogo para o chatbot.
 *
 * O prompt nao cabe no catalogo inteiro (20.000 filmes), entao o caminho e:
 * 1. a IA interpreta a mensagem do usuario e devolve uma CONSULTA
 *    (generos, decade, nota, duracao, termo livre);
 * 2. esta camada roda essa consulta no catalogo real (TMDB ou local);
 * 3. a IA recebe so os candidatos encontrados e escolhe os 2 a 4.
 *
 * Assim o Cinepipo enxerga o acervo inteiro sem nunca estourar o contexto.
 */

const { catalog, IMG } = require('./data/catalog');

/** Executa uma consulta no catalogo. Sempre devolve uma lista. */
async function runQuery(q) {
  const source = process.env.USE_TMDB === 'true' && process.env.TMDB_API_KEY ? 'tmdb' : 'demo';
  if (source === 'tmdb') return queryTmdb(q);
  return queryLocal(q);
}

/** Descobre o genero no TMDB pelo nome, em portugues ou ingles. */
let genreCache = { key: '', map: new Map() };
async function genreMap() {
  if (genreCache.key === process.env.TMDB_API_KEY) return genreCache.map;
  try {
    const res = await tmdbFetch('/genre/movie/list');
    genreCache = { key: process.env.TMDB_API_KEY, map: new Map(res.genres.map((g) => [g.id, g.name])) };
  } catch {
    genreCache = { key: 'erro', map: new Map() };
  }
  return genreCache.map;
}

async function tmdbFetch(path, params = {}) {
  const base = (process.env.TMDB_BASE_URL || 'https://api.themoviedb.org/3').replace(/\/+$/, '');
  const url = new URL(`${base}${path.startsWith('/') ? path : `/${path}`}`);
  url.searchParams.set('api_key', process.env.TMDB_API_KEY);
  url.searchParams.set('language', process.env.TMDB_LANGUAGE || 'pt-BR');
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  return res.json();
}

/** Normaliza um filme do TMDB para o formato enxuto que o prompt usa. */
function shape(m) {
  return {
    id: m.id,
    title: m.title || m.original_title,
    year: m.release_date ? Number(m.release_date.slice(0, 4)) : null,
    rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : null,
    votes: m.vote_count || 0,
    runtime: m.runtime ?? null,
    genres: (m.genres || []).map((g) => g.name),
    overview: (m.overview || '').slice(0, 220),
    poster: m.poster_path ? `${IMG}${m.poster_path}` : null,
  };
}

/**
 * Procura uma pessoa no TMDB.
 *
 * O TMDB devolve varias entradas para o mesmo nome (homônimos, duplicatas
 * parciais): "Eisenstein" retorna um profile vazio e o certo, "Vertov"
 * idem. Pegar results[0] Escolhe o errado e a consulta volta sem filmes.
 * Entao testamos os candidatos e ficamos com quem realmente dirigiu/atuou.
 */
async function findPerson(name) {
  try {
    const data = await tmdbFetch('/search/person', { query: name, page: 1 });
    const candidates = (data.results || []).slice(0, 5);
    if (!candidates.length) return null;

    for (const hit of candidates) {
      // known_for_department vem como STRING ("Directing"/"Acting").
      const dept = String(hit.known_for_department || '').toLowerCase();
      const kind = dept === 'directing' ? 'director' : 'actor';
      // Perfil homonimo costuma ter 0 creditos — é o sinal de entrada errada.
      const credits = await personCreditCount(hit.id, kind);
      if (credits > 0) {
        return { id: hit.id, name: hit.name, kind, credits };
      }
    }
    // Nenhum tem creditos: devolve o primeiro mesmo assim, para o chamador
    // tentar o fallback por texto.
    const dept = String(candidates[0].known_for_department || '').toLowerCase();
    return { id: candidates[0].id, name: candidates[0].name, kind: dept === 'directing' ? 'director' : 'actor', credits: 0 };
  } catch {
    return null;
  }
}

/** Quantos filmes a pessoa dirigiu/atuou (1 chamada barata por candidato). */
async function personCreditCount(personId, kind) {
  try {
    const data = await tmdbFetch(`/person/${personId}/movie_credits`);
    if (kind === 'director') {
      return (data.crew || []).filter((c) => c.job === 'Director').length;
    }
    return (data.cast || []).filter((c) => !/^Self$|^Archive Footage$/i.test(c.character || '')).length;
  } catch {
    return 0;
  }
}

/**
 * Filmes de uma pessoa. Para diretor, usa o `crew` filtrando job=Director —
 * o `cast` de um diretor traz participações como "Self" e making-of, que
 * poluem a lista. Para ator, usa o `cast`.
 */
async function moviesByPerson(personId, kind, limit) {
  // Perfil sem creditos: homonimo errado. Devolve vazio para o chamador
  // tentar a busca por texto.
  if (!personId) return [];
  try {
    const data = await tmdbFetch(`/person/${personId}/movie_credits`);
    let raw;
    if (kind === 'director') {
      raw = (data.crew || []).filter((c) => c.job === 'Director');
    } else {
      raw = (data.cast || []).filter((c) => !/^Self$|^Archive Footage$/i.test(c.character || ''));
    }
    // Ordena por voto: o mais conhecido da carreira primeiro, que e o que
    // a maioria das vezes quer dizer com "algo do/desse diretor".
    raw.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
    const ids = raw.slice(0, limit).map((m) => m.id);
    if (!ids.length) return [];

    // /discover com o filtro de genero, se houver, sobre os ids encontrados.
    if (kind === 'director' || !ids.length) {
      const detail = await Promise.all(
        ids.slice(0, limit).map((id) => tmdbFetch(`/movie/${id}`).then((m) => shape(m)).catch(() => null)),
      );
      return detail.filter(Boolean);
    }

    // Ator: os ids ja vem com os metadados basicos.
    return raw.slice(0, limit).map(shape);
  } catch {
    return [];
  }
}

async function queryTmdb(q) {
  try {
    const limit = q.limit || 40;

    // 1) Pessoa: diretor, ator, roteirista. O /search/movie so casa por
    // TITULO, entao "algo do Kubrick" traria so documentarios sobre ele.
    // Buscando a pessoa e pegando os filmes que ela dirigiu/atuou, acerta.
    if (q.person) {
      const people = await findPerson(q.person);
      // credits === 0: todos os homônimos vieram vazios, não adianta seguir.
      if (people && people.credits > 0) {
        const movies = await moviesByPerson(people.id, people.kind, limit);
        if (movies.length) return movies;
      }
    }

    // 1b) Titulo/franquia citado: a busca textual vem ANTES do genero, senao
    // "os Maze Runner" viraria "ficcao cientifica popular" e perderia a saga.
    if (q.text) {
      const found = await tmdbFetch('/search/movie', { query: q.text, include_adult: 'false', page: 1 });
      const hits = (found.results || []).filter((m) => (m.vote_count || 0) >= 50).slice(0, limit).map(shape);
      if (hits.length) return hits;
    }

    // 2) Genero: /discover com filtros estruturados.
    if (q.genres?.length) {
      const map = await genreMap();
      const ids = q.genres.map((name) => {
        const key = String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        for (const [id, gname] of map) {
          if (String(gname).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === key) {
            return id;
          }
        }
        return null;
      }).filter(Boolean);

      if (ids.length) {
        // /discover so aceita UM genero por with_genres; para varios, a
        // intersecao nao e suportada. Usa o primeiro e deixa a IA filtrar
        // o resto pelos candidatos — a lista ja vem pequena.
        const data = await tmdbFetch('/discover/movie', {
          with_genres: ids.join('|'),
          'primary_release_date.gte': q.decadeFrom ? `${q.decadeFrom}-01-01` : undefined,
          'primary_release_date.lte': q.decadeTo ? `${q.decadeTo}-12-31` : undefined,
          'vote_average.gte': q.minRating || undefined,
          'vote_count.gte': 150,
          with_original_language: q.language || undefined,
          sort_by: q.sort === 'rating' ? 'vote_average.desc' : 'popularity.desc',
          page: 1,
        });
        const movies = (data.results || []).slice(0, limit).map(shape);
        if (movies.length) return movies;
      }
    }

    // 2) Sem genero util: tenta /search/movie com o termo.
    if (q.text) {
      // Busca textual do TMDB acha muita-producao-sobre-assunto ("Kubrick
      // por Kubrick", documentarios). Deduplicar por titulo parece, mas nao
      // resolve. O filtro de votacao e generico nao resolve tambem, porque
      // esses documentarios tem nota alta. O que separa um filme real de um
      // making-of e a presenca no genero principal e a votacao alta — por
      // isso exigimos 1000+ votos, bem acima da media dos documentarios.
      const data = await tmdbFetch('/search/movie', {
        query: q.text,
        include_adult: 'false',
        page: 1,
        'vote_count.gte': 1000,
      });
      const movies = (data.results || []).slice(0, limit).map(shape);
      if (movies.length) return movies;
    }

    // 3) Fallback: descoberto popular filtrado por decada/nota.
    // Orcena: quando o pedido cita um pais/origem, filtramos por
    // with_original_language, senao "brasileiro" traria qualquer coisa.
    const data = await tmdbFetch('/discover/movie', {
      'primary_release_date.gte': q.decadeFrom ? `${q.decadeFrom}-01-01` : undefined,
      'primary_release_date.lte': q.decadeTo ? `${q.decadeTo}-12-31` : undefined,
      'vote_average.gte': q.minRating || undefined,
      'vote_count.gte': 150,
      with_original_language: q.language || undefined,
      sort_by: q.sort === 'rating' ? 'vote_average.desc' : 'popularity.desc',
      page: 1,
    });
    return (data.results || []).slice(0, limit).map(shape);
  } catch (err) {
    console.warn('[catalogo] consulta ao TMDB falhou:', err.message);
    return queryLocal(q);
  }
}

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Consulta sobre o catalogo demo local. */
function queryLocal(q) {
  let list = [...catalog];
  if (q.genres?.length) {
    const wanted = q.genres.map(norm);
    list = list.filter((m) => m.genres.some((g) => wanted.includes(norm(g))));
  }
  if (q.decadeFrom) list = list.filter((m) => m.year >= q.decadeFrom);
  if (q.decadeTo) list = list.filter((m) => m.year <= q.decadeTo);
  if (q.minRating) list = list.filter((m) => m.rating >= q.minRating);
  if (q.maxRuntime) list = list.filter((m) => m.runtime <= q.maxRuntime);
  if (q.text) {
    const t = norm(q.text);
    list = list.filter(
      (m) => norm(m.title).includes(t) || norm(m.director).includes(t) ||
             m.cast.some((c) => norm(c).includes(t)) || m.tags.some((x) => norm(x).includes(t)),
    );
  }
  list.sort((a, b) => (q.sort === 'rating' ? b.rating - a.rating : b.rating - a.rating));
  return list.slice(0, q.limit || 40);
}

module.exports = { runQuery };
