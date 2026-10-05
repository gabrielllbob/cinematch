/**
 * CineMatch API — intermedeia o catalogo (TMDB) e a IA para nunca expor
 * chaves no browser.
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');

const movies = require('./movies');
const ai = require('./ai');
const { greeting } = require('./prompts');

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
  const movie = await movies.detail(req.params.id);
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
