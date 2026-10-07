/**
 * Verificacao do feed infinito: rolar deve anexar filmes sem repetir nem
 * perder a posicao, e trocar filtro deve recomecar do inicio.
 */
const { chromium } = require('playwright');

const results = [];
const ok = (n, d = '') => results.push({ n, pass: true, d });
const fail = (n, d = '') => results.push({ n, pass: false, d });
const check = (cond, n, d = '') => (cond ? ok(n, d) : fail(n, d));

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));

  await p.goto('http://localhost:4200', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('app-movie-card', { timeout: 25000 });
  await p.waitForTimeout(1500);

  const count = () => p.locator('app-movie-card').count();

  /**
   * Espera o feed estabilizar: cards na tela E o contador fora de
   * "Carregando…". Sleep fixo e fragil — a resposta do TMDB varia.
   */
  const esperarCards = (pagina) =>
    pagina
      .waitForFunction(
        () => {
          const t = (document.querySelector('.count')?.textContent || '').trim();
          return !/Carregando/.test(t)
            && t.length > 0
            && document.querySelectorAll('app-movie-card').length > 0;
        },
        null,
        { timeout: 20000 },
      )
      .catch(() => {});
  const titles = () => p.locator('app-movie-card .title').allTextContents();

  // --- paginacao saiu de cena ---
  const temPager = await p.locator('.pager__btn').count();
  check(temPager === 0, 'botao de paginacao removido', `${temPager} encontrado(s)`);

  const temSentinel = await p.locator('.sentinel').count();
  check(temSentinel === 1, 'sentinela presente', `${temSentinel}`);

  // --- carga inicial ---
  const inicial = await count();
  check(inicial >= 20, 'primeira pagina carregada', `${inicial} cards`);
  const t0 = await titles();
  const semDup = new Set(t0).size === t0.length;
  check(semDup, 'sem duplicados na carga inicial', `${t0.length} titulos, ${new Set(t0).size} unicos`);

  // --- contador mostra o total ---
  const cnt = (await p.locator('.count').textContent())?.replace(/\s+/g, ' ').trim();
  /Mostrando \d+ de [\d.]+/.test(cnt || '')
    ? ok('contador mostra progresso', cnt)
    : fail('contador mostra progresso', String(cnt));

  // --- rolar carrega mais ---
  // `mouse.wheel(0, 3000)` rola bem menos que o pedido e nao alcanca o
  // sentinela; scrollTo(bottom) e determinista.
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await p.waitForTimeout(2500);
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await p.waitForTimeout(3000);
  const depois = await count();
  check(depois > inicial, 'rolar carrega mais filmes', `${inicial} -> ${depois}`);

  const t1 = await titles();
  const dupDepois = t1.length - new Set(t1).size;
  check(dupDepois === 0, 'nenhum duplicado apos rolar', `${dupDepois} repetido(s)`);

  // a ordem do inicio se mantem (anexou, nao substituiu)
  const preservaInicio = t0.every((t, i) => t1[i] === t);
  check(preservaInicio, 'ordem original preservada apos anexar');

  // --- indicador de carregamento aparece DURANTE a carga ---
  // Ele so existe enquanto loadingMore() e true (poucos ms), entao precisa ser
  // observado em paralelo ao scroll, nao depois dele.
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(600);
  const spin = p.locator('.feed-more');
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const viuSpinner = await spin
    .waitFor({ state: 'visible', timeout: 6000 })
    .then(() => true)
    .catch(() => false);
  check(viuSpinner, 'indicador "carregando mais" aparece');
  await p.waitForTimeout(2200);

  // --- muito scroll: continua carregando sem travar ---
  for (let i = 0; i < 5; i++) {
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await p.waitForTimeout(1400);
  }
  const muito = await count();
  check(muito > depois, 'scroll profundo continua carregando', `${depois} -> ${muito}`);

  // --- trocar filtro reinicia o feed ---
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(500);
  await p.locator('.pill', { hasText: /^ Terror $/ }).first().click({ noWaitAfter: true });
  await esperarCards(p);
  const aposFiltro = await count();
  check(aposFiltro <= 20 && aposFiltro > 0, 'filtro reinicia o feed', `${muito} -> ${aposFiltro}`);

  // --- ordenacao tambem reinicia ---
  await p.locator('.field__select').selectOption('newest');
  await esperarCards(p);
  const aposSort = await count();
  check(aposSort <= 20 && aposSort > 0, 'ordenar reinicia o feed', `${aposFiltro} -> ${aposSort}`);

  // --- busca textual nao pagina ---
  // Espera a RESPOSTA de /search antes de ler: durante o debounce o
  // contador ja mostra o termo novo com a contagem antiga.
  const respBusca = p.waitForResponse(
    (r) => r.url().includes('/api/movies/search') && r.status() === 200,
    { timeout: 20000 },
  );
  await p.locator('.search__input').fill('matrix');
  await respBusca.catch(() => {});
  await esperarCards(p);
  const buscaCount = await count();
  const sentinelNaBusca = await p.locator('.sentinel').count();
  check(sentinelNaBusca === 0, 'sentinela some durante a busca', `${sentinelNaBusca}`);
  check(buscaCount > 0 && buscaCount < 60, 'busca devolve resultado curto', `${buscaCount} resultados`);

  await p.screenshot({ path: 'docs/assets/screenshots/10-feed-infinito.png', fullPage: false });

  await b.close();

  console.log('\n======== FEED INFINITO ========');
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  — ' + r.d : ''}`);
  const pass = results.filter((r) => r.pass).length;
  const real = errs.filter((e) => !/favicon|net::ERR|youtube/i.test(e));
  console.log(`\n${pass}/${results.length} passaram | erros de console: ${real.length}`);
  if (real.length) console.log(real.slice(0, 2).join('\n'));
  process.exit(pass === results.length && real.length === 0 ? 0 : 1);
})();
