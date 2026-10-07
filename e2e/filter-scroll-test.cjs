/**
 * Feed infinito sob filtro e ordenacao.
 *
 * Cobre o bug reportado: aplicar filtro/ordem e rolar travava na pagina 1.
 * A causa era o IntersectionObserver continuar preso ao elemento antigo do
 * sentinela depois que a lista era substituida — o elemento novo nunca era
 * observado, entao o feed parava de carregar.
 *
 * Distingue duas situacoes que na tela parecem iguais:
 *   - acervo grande que nao carrega  -> BUG
 *   - acervo que cabe em uma pagina  -> comportamento correto, com aviso
 */
const { chromium } = require('playwright');

const results = [];
const ok = (n, d = '') => results.push({ n, pass: true, d });
const fail = (n, d = '') => results.push({ n, pass: false, d });
const check = (c, n, d = '') => (c ? ok(n, d) : fail(n, d));

const count = (p) => p.locator('app-movie-card').count();

async function rolar(p, voltas) {
  const n = voltas || 4;
  for (let i = 0; i < n; i++) {
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await p.waitForTimeout(2100);
  }
  return count(p);
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));

  await p.goto('http://localhost:4200', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('app-movie-card', { timeout: 25000 });
  await p.waitForTimeout(2000);

  const slider = p.locator('.field__range');
  const select = p.locator('.field__select');

  // --- baseline ---
  const base = await count(p);
  const baseScroll = await rolar(p);
  check(baseScroll > base, 'baseline: scroll sem filtro carrega', `${base} -> ${baseScroll}`);

  // --- o caso reportado: nota minima + ordenar por nota ---
  await p.evaluate(() => window.scrollTo(0, 0));
  await select.selectOption('rating');
  await p.waitForTimeout(2500);
  await slider.fill('8');
  await p.waitForTimeout(2500);
  const f1 = await count(p);
  const f2 = await rolar(p);
  check(f2 > f1, 'nota>=8 + ordenar por nota: scroll carrega', `${f1} -> ${f2}`);

  const notas = (await p.locator('app-movie-card .rating').allTextContents())
    .map((t) => parseFloat(t))
    .filter((n) => !isNaN(n));
  check(
    notas.length > 0 && notas.every((v) => v >= 8),
    'todas as notas respeitam o filtro',
    `minimo: ${notas.length ? Math.min(...notas) : '?'}`,
  );

  // --- segunda troca de filtro ---
  await p.evaluate(() => window.scrollTo(0, 0));
  await slider.fill('7');
  await p.waitForTimeout(2500);
  const s1 = await count(p);
  const s2 = await rolar(p);
  check(s2 > s1, 'segundo valor de nota: scroll carrega', `${s1} -> ${s2}`);

  // --- zerar o filtro e rolar ---
  await p.evaluate(() => window.scrollTo(0, 0));
  await slider.fill('0');
  await p.waitForTimeout(2500);
  const z1 = await count(p);
  const z2 = await rolar(p, 6);
  check(z2 > z1, 'filtro zerado (min=0): scroll carrega', `${z1} -> ${z2}`);

  // --- genero + ordenacao juntos ---
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(300);
  await p.locator('.pill', { hasText: /^ Terror $/ }).first().click();
  await p.waitForTimeout(2500);
  await select.selectOption('rating');
  await p.waitForTimeout(2500);
  const c1 = await count(p);
  const c2 = await rolar(p);
  check(c2 > c1, 'genero + ordenacao: scroll carrega', `${c1} -> ${c2}`);

  // --- mobile ---
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(1200);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.locator('.filters__toggle').click();
  await p.waitForTimeout(500);
  await select.selectOption('oldest');
  await p.waitForTimeout(2500);
  const m1 = await count(p);
  const m2 = await rolar(p, 5);
  check(m2 > m1, 'mobile + ordenacao: scroll carrega', `${m1} -> ${m2}`);

  // --- acervo pequeno: nao e bug, mas precisa avisar ---
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(800);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.locator('.pill', { hasText: /^ Terror $/ }).first().click(); // desmarca
  await p.waitForTimeout(2000);
  await slider.fill('0');
  await p.waitForTimeout(2000);
  await slider.fill('9');
  await p.waitForTimeout(2800);
  const few = await count(p);
  if (few > 0 && few <= 20) {
    const aviso = await p.locator('.feed-end').textContent().catch(() => null);
    check(
      !!aviso && /viu todos/i.test(aviso),
      'acervo curto avisa que acabou',
      `${few} cards | "${(aviso || '').trim()}"`,
    );
  } else {
    check(true, 'acervo curto avisa que acabou', `${few} cards, filtro nao restringiu`);
  }

  // --- sem resultado ---
  // 1880-1885 tem filmes no TMDB (os primeiros do cinema mudo). A janela
  // 1880-1882 e a que realmente volta vazia.
  await slider.fill('0');
  await p.waitForTimeout(1800);
  await p.locator('.field__input').first().fill('1880');
  // Espera a requisicao intermediária (só yearFrom) terminar: preencher os
  // dois campos de uma vez faz o teste ler o estado entre as duas respostas.
  await p.waitForTimeout(1200);
  await p.locator('.field__input').nth(1).fill('1882');
  await p.waitForTimeout(3200);
  const vazio = await p.locator('.state-card h2').textContent().catch(() => null);
  check(!!vazio && /Nada/i.test(vazio), 'sem resultado mostra empty state', String(vazio).trim());

  await p.screenshot({ path: 'docs/assets/screenshots/12-fim-do-acervo.png' });
  await b.close();

  console.log('\n======== FEED COM FILTRO E ORDENACAO ========');
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  — ' + r.d : ''}`);
  const pass = results.filter((r) => r.pass).length;
  const real = errs.filter((e) => !/favicon|net::ERR|youtube/i.test(e));
  console.log(`\n${pass}/${results.length} passaram | erros de console: ${real.length}`);
  if (real.length) console.log(real.slice(0, 2).join('\n'));
  process.exit(pass === results.length ? 0 : 1);
})();
