/**
 * Teste do GlowCursor (JavaScript puro) integrado ao CineMatch.
 *
 * O efeito e uma camada de TELA CHEIA: a trilha segue o ponteiro por toda a
 * pagina. A primeira versao ficou presa ao topbar (46px de altura) e na
 * pratica nao aparecia — o cursor quase nunca entrava nessa faixa. Este
 * teste cobre exatamente essa regressao: mede pixels acesos no topo, no
 * meio e embaixo, sobre a grade de cards.
 *
 * Notas de ambiente (custaram tempo para descobrir):
 *  - `networkidle` NUNCA estabiliza aqui: os posters do TMDB seguem
 *    carregando em segundo plano. Usar `domcontentloaded` + seletor.
 *  - Com o rAF do WebGL a pagina fica permanentemente "ativa", entao
 *    `reload()` e cliques sem `noWaitAfter` esperam navegacoes que nunca
 *    terminam. Pagina nova em vez de reload.
 *  - Medir pixels exige `preserveDrawingBuffer` (em producao fica off).
 *    A fixture IIFE e gerada por esbuild a partir do MESMO
 *    src/glow-cursor/glow-cursor.js.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const results = [];
const check = (c, n, d = '') => results.push({ n, pass: !!c, d });

const FIXTURE = path.join(__dirname, '_glow-cursor.iife.js');
const RAIZ = path.join(__dirname, '..');

/** As mesmas opcoes usadas pela diretiva no template. */
const OPCOES = {
  color: '#ff0000',
  secondaryColor: '#3e00ff',
  trailLength: 9,
  trailWidth: 2,
  followSpeed: 0.33,
  glowIntensity: 2,
  glowSpread: 3,
  hotspot: 1,
  brightness: 2.5,
  idleTimeout: 2000,
  fadeDuration: 2500,
};

/**
 * Digita na busca e espera o resultado do termo estabilizar.
 *
 * Nao basta observar o DOM: durante o debounce (320ms) o contador JA exibe o
 * termo novo com a contagem ANTIGA ("20 resultados para matrix" com os 20
 * cards do catalogo anterior). Nessa janela a contagem e os cards coincidem,
 * e qualquer condicao baseada em "numero do contador === cards na tela"
 * dispara cedo demais. Esperar a resposta da rede elimina a ambiguidade.
 */
