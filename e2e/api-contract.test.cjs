const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');

test('Contrato HTTP do build integrado (sem chaves)', async (t) => {
  const child = spawn(process.execPath, [path.resolve(__dirname, '../backend/src/server.js')], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', AI_PROVIDER: 'none', USE_TMDB: 'false' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => child.kill());
  const rl = readline.createInterface({ input: child.stdout });
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('servidor não iniciou')), 8000);
    child.once('exit', () => { clearTimeout(timeout); reject(new Error('servidor encerrou')); });
    rl.on('line', line => {
      const match = line.match(/pronta na porta (\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const get = p => fetch(base + p);
  const chat = (body, raw = false) => fetch(base + '/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ? body : JSON.stringify(body),
  });
  await t.test('catálogo, Swagger e frontend compartilham a origem', async () => {
    for (const route of ['/', '/api/movies', '/api-docs.json']) assert.equal((await get(route)).status, 200);
    assert.equal((await get('/api/rota-inexistente')).status, 404);
  });
  await t.test('chat declara origem por regras sem confundir com IA', async () => {
    const r = await chat({ message: 'Quero uma comédia leve' });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const data = await r.json();
    assert.equal(data.provider, 'local');
    assert.equal(data.model, null);
    assert.equal(data.recommendationSource, 'rules');
    assert.ok(data.recommendations.length > 0);
  });
  await t.test('valida JSON e limites antes de consultar o provedor', async () => {
    assert.equal((await chat({ message: 'x'.repeat(601) })).status, 400);
    assert.equal((await chat({ message: 'Olá', history: {} })).status, 400);
    assert.equal((await chat('{', true)).status, 400);
    assert.equal((await chat({ message: 'x'.repeat(26000) })).status, 413);
  });
  await t.test('interrompe o chat ao esgotar o orçamento por minuto', async () => {
    const noMatch = await chat({ message: 'Recomende uma comédia de até 30 minutos' });
    assert.equal(noMatch.status, 200);
    assert.deepEqual((await noMatch.json()).recommendations, []);
    for (let i = 0; i < 22; i++) assert.equal((await chat({ message: 'Oi' })).status, 200);
    const r = await chat({ message: 'Oi' });
    assert.equal(r.status, 429);
    assert.ok(r.headers.get('retry-after'));
  });
});