/**
 * CineMatch API — intermedeia o catalogo (TMDB) e a IA para nunca expor
 * chaves no browser.
 */

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const express = require('express');

const swaggerUi = require('swagger-ui-express');

const movies = require('./movies');
const ai = require('./ai');
const { greeting } = require('./prompts');
const openapi = require('./openapi');

const app = express();
const PORT = Number(process.env.PORT || 3000);

const HOST = process.env.HOST || '127.0.0.1';
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '24kb' }));
let chatWindowStart = Date.now(), chatCount = 0, chatInFlight = 0;

/** Envolve handlers async para que rejeicoes virem 500 em vez de travar. */
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((err) => {
  console.error(`[${req.method}] falha interna`, err.name);
  res.status(500).json({ error: 'erro interno' });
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
  if (typeof message !== 'string' || !message.trim() || message.length > 600) {
    return res.status(400).json({ error: 'message deve ter entre 1 e 600 caracteres' });
  }
  if (history !== undefined && (!Array.isArray(history) || history.length > 12)) {
    return res.status(400).json({ error: 'history deve ter até 12 mensagens' });
  }
  const now = Date.now();
  if (now - chatWindowStart >= 60000) { chatWindowStart = now; chatCount = 0; }
  if (chatCount >= 24 || chatInFlight >= 3) {
    res.set('Retry-After', '60');
    return res.status(429).json({ error: 'Chat temporariamente ocupado. Tente novamente em instantes.' });
  }
  chatCount++;
  chatInFlight++;
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await ai.chat(message, history));
  } finally { chatInFlight--; }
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
app.use(express.static(path.resolve(__dirname, '../../dist/cinematch/browser')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'corpo muito grande' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  console.error('[erro]', err.name);
  res.status(500).json({ error: 'erro interno' });
});

const server = app.listen(PORT, HOST, () => {
  console.log(`CineMatch API pronta na porta ${server.address().port}`);
  console.log(`  catalogo : ${movies.activeSource()}`);
  console.log(`  IA       : ${ai.activeProvider()}`);
});
