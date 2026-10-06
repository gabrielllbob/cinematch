/**
 * Teste do GlowCursor integrado ao CineMatch.
 *
 * Verifica a conversao React -> JavaScript puro rodando DENTRO do site:
 * o canvas e criado, o shader realmente desenha, as opcoes reagem, o
 * efeito nao quebra a interface existente e o destroy limpa tudo.
 */
const { chromium } = require('playwright');

const results = [];
const check = (c, n, d = '') => results.push({ n, pass: !!c, d });

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));

  // Fixture: o bundle da app nao expoe a factory da lib, e o dev server nao
  // serve o arquivo fonte direto. Este IIFE (gerado por esbuild a partir do
  // MESMO src/glow-cursor/glow-cursor.js) da acesso a ela no navegador.
  const fixturePath = require('path').join(__dirname, '_glow-cursor.iife.js');
  if (!require('fs').existsSync(fixturePath)) {
    // A fixture e um artefato de build (gitignored). Gera na hora para o
    // teste rodar num clone limpo sem passo manual.
    console.log('  gerando a fixture (_glow-cursor.iife.js)…');
    require('child_process').execSync(
      'npx esbuild src/glow-cursor/glow-cursor.js --bundle --format=iife '
      + '--global-name=__glow --outfile=e2e/_glow-cursor.iife.js',
      { cwd: require('path').join(__dirname, '..'), stdio: 'ignore' });
  }
  const fixture = require('fs').readFileSync(fixturePath, 'utf8');

  await p.goto('http://localhost:4200', { waitUntil: 'networkidle' });
  await p.waitForSelector('app-movie-card', { timeout: 25000 });
  await p.addScriptTag({ content: fixture });
  await p.waitForTimeout(2000);

  // ---- estrutura ----
  const est = await p.evaluate(() => {
    const t = document.querySelector('.topbar');
    const c = t && t.querySelector('canvas');
    return {
      classeAplicada: !!t && t.classList.contains('glow-cursor'),
      canvasExiste: !!c,
      canvasPrimeiroFilho: !!t && t.firstElementChild === c,
      pointerEvents: c ? getComputedStyle(c).pointerEvents : null,
      blend: c ? getComputedStyle(c).mixBlendMode : null,
      canvasW: c ? c.width : 0,
      canvasH: c ? c.height : 0,
      topbarW: t ? Math.round(t.getBoundingClientRect().width) : 0,
      topbarH: t ? Math.round(t.getBoundingClientRect().height) : 0,
      marcaVisivel: !!document.querySelector('.brand__name'),
      buscaVisivel: !!document.querySelector('.search__input'),
    };
  });
  check(est.classeAplicada, 'classe .glow-cursor aplicada ao topbar');
  check(est.canvasExiste, 'canvas criado pela lib');
  check(est.canvasPrimeiroFilho, 'canvas e o primeiro filho (fica atras do conteudo)');
  check(est.pointerEvents === 'none', 'canvas nao captura eventos do mouse', est.pointerEvents);
  check(est.blend === 'screen', 'blendMode screen aplicado', est.blend);
  check(est.canvasW > 100 && est.canvasH > 10, 'canvas dimensionado pelo container', `${est.canvasW}x${est.canvasH}`);
  check(est.marcaVisivel && est.buscaVisivel, 'marca e busca continuam no DOM');

  // ---- o shader desenha? (recria com preserveDrawingBuffer para medir) ----
  // Para medir os pixels precisamos de preserveDrawingBuffer, que em
  // producao fica desligado. Recriamos uma instancia no mesmo topbar com a
  // fixture acima.
  const lit = await p.evaluate(() => {
    const factory = window.__glow && window.__glow.createGlowCursor;
    if (typeof factory !== 'function') return { erro: 'factory nao exposta' };
    const topbar = document.querySelector('.topbar');
    // remove a instancia da diretiva para nao sobrepor dois canvases
    const antigo = topbar.querySelector('canvas');
    if (antigo) antigo.remove();
    window.__probe = factory(topbar, {
      color: '#22d3ee', secondaryColor: '#f5a524',
      trailLength: 26, trailWidth: 7, brightness: 2.1,
      idleTimeout: 1600, fadeDuration: 1400,
      preserveDrawingBuffer: true,
    });
    return { ok: true };
  });
  check(!lit.erro, 'modulo JS puro disponivel no navegador', lit.erro || '');

  if (!lit.erro) {
    await p.waitForTimeout(1200);
    const idle = await p.evaluate(() => window.__probe.countLitPixels());
    check(idle === 0, 'sem ponteiro nao desenha nada (idle)', `${idle} px`);

    const box = await p.locator('.topbar').boundingBox();
    for (let i = 0; i < 26; i++) {
      await p.mouse.move(box.x + 40 + i * 22, box.y + box.height / 2 + Math.sin(i / 2.5) * 14);
      await p.waitForTimeout(45);
    }
    const desenhando = await p.evaluate(() => window.__probe.countLitPixels());
    check(desenhando > 500, 'shader desenha a trilha ao mover o ponteiro', `${desenhando} px acesos`);

    // ---- idle fade ----
    await p.mouse.move(5, 5);
    await p.waitForTimeout(4200);
    const apagado = await p.evaluate(() => window.__probe.countLitPixels());
    check(apagado < desenhando * 0.25, 'idleFade apaga ao sair do container', `${desenhando} -> ${apagado} px`);

    // ---- setConfig ao vivo ----
    await p.mouse.move(box.x + 400, box.y + box.height / 2);
    for (let i = 0; i < 10; i++) { await p.mouse.move(box.x + 400 - i * 6, box.y + box.height / 2); await p.waitForTimeout(45); }
    const antes = await p.evaluate(() => window.__probe.countLitPixels());
    await p.evaluate(() => window.__probe.setConfig({ trailWidth: 18, trailLength: 60 }));
    for (let i = 0; i < 10; i++) { await p.mouse.move(box.x + 340 + i * 6, box.y + box.height / 2); await p.waitForTimeout(45); }
    const depois = await p.evaluate(() => window.__probe.countLitPixels());
    check(depois > antes, 'setConfig ao vivo altera o efeito', `${antes} -> ${depois} px`);

    // ---- destroy ----
    await p.evaluate(() => window.__probe.destroy());
    await p.waitForTimeout(300);
    const aposDestroy = await p.evaluate(() => {
      const t = document.querySelector('.topbar');
      return {
        canvases: t.querySelectorAll('canvas').length,
        classe: t.classList.contains('glow-cursor'),
        marca: !!document.querySelector('.brand__name'),
      };
    });
    check(aposDestroy.canvases === 0, 'destroy remove o canvas', `${aposDestroy.canvases} restantes`);
    check(!aposDestroy.classe, 'destroy remove a classe');
    check(aposDestroy.marca, 'destroy nao afeta o conteudo do topbar');
  }

  // ---- a interface continua funcionando com o efeito ligado? ----
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForSelector('app-movie-card', { timeout: 25000 });
  await p.waitForTimeout(1500);

  await p.locator('.search__input').fill('matrix');
  await p.waitForTimeout(2200);
  const buscaOk = await p.locator('app-movie-card').count();
  check(buscaOk > 0, 'busca continua funcionando com o efeito', `${buscaOk} resultados`);

  await p.locator('.search__input').fill('');
  await p.waitForTimeout(2200);
  await p.locator('.pill', { hasText: /^ Ação $/ }).first().click().catch(() => {});
  await p.waitForTimeout(2200);
  const filtroOk = await p.locator('app-movie-card').count();
  check(filtroOk > 0, 'filtros continuam funcionando', `${filtroOk} resultados`);

  // clicar no card ainda abre o modal (o canvas nao intercepta)
  await p.locator('app-movie-card').first().click();
  await p.waitForTimeout(1500);
  const modal = await p.locator('.panel').count();
  check(modal > 0, 'clique no card ainda abre o modal', `${modal} elemento(s)`);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(600);

  // ---- responsivo: o efeito nao pode estourar o layout ----
  for (const [w, h, rot] of [[390, 844, 'mobile'], [768, 1024, 'tablet'], [1440, 900, 'desktop']]) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(900);
    const r = await p.evaluate(() => {
      const t = document.querySelector('.topbar');
      const c = t.querySelector('canvas');
      const tr = t.getBoundingClientRect();
      const cr = c ? c.getBoundingClientRect() : null;
      return {
        transbordo: document.documentElement.scrollWidth > window.innerWidth + 1,
        canvasDentro: cr ? (cr.width <= tr.width + 1 && cr.height <= tr.height + 1) : false,
      };
    });
    check(!r.transbordo, `sem transbordo horizontal (${rot})`);
    check(r.canvasDentro, `canvas contido no topbar (${rot})`);
  }

  await p.screenshot({ path: 'docs/assets/screenshots/13-glow-cursor.png' });
  await b.close();

  console.log('\n======== GLOW CURSOR (JS puro) NO CINEMATCH ========');
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  — ' + r.d : ''}`);
  const pass = results.filter((r) => r.pass).length;
  const real = errs.filter((e) => !/favicon|net::ERR|youtube/i.test(e));
  console.log(`\n${pass}/${results.length} passaram | erros de console: ${real.length}`);
  if (real.length) console.log(real.slice(0, 3).join('\n'));
  process.exit(pass === results.length ? 0 : 1);
})();
