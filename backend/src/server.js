/**
 * CineMatch API — intermedeia o catalogo (TMDB) e a IA para nunca expor
 * chaves no browser.
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');

const movies = require('./movies');
const ai = require('./ai');
const { greeting } = require('./prompts');
const openapi = require('./openapi');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: '256kb' }));

/** Envolve handlers async para que rejeicoes virem 500 em vez de travar. */
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((err) => {
  console.error(`[${req.method} ${req.path}]`, err.message);
  res.status(500).json({ error: 'erro interno', detail: err.message });
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'cinematch-api',
    movieSource: movies.activeSource(),
    aiProvider: ai.activeProvider(),
    catalogSize: movies.catalog.length,
    uptime: Math.round(process.uptime()),
  });
});

app.get('/api/genres', wrap(async (req, res) => {
  res.json({ genres: await movies.listGenres() });
}));

app.get('/api/movies', wrap(async (req, res) => {
  const { genre, yearFrom, yearTo, minRating, page, sort } = req.query;
  res.json(
    await movies.list({
      genre: genre || undefined,
      yearFrom: yearFrom ? Number(yearFrom) : undefined,
      yearTo: yearTo ? Number(yearTo) : undefined,
      minRating: minRating ? Number(minRating) : undefined,
      page: page ? Number(page) : 1,
      sort: sort || undefined,
    }),
  );
}));

// Opcoes de ordenacao, para a UI nao duplicar a lista.
app.get('/api/sorts', (req, res) => {
  res.json({
    sorts: Object.entries(movies.SORT_OPTIONS).map(([key, o]) => ({ key, label: o.label })),
    default: 'popular',
  });
});

app.get('/api/movies/search', wrap(async (req, res) => {
  res.json(await movies.search(req.query.q));
}));

app.get('/api/movies/:id', wrap(async (req, res) => {
  // Sem esta validacao, um id nao numerico ia pro TMDB, que responde 404
  // com o corpo cru — e o wrap transformava em 500, expondo a mensagem
  // interna do TMDB. Id invalido e 404 do ponto de vista do cliente.
  const movieId = Number(req.params.id);
  if (!Number.isInteger(movieId) || movieId <= 0) {
    return res.status(400).json({ error: 'id invalido', detail: 'Use um id numerico positivo do TMDB.' });
  }

  let movie;
  try {
    movie = await movies.detail(movieId);
  } catch (err) {
    // O TMDB responde 404 quando o id existe no formato mas nao no acervo.
    // Traduzir para 404 mantem o contrato honesto.
    if (/TMDB 404/.test(err.message)) {
      return res.status(404).json({ error: 'filme nao encontrado' });
    }
    throw err;
  }

  if (!movie) return res.status(404).json({ error: 'filme nao encontrado' });
  res.json(movie);
}));

app.post('/api/chat', wrap(async (req, res) => {
  const { message, history } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'campo "message" obrigatorio' });
  }
  res.json(await ai.chat(message, history));
}));

app.get('/api/chat/greeting', (req, res) => {
  res.json({ message: greeting, recommendations: [] });
});

// ---------------------------------------------------------------------------
// Documentacao da API
// ---------------------------------------------------------------------------
// UI em /api-docs e o JSON em /api-docs.json (padrao do ecosystem OpenAPI).
// Os dois ficam sem autenticacao junto com as demais rotas: nesta versao
// nao ha login, e proteger so a documentacao sem proteger a API daria uma
// sensacao falsa de seguranca.
app.get('/api-docs.json', (req, res) => res.json(openapi));
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(openapi, {
    customSiteTitle: 'CineMatch API',
    swaggerOptions: {
      // Agrupar por tag deixa a navegacao mais curta que a ordem alfabetica.
      docExpansion: 'none',
      filter: true,
      tagsSorter: 'alpha',
      tryItOutEnabled: true,
    },
  }),
);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'rota nao encontrada' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[erro]', err);
  res.status(500).json({ error: 'erro interno' });
});

app.listen(PORT, () => {
  console.log(`CineMatch API em http://localhost:${PORT}`);
  console.log(`  catalogo : ${movies.activeSource()}`);
  console.log(`  IA       : ${ai.activeProvider()}`);
});