async function buscar(pagina, termo) {
  const resposta = pagina.waitForResponse(
    (r) => r.url().includes('/api/movies/search') && r.status() === 200,
    { timeout: 20000 },
  );
  await pagina.locator('.search__input').fill(termo);
  const chegou = await resposta.then(() => true).catch(() => false);
  if (!chegou) return false;
  return pagina
    .waitForFunction(
      (t) => {
        const txt = (document.querySelector('.count')?.textContent || '').trim();
        return txt.includes(t)
          && !/Carregando/.test(txt)
          && document.querySelectorAll('app-movie-card').length > 0;
      },
      termo,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
}

/** Espera o catalogo completo (sem busca) estabilizar. */
async function esperarCatalogo(pagina) {
  return pagina
    .waitForFunction(
      () => {
        const txt = (document.querySelector('.count')?.textContent || '').trim();
        if (/Carregando/.test(txt) || !txt.includes('Mostrando')) return false;
        const m = txt.match(/de ([\d.]+) filmes/);
        return !!m && document.querySelectorAll('app-movie-card').length > 0;
      },
      null,
      { timeout: 20000 },
    )
    .then(() => true)
    .catch(() => false);
}

/** Passeia o ponteiro numa faixa horizontal e devolve os pixels acesos. */
async function medirNaAltura(pagina, y) {
  for (let i = 0; i < 12; i++) {
    await pagina.mouse.move(120 + i * 80, y + Math.sin(i / 2) * 30);
    await pagina.waitForTimeout(45);
  }
  await pagina.waitForTimeout(250);
  return pagina.evaluate(() => window.__probe.countLitPixels());
}

(async () => {
  // A fixture e artefato de build (gitignored): gera na hora para o teste
  // rodar num clone limpo sem passo manual.
  if (!fs.existsSync(FIXTURE)) {
    console.log('  gerando a fixture (_glow-cursor.iife.js)…');
    execSync(
      'npx esbuild src/glow-cursor/glow-cursor.js --bundle --format=iife '
        + '--global-name=__glow --outfile=e2e/_glow-cursor.iife.js',
      { cwd: RAIZ, stdio: 'ignore' },
    );
  }
  const fixture = fs.readFileSync(FIXTURE, 'utf8');

  const b = await chromium.launch();
  const errs = [];
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));

  await p.goto('http://localhost:4200', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('app-movie-card', { timeout: 30000 });
  await p.addScriptTag({ content: fixture });
  await p.waitForTimeout(2500);

  // ---- a camada de tela cheia ----
  const camada = await p.evaluate(() => {
    const l = document.querySelector('.glow-layer');
    if (!l) return { existe: false };
    const c = l.querySelector('canvas');
    const r = l.getBoundingClientRect();
    return {
      existe: true,
      canvas: !!c,
      cobreViewport:
        Math.round(r.width) === window.innerWidth
        && Math.round(r.height) === window.innerHeight,
      posicao: getComputedStyle(l).position,
      inerte: getComputedStyle(l).pointerEvents === 'none',
      zIndex: getComputedStyle(l).zIndex,
      canvasW: c ? c.width : 0,
      canvasH: c ? c.height : 0,
    };
  });
  check(camada.existe && camada.canvas, 'camada de tela cheia com canvas');
  check(camada.cobreViewport, 'camada cobre a viewport inteira', `${camada.canvasW}x${camada.canvasH}`);
  check(camada.posicao === 'fixed', 'camada e position: fixed', camada.posicao);
  check(camada.inerte, 'camada nao intercepta cliques (pointer-events: none)');
  check(camada.zIndex === '0', 'camada fica atras do conteudo', `z-index ${camada.zIndex}`);

  // ---- a interface continua utilizavel sob a camada ----
  const cardBox = await p.locator('app-movie-card').first().boundingBox();
  const sobOCursor = await p.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return el ? el.tagName : null;
    },
    [cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2],
  );
  check(sobOCursor !== 'CANVAS', 'o canvas nao esta na frente do conteudo', String(sobOCursor));

  await p.locator('app-movie-card').first().click({ noWaitAfter: true });
  await p.waitForTimeout(1200);
  check((await p.locator('.panel').count()) > 0, 'clique no card abre o modal com o efeito ligado');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);

  // ---- instrumentacao: recria a instancia no MESMO lugar ----
  const criou = await p.evaluate((opcoes) => {
    const l = document.querySelector('.glow-layer');
    l.querySelectorAll('canvas').forEach((c) => c.remove());
    window.__probe = window.__glow.createGlowCursor(l, {
      ...opcoes,
      listenTarget: window,
      preserveDrawingBuffer: true,
    });
    return true;
  }, OPCOES);
  check(criou, 'modulo JS puro disponivel no navegador');

  await p.waitForTimeout(400);
  const idle = await p.evaluate(() => window.__probe.countLitPixels());
  check(idle === 0, 'sem ponteiro nao desenha nada', `${idle} px`);

  // ---- >>> A REGRESSAO: o efeito tem de aparecer em TODA a pagina <<< ----
  const noTopo = await medirNaAltura(p, 60);
  // Com trailWidth=2 e trailLength=9 o efeito desenha bem menos
  // pixels que antes (8/34). O minimo realistico com esses valores
  // e ~4000 px; limiar mais baixo reflete a configuracao atual.
  check(noTopo > 3500, 'desenha no topo da pagina', `${noTopo} px`);

  const noMeio = await medirNaAltura(p, 450);
  check(noMeio > 3500, 'desenha no meio da pagina', `${noMeio} px`);

  const embaixo = await medirNaAltura(p, 800);
  check(embaixo > 3500, 'desenha embaixo, sobre a grade de cards', `${embaixo} px`);

  // ---- persistencia: com idleTimeout 3.2s ainda deve estar visivel ----
  await p.waitForTimeout(2000);
  const energia2s = await p.evaluate(() => window.__probe.totalAlpha());
  check(energia2s > 0, 'permanece visivel apos 2s parado', `energia ${energia2s}`);

  // ---- e o fade ainda funciona: parado muito tempo, apaga ----
  // A contagem de pixels satura (o halo fraco fica acima do limiar por
  // muito tempo); a soma de alfa cai de forma monotona.
  await p.waitForTimeout(8000);
  const energiaLongo = await p.evaluate(() => window.__probe.totalAlpha());
  check(
    energiaLongo < energia2s * 0.5,
    'idleFade apaga depois do timeout',
    `energia ${energia2s} -> ${energiaLongo}`,
  );

  // ---- setConfig ao vivo ----
  for (let i = 0; i < 10; i++) { await p.mouse.move(300 + i * 60, 450); await p.waitForTimeout(45); }
  const antes = await p.evaluate(() => window.__probe.countLitPixels());
  await p.evaluate(() => window.__probe.setConfig({ trailWidth: 20, trailLength: 64 }));
  for (let i = 0; i < 10; i++) { await p.mouse.move(900 - i * 60, 450); await p.waitForTimeout(45); }
  const depois = await p.evaluate(() => window.__probe.countLitPixels());
  check(depois > antes, 'setConfig ao vivo altera o efeito', `${antes} -> ${depois} px`);

  // ---- destroy ----
  await p.evaluate(() => window.__probe.destroy());
  await p.waitForTimeout(300);
  const pos = await p.evaluate(() => {
    const l = document.querySelector('.glow-layer');
    return {
      canvases: l.querySelectorAll('canvas').length,
      cards: document.querySelectorAll('app-movie-card').length,
    };
  });
  check(pos.canvases === 0, 'destroy remove o canvas');
  check(pos.cards > 0, 'destroy nao afeta a pagina');

  await p.close();

  // ---- a interface continua funcionando (pagina nova, ver nota acima) ----
  const q = await b.newPage({ viewport: { width: 1440, height: 900 } });
  q.on('pageerror', (e) => errs.push(String(e)));
  q.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await q.goto('http://localhost:4200', { waitUntil: 'domcontentloaded' });
  await q.waitForSelector('app-movie-card', { timeout: 30000 });
  await q.waitForTimeout(2500);

  const buscaOk = await buscar(q, 'matrix');
  const nBusca = await q.locator('app-movie-card').count();
  check(buscaOk && nBusca > 0, 'busca funciona com o efeito', `${nBusca} resultados`);

  await q.locator('.search__input').fill('');
  await esperarCatalogo(q);

  await q.locator('.pill', { hasText: /^ Ação $/ }).first().click({ noWaitAfter: true }).catch(() => {});
  const filtroOk = await esperarCatalogo(q);
  check(filtroOk && (await q.locator('app-movie-card').count()) > 0, 'filtros funcionam com o efeito');

  // ---- responsivo: sem transbordo, camada ajustada ----
  for (const [w, h, rot] of [[390, 844, 'mobile'], [768, 1024, 'tablet'], [1440, 900, 'desktop']]) {
    await q.setViewportSize({ width: w, height: h });
    await q.waitForTimeout(900);
    const r = await q.evaluate(() => {
      const l = document.querySelector('.glow-layer');
      const lr = l.getBoundingClientRect();
      return {
        transbordo: document.documentElement.scrollWidth > window.innerWidth + 1,
        contida: Math.round(lr.width) === window.innerWidth
          && Math.round(lr.height) === window.innerHeight,
      };
    });
    check(!r.transbordo, `sem transbordo horizontal (${rot})`);
    check(r.contida, `camada ajustada a viewport (${rot})`);
  }
  await q.close();

  // ---- acessibilidade: nao liga com prefers-reduced-motion ----
  const ctx = await b.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const rm = await ctx.newPage();
  await rm.goto('http://localhost:4200', { waitUntil: 'domcontentloaded' });
  await rm.waitForSelector('app-movie-card', { timeout: 30000 });
  await rm.waitForTimeout(2000);
  const semEfeito = await rm.evaluate(() => {
    const l = document.querySelector('.glow-layer');
    return { canvas: !!(l && l.querySelector('canvas')) };
  });
  check(!semEfeito.canvas, 'nao liga com prefers-reduced-motion (WCAG 2.3.3)');
  await ctx.close();

  await b.close();

  console.log('\n======== GLOW CURSOR (JS puro) NO CINEMATCH ========');
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  — ' + r.d : ''}`);
  const pass = results.filter((r) => r.pass).length;
  const real = errs.filter((e) => !/favicon|net::ERR|youtube/i.test(e));
  console.log(`\n${pass}/${results.length} passaram | erros de console: ${real.length}`);
  if (real.length) console.log(real.slice(0, 3).join('\n'));
  process.exit(pass === results.length ? 0 : 1);
})();
