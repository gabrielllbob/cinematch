// Avalia a API já em execução; não configura nem imprime credenciais.
const { writeFileSync, mkdirSync } = require('node:fs');
const { dirname } = require('node:path');
const cases = [
  { id: 'C01', message: 'Recomende uma comédia leve de até 120 minutos.', max: 120, genre: 'Comedia' },
  { id: 'C02', message: 'Recomende uma ficção científica de até 120 minutos.', max: 120, genre: 'Ficcao Cientifica' },
  { id: 'C03', message: 'Recomende uma comédia de até 30 minutos.', max: 30, empty: true },
  { id: 'C04', message: 'Quero um drama, sem terror, de até 130 minutos.', max: 130, genre: 'Drama', excluded: 'Terror' },
];
const base = process.env.CINEMATCH_URL || 'http://127.0.0.1:3000';
const out = process.env.CINEMATCH_RESULTS || '.local/avaliacao/curadoria.json';
const norm = v => String(v).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

(async () => {
  const rows = [];
  for (const q of cases) {
    const start = performance.now();
    const r = await fetch(`${base}/api/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: q.message }), signal: AbortSignal.timeout(130000),
    });
    const body = await r.json();
    const ms = Math.round(performance.now() - start);
    const movies = [];
    for (const entry of body.recommendations || []) {
      const d = await fetch(`${base}/api/movies/${entry.movieId}`, { signal: AbortSignal.timeout(15000) });
      const m = d.ok ? await d.json() : {};
      const gs = (m.genres || []).map(norm);
      movies.push({ id: entry.movieId, title: m.title, runtime: m.runtime, genres: m.genres,
        eligible: d.ok && m.runtime > 0 && m.runtime <= q.max && (!q.genre || gs.includes(norm(q.genre))) && (!q.excluded || !gs.includes(norm(q.excluded))) });
    }
    const pass = r.ok && (q.empty ? movies.length === 0 : movies.length > 0 && movies.every(m => m.eligible));
    rows.push({ ...q, status: r.status, ms, provider: body.provider, model: body.model,
      source: body.recommendationSource, degraded: body.degraded ?? false, pass, movies });
    console.log(q.id, body.provider, body.model, `${ms}ms`, pass ? 'adequado' : 'divergente');
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ utc: new Date().toISOString(), rows }, null, 2) + '\n');
})().catch(e => { console.error(e.name, e.message); process.exitCode = 1; });