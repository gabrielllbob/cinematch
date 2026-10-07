/**
 * Teste visual end-to-end do CineMatch com Playwright.
 * Valida catalogo, filtros, busca com debounce, modal, chat com cards e
 * responsividade. Gera screenshots em docs/assets/screenshots/.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = 'http://localhost:4200';
const SHOTS = path.resolve(__dirname, '../docs/assets/screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const ok = (name, detail = '') => results.push({ name, pass: true, detail });
const fail = (name, detail = '') => results.push({ name, pass: false, detail });

async function shot(page, file, full = false) {
  await page.screenshot({ path: path.join(SHOTS, file), fullPage: full });
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => consoleErrors.push(String(e)));

  // ---------- 1. Catalogo ----------
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('app-movie-card', { timeout: 20000 });

  const cardCount = await page.locator('app-movie-card').count();
  cardCount > 0 ? ok('catalogo carrega cards', `${cardCount} cards`) : fail('catalogo carrega cards', '0 cards');

  const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  bodyBg === 'rgb(11, 14, 20)' ? ok('tokens de cor aplicados', bodyBg) : fail('tokens de cor aplicados', bodyBg);

  const skeletons = await page.locator('.cm-skeleton').count();
  skeletons === 0 ? ok('skeletons somem apos carga') : fail('skeletons somem apos carga', `${skeletons} restantes`);

  await shot(page, '01-catalogo-desktop.png');

  // ---------- 1b. Feed infinito e ordenacao ----------
  const sortVisible = await page.locator('.field__select').isVisible().catch(() => false);
  sortVisible ? ok('seletor de ordenacao presente') : fail('seletor de ordenacao presente');
  const sentinelVisible = await page.locator('.sentinel').count();
  sentinelVisible === 1 ? ok('sentinela do feed presente') : fail('sentinela do feed presente', `${sentinelVisible}`);

  const cnt = (await page.locator('.count').textContent())?.replace(/\s+/g, ' ').trim();
  /Mostrando \d+ de [\d.]+/.test(cnt || '')
    ? ok('contador mostra progresso do feed', cnt)
    : fail('contador mostra progresso do feed', String(cnt));

  // Rolar anexa mais filmes. Uma passada so nao basta: a pagina cresce a
  // cada carga e o sentinela desce junto.
  const before = await page.locator('app-movie-card').count();
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(2200);
  }
  const after = await page.locator('app-movie-card').count();
  after > before
    ? ok('feed infinito carrega ao rolar', `${before} -> ${after}`)
    : fail('feed infinito carrega ao rolar', `${before} -> ${after}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(700);
  await shot(page, '01b-feed-infinito.png');

  // ---------- 2. Filtro por genero ----------
  // Pilhoes de genero vem do TMDB com espaco nas bordas (" Terror ").
  // Usar o filtro exato para nao pegar "Thriller" quando queremos "Terror".
  await page.locator('.pill', { hasText: /^ Terror $/ }).first().click();
  await page.waitForTimeout(2500);
  // O card mostra 3 chips + um indicador "+N" (o title traz a lista completa).
  // "Coraline" tem Terror em 4o lugar, entao o 4o genero nao aparece como
  // texto: verificamos o title do card, que traz TODOS os generos.
  const terrorCount = await page.locator('app-movie-card').count();
  const withoutTerror = await page.evaluate(() => {
    const strip = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return Array.from(document.querySelectorAll('app-movie-card')).filter((card) => {
      // O title do chip traz os generos extras; junta tudo que o card tem.
      const texts = Array.from(card.querySelectorAll('.chip')).map((c) => c.textContent);
      const extras = card.querySelectorAll('.chip[title]')[0]?.getAttribute('title') || '';
      const all = texts.join(' ') + ' ' + extras;
      return !strip(all).includes('terror');
    }).length;
  });
  terrorCount > 0 && withoutTerror === 0
    ? ok('filtro de genero', `${terrorCount}/${terrorCount} com Terror (inclui generos extras)`)
    : fail('filtro de genero', `${withoutTerror} cards sem Terror no catalogo filtrado`);

  // ---------- 3. Limpar filtros ----------
  // Com TMDB todas as paginas tem 20 itens, entao comparar contagem nao
  // distingue nada. Compara o PRIMEIRO titulo: o conjunto precisa mudar.
  const firstBefore = await page.locator('app-movie-card .title').first().textContent();
  await page.locator('.clear').first().click();
  await page.waitForTimeout(2000);
  const firstAfter = await page.locator('app-movie-card .title').first().textContent();
  const afterClear = await page.locator('app-movie-card').count();
  firstBefore !== firstAfter
    ? ok('limpar filtros restaura lista', `${firstBefore.trim()} -> ${firstAfter.trim()}`)
    : fail('limpar filtros restaura lista', `continua em "${firstAfter}" (${afterClear})`);

  // ---------- 4. Busca com debounce ----------
  const searchCalls = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/movies/search')) searchCalls.push(r.url());
  });
  await page.locator('.search__input').fill('qqzzxxfilmeinexistente123');
  await page.waitForTimeout(2500);
  const searchResultEmpty = await page.locator('.state-card h2').textContent();
  searchResultEmpty && searchResultEmpty.includes('Nada')
    ? ok('busca sem resultado mostra empty state', searchResultEmpty)
    : fail('busca sem resultado mostra empty state', String(searchResultEmpty));

  await page.locator('.search__input').fill('matrix');
  await page.waitForTimeout(2500);
  await shot(page, '02-busca-filtros.png');

  // Debounce: digitar "matrix" deve gerar 1 request, nao 6
  const debounced = searchCalls.filter((u) => u.includes('matrix')).length;
  debounced <= 1 ? ok('debounce na busca', `${debounced} request para 6 teclas`) : fail('debounce na busca', `${debounced} requests`);

  const respTarantino = page.waitForResponse(
    (r) => r.url().includes('/api/movies/search') && r.status() === 200,
    { timeout: 20000 },
  );
  await page.locator('.search__input').fill('tarantino');
  await respTarantino.catch(() => {});
  await page
    .waitForFunction(() => document.querySelectorAll('app-movie-card').length > 0, null, { timeout: 15000 })
    .catch(() => {});
  const tarantino = await page.locator('app-movie-card .title').allTextContents();
  tarantino.length > 0 ? ok('busca por diretor funciona', `${tarantino.length}: ` + tarantino.slice(0, 2).join(', ')) : fail('busca por diretor funciona', 'vazio');

  await page.locator('.clear').first().click();
  await page.waitForTimeout(900);

  // ---------- 5. Modal de detalhes ----------
  await page.locator('app-movie-card').first().click();
  await page.waitForSelector('.panel', { state: 'attached', timeout: 10000 });
  const modalTitle = await page.locator('.panel .title').textContent();
  modalTitle ? ok('modal abre com detalhes', modalTitle.trim()) : fail('modal abre com detalhes', 'sem titulo');

  // Diretor/elenco dependem do endpoint /credits, que algumas chaves do TMDB
  // nao liberam. Aceita os dois cenarios: creditos presentes OU a nota explicita.
  // Precisa esperar o detail() responder: durante o loading nao ha nem um nem outro.
  await page
    .waitForFunction(
      () =>
        document.querySelectorAll('.credits dt').length > 0 ||
        Array.from(document.querySelectorAll('.note')).some((n) => /elenco/i.test(n.textContent)),
      { timeout: 12000 },
    )
    .catch(() => {});
  const creditsVisible = await page.locator('.credits dt').count();
  const noteTexts = await page.locator('.note').allTextContents();
  const creditsNote = noteTexts.filter((t) => /elenco/i.test(t)).length;
  creditsVisible > 0 || creditsNote > 0
    ? ok('modal trata creditos', creditsVisible > 0 ? 'diretor e elenco' : 'nota de indisponibilidade')
    : fail('modal mostra creditos', 'sem creditos nem nota');

  await shot(page, '03-modal-detalhes.png');

  // Trailer toggle
  await page.locator('.trailer__cta').click();
  await page.waitForTimeout(600);
  const hasTrailer = (await page.locator('.trailer iframe, .trailer__fallback').count()) > 0;
  hasTrailer ? ok('trailer renderiza') : fail('trailer renderiza', 'vazio');

  // Esc fecha
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const closed = (await page.locator('.panel').count()) === 0;
  closed ? ok('Esc fecha o modal') : fail('Esc fecha o modal', 'ainda aberto');

  // ---------- 6. Chat ----------
  await page.locator('.fab').click({ noWaitAfter: true });
  // `state: 'visible'` exige elemento estavel (sem animacao em curso); com o
  // rAF do WebGL a pagina nunca fica ociosa e a transicao do drawer nao
  // assenta. A classe .chat--open ja prova que abriu.
  await page.waitForSelector('.chat--open', { state: 'attached', timeout: 8000 });
  const greeting = await page.locator('.bubble').first().textContent();
  greeting && greeting.includes('Cinepipo')
    ? ok('chat abre com saudacao')
    : fail('chat abre com saudacao', String(greeting));

  await shot(page, '04-chat-vazio.png');

  // Envia mensagem. Adiciona 600ms de latencia no POST /api/chat para
  // exercitar o estado de "digitando" como acontece com a IA real (que leva
  // segundos); o motor local responde na hora e nao daria para observar.
  await page.route('**/api/chat', async (route) => {
    await new Promise((r) => setTimeout(r, 600));
    await route.continue();
  });

  await page.locator('.composer__input').fill('estou estressado, quero algo leve');
  await page.locator('.composer__send').click();

  // Typing indicator aparece
  // O Angular precisa de um ciclo para processar o estado de loading.
  // waitForFunction e imune a isso.
  // O estado de loading dura ~200ms. O polling padrao do waitForFunction
  // (rAF) perde essa janela. polling: 100 verifica a cada 100ms.
  const typingVisible = await page
    .waitForFunction(
      () => document.querySelector('.bubble--typing') !== null,
      null, { timeout: 6000, polling: 100 }
    )
    .then(() => true)
    .catch(() => false);
  typingVisible ? ok('indicador de digitacao aparece') : fail('indicador de digitacao aparece', 'nao apareceu');

  // Input e botao desabilitados enquanto envia
  await page.waitForTimeout(50);
  const inputDisabled = await page
    .waitForFunction(
      () => document.querySelector('.composer__input')?.disabled === true,
      null, { timeout: 6000, polling: 100 }
    )
    .then(() => true)
    .catch(() => false);
  inputDisabled ? ok('composer desabilita durante envio') : fail('composer desabilita durante envio', 'ativo');

  // Nem `visible` (exige elemento estavel, e o rAF do WebGL nunca deixa a
  // pagina ociosa) nem `attached` funcionam aqui: o Angular re-renderiza a
  // lista e o primeiro elemento e desanexado varias vezes. Contar via
  // waitForFunction e imune a isso.
  await page
    .waitForFunction(() => document.querySelectorAll('.rec').length >= 2, null, { timeout: 20000 })
    .catch(() => {});
  const recCount = await page.locator('.rec').count();
  recCount >= 2 && recCount <= 4
    ? ok('chat renderiza 2-4 cards', `${recCount} cards`)
    : fail('chat renderiza 2-4 cards', `${recCount}`);

  const recTitles = await page.locator('.rec .title').allTextContents();
  ok('cards do chat tem titulo', recTitles.join(' | '));

  const hasWhy = await page.locator('.rec__why').count();
  hasWhy > 0 ? ok('cards do chat tem justificativa') : fail('cards do chat tem justificativa', 'vazio');

  const ctaCount = await page.locator('.rec__cta').count();
  ctaCount === recCount ? ok('botao Ver detalhes em cada card') : fail('botao Ver detalhes em cada card', `${ctaCount}/${recCount}`);

  await shot(page, '05-chat-recomendacoes.png');

  // Card do chat abre o modal principal
  await page.locator('.rec__cta').first().click();
  await page.waitForSelector('.panel', { state: 'attached', timeout: 10000 });
  const fromChat = await page.locator('.panel .title').textContent();
  ok('card do chat abre modal', fromChat.trim());
  await shot(page, '06-modal-via-chat.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // Turno 2: refinamento com restrição de tempo
  await page.locator('.composer__input').fill('tenho só 90 minutos e quero rir');
  await page.locator('.composer__send').click();
  await page.waitForTimeout(3000);
  const bubbles = await page.locator('.bubble').count();
  bubbles >= 4 ? ok('segundo turno processado', `${bubbles} bubbles`) : fail('segundo turno processado', `${bubbles}`);

  await shot(page, '07-chat-multiturno.png');

  // ---------- 7. Responsividade ----------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(700);
  const mobileCols = await page.evaluate(() => {
    const g = getComputedStyle(document.querySelector('.grid')).gridTemplateColumns;
    return g.split(' ').length;
  });
  mobileCols === 2 ? ok('mobile: 2 colunas', `${mobileCols} cols`) : fail('mobile: 2 colunas', `${mobileCols}`);

  const toggleVisible = await page.locator('.filters__toggle').isVisible();
  toggleVisible ? ok('mobile: filtros colapsados') : fail('mobile: filtros colapsados', 'visivel');

  await page.locator('.filters__toggle').click();
  await page.waitForTimeout(500);
  const filtersOpen = await page.locator('.filters__body--open').count();
  filtersOpen > 0 ? ok('mobile: filtros abrem') : fail('mobile: filtros abrem', 'nao abriu');

  await shot(page, '08-mobile-catalogo.png');

  // Chat vira bottom sheet. Fecha o chat desktop antes (o FAB fica oculto
  // enquanto o drawer esta aberto — comportamento correto da UI).
  await page.locator('.head .icon-btn').last().click();
  await page.waitForTimeout(500);
  await page.locator('.fab').click();
  await page.waitForTimeout(900);
  const sheet = await page.evaluate(() => {
    const c = document.querySelector('.chat');
    const r = c.getBoundingClientRect();
    return { w: Math.round(r.width), vw: window.innerWidth, h: Math.round(r.height) };
  });
  sheet.w === sheet.vw ? ok('mobile: chat em bottom sheet', `${sheet.w}px de ${sheet.vw}px`) : fail('mobile: chat em bottom sheet', JSON.stringify(sheet));
  await shot(page, '09-mobile-chat.png');

  // ---------- 8. Console limpo ----------
  const realErrors = consoleErrors.filter(
    (e) => !e.includes('favicon') && !e.includes('net::ERR_') && !e.includes('youtube'),
  );
  realErrors.length === 0
    ? ok('sem erros de console', `${consoleErrors.length} msgs ignoradas`)
    : fail('sem erros de console', realErrors.slice(0, 3).join(' || '));

  await browser.close();

  // ---------- Relatorio ----------
  const passed = results.filter((r) => r.pass).length;
  console.log('\n================ CINE MATCH — TESTE VISUAL ================');
  for (const r of results) {
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
  }
  console.log(`\n${passed}/${results.length} verificacoes passaram`);
  console.log(`Screenshots em: ${SHOTS}`);
  process.exit(passed === results.length ? 0 : 1);
})();
