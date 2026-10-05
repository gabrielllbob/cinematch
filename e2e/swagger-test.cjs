/**
 * Verifica a documentacao da API:
 * 1. o JSON OpenAPI e valido e cobre todas as rotas reais
 * 2. a UI do Swagger renderiza de verdade no navegador
 * 3. o botao "Try it out" funciona em um endpoint real
 */
const { chromium } = require('playwright');

const results = [];
const ok = (n, d = '') => results.push({ n, pass: true, d });
const fail = (n, d = '') => results.push({ n, pass: false, d });
const check = (c, n, d = '') => (c ? ok(n, d) : fail(n, d));

(async () => {
  // ---------- 1. a especificacao bate com a API real? ----------
  const specRes = await fetch('http://localhost:3000/api-docs.json');
  const spec = await specRes.json();
  check(spec.openapi?.startsWith('3.'), 'OpenAPI 3.x valido', spec.openapi);
  check(!!spec.info?.title, 'titulo presente', spec.info?.title);

  // rotas documentadas
  const documented = Object.keys(spec.paths || {}).map((p) => p.replace('/api', '') || '/');
  console.log('  rotas documentadas:', documented.length, '->', documented.join(', '));

  // chama cada GET documentado e confirma que responde
  const server = 'http://localhost:3000';
  const pathItems = Object.entries(spec.paths);
  let getCount = 0;
  for (const [p, item] of pathItems) {
    if (!item.get) continue;
    getCount++;
    // /{id} precisa de um id real; os demais funcionam com a barra.
    const url = p.includes('{id}') ? p.replace('{id}', '278') : p;
    const res = await fetch(server + url);
    check(res.ok, `GET ${p} responde`, `HTTP ${res.status}`);
  }

  // id invalido precisa ser 400, nao 500 com detalhe interno do TMDB
  const bad = await fetch(`${server}/api/movies/abc`);
  check(bad.status === 400, 'id invalido devolve 400', `HTTP ${bad.status}`);
  const badBody = await bad.json();
  check(!/tmdb|status_code/.test(JSON.stringify(badBody)), 'erro nao expoe detalhe do TMDB',
    JSON.stringify(badBody).slice(0, 60));

  // id numerico inexistente devolve 404
  const missing = await fetch(`${server}/api/movies/9999999`);
  check(missing.status === 404, 'id inexistente devolve 404', `HTTP ${missing.status}`);
  check(getCount === 7, '7 endpoints GET documentados', `${getCount}`);

  // o contrato do /api/movies bate com o que a API devolve
  const real = await (await fetch(`${server}/api/movies?page=1`)).json();
  const schemaProps = Object.keys(spec.components.schemas.MovieListResponse.properties);
  const realKeys = Object.keys(real);
  const faltando = realKeys.filter((k) => !schemaProps.includes(k));
  check(faltando.length === 0, 'contrato de MovieListResponse completo',
    faltando.length ? `faltam: ${faltando}` : `${schemaProps.length} campos`);

  // o schema Movie bate com o filme real
  const movieSchema = Object.keys(spec.components.schemas.Movie.properties);
  const realMovie = Object.keys(real.results[0]);
  const faltaMovie = realMovie.filter((k) => !movieSchema.includes(k));
  check(faltaMovie.length === 0, 'contrato de Movie completo',
    faltaMovie.length ? `faltam: ${faltaMovie}` : `${movieSchema.length} campos`);

  // ---------- 2. a UI renderiza? ----------
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));

  await page.goto('http://localhost:3000/api-docs/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);

  const titulo = await page.title();
  check(/CineMatch/i.test(titulo), 'Swagger UI carregou', titulo);

  const temInfo = await page.locator('.info').count();
  check(temInfo > 0, 'bloco de informacao renderizado');

  // As tags comecam colapsadas (docExpansion: none), entao os .opblock so
  // existem depois de expandir. A UI estar "vazia" aqui e o comportamento
  // esperado, nao um bug.
  const tagsAntes = await page.locator('.opblock-tag').count();
  check(tagsAntes >= 3, 'tags listadas (colapsadas)', `${tagsAntes} tags`);

  const tags = await page.locator('.opblock-tag').allTextContents();
  const temChat = tags.some((t) => /Chat/i.test(t));
  const temCat = tags.some((t) => /Catalogo/i.test(t));
  check(temChat && temCat, 'tags agrupam as rotas', tags.join(' | ').slice(0, 70));

  // expande todas as tags (docExpansion:none deixa data-is-open=false) e conta
  const tagsApos = await page.locator('.opblock-tag').count();
  for (let i = 0; i < tagsApos; i++) {
    await page.locator('.opblock-tag').nth(i).click();
    await page.waitForTimeout(400);
  }
  const abertas = await page.locator('.opblock-tag[data-is-open="true"]').count();
  check(abertas === tagsApos, 'tags expandem ao clicar', `${abertas}/${tagsApos} abertas`);

  const opcoes = await page.locator('.opblock').count();
  check(opcoes >= 8, 'operacoes reveladas ao expandir', `${opcoes} operacoes`);

  // Try it out funciona de verdade? Precisa estar dentro do opblock certo:
  // filtrar .try-out__btn global pega o da primeira operacao em qualquer estado.
  const bloco = page.locator('.opblock').filter({ hasText: '/api/health' }).first();
  await bloco.locator('.opblock-summary').click();
  await page.waitForTimeout(900);

  const tryBtn = bloco.locator('.try-out__btn').first();
  check((await tryBtn.count()) > 0, 'botao "Try it out" existe no endpoint');
  if (await tryBtn.count()) {
    // O Swagger 5 ja abre com tryItOutEnabled, entao o botao pode ja estar
    // em "Cancel" (modo ativo). Clicar nela desliga — so liga se precisar.
    const rotulo = ((await tryBtn.textContent()) || '').trim();
    if (/try it out/i.test(rotulo)) {
      await tryBtn.click();
      await page.waitForTimeout(800);
    }
    const execute = bloco.locator('.execute').first();
    check((await execute.count()) > 0, 'botao Execute disponivel no modo interativo', `botao: ${rotulo}`);
    if (await execute.count()) {
      await execute.click();
      await page.waitForTimeout(3000);
      const temResposta = await bloco.locator('.responses-table .response, .live-responses-table .response').count();
      check(temResposta > 0, '"Try it out" executa e mostra resposta', `${temResposta} resposta(s)`);
      const corpo = (await bloco.textContent()) || '';
      check(/cinematch-api/.test(corpo), 'resposta real do backend na UI',
        corpo.match(/cinematch-api.{0,30}/)?.[0] || 'nao encontrado');
    }
  }

  await page.screenshot({ path: 'docs/assets/screenshots/11-swagger.png' });
  await browser.close();

  console.log('\n======== DOCUMENTACAO DA API ========');
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  — ' + r.d : ''}`);
  const pass = results.filter((r) => r.pass).length;
  const real_errs = errs.filter((e) => !/favicon/i.test(e));
  console.log(`\n${pass}/${results.length} passaram | erros de pagina: ${real_errs.length}`);
  if (real_errs.length) console.log(real_errs.slice(0, 2).join('\n'));
  process.exit(pass === results.length ? 0 : 1);
})();
