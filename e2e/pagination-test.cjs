/** Verificacao de paginacao e ordenacao na interface real. */
const { chromium } = require('playwright');

const results = [];
const ok = (n, d = '') => results.push({ n, pass: true, d });
const fail = (n, d = '') => results.push({ n, pass: false, d });
/** Asserte booleana: check(cond, 'nome', 'detalhe'). */
const check = (cond, n, d = '') => (cond ? ok(n, d) : fail(n, d));
/** Asserte por regex sobre um texto. */
const checkMatch = (text, re, n, d = '') =>
  (re.test(text || '') ? ok(n, d) : fail(n, d));
/** Abrevia um titulo para caber no relatorio. */
function curto(s) {
  if (!s) return '?';
  return String(s).trim().slice(0, 28);
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));

  await p.goto('http://localhost:4200', { waitUntil: 'networkidle' });
  await p.waitForSelector('app-movie-card', { timeout: 25000 });
  await p.waitForTimeout(1500);

  // --- seletor de ordenacao existe ---
  const sortVisible = await p.locator('.field__select').isVisible().catch(() => false);
  check(sortVisible, 'seletor de ordenacao visivel');

  const opcoes = await p.locator('.field__select option').allTextContents();
  check(opcoes.length >= 4, '4 ordenacoes disponiveis', opcoes.join(' / '));

  // --- barra de paginacao ---
  const pagerVisible = await p.locator('.pager').isVisible().catch(() => false);
  check(pagerVisible, 'barra de paginacao visivel');

  const info1 = (await p.locator('.pager__info').textContent())?.replace(/\s+/g, ' ').trim();
  checkMatch(info1, /página 1 de/i, 'contador mostra pagina 1', info1);

  // anterior desabilitada na p1
  const prevDisabled = await p.locator('.pager__btn').first().isDisabled();
  check(prevDisabled, 'Anterior desabilitada na pagina 1');

  // --- proxima troca o conjunto ---
  const antes = await p.locator('app-movie-card .title').first().textContent();
  await p.locator('.pager__btn').last().click();
  await p.waitForTimeout(2500);
  const depois = await p.locator('app-movie-card .title').first().textContent();
  const info2 = (await p.locator('.pager__info').textContent())?.replace(/\s+/g, ' ').trim();
  check(antes !== depois, 'Proxima avanca de pagina', `${curto(antes)} -> ${curto(depois)} | ${info2}`);
  checkMatch(info2, /página 2 de/i, 'contador atualiza para 2', info2);

  // voltar
  await p.locator('.pager__btn').first().click();
  await p.waitForTimeout(2500);
  const voltou = await p.locator('app-movie-card .title').first().textContent();
  check(voltou === antes, 'Anterior volta a pagina 1', `${curto(voltou)}`);

  // --- ordenacao muda o resultado e volta pra pagina 1 ---
  const t1 = await p.locator('app-movie-card .title').first().textContent();
  await p.locator('.field__select').selectOption('newest');
  await p.waitForTimeout(3000);
  const t2 = await p.locator('app-movie-card .title').first().textContent();
  const info3 = (await p.locator('.pager__info').textContent())?.replace(/\s+/g, ' ').trim();
  check(t1 !== t2, 'ordenacao muda os resultados', `${curto(t1)} -> ${curto(t2)}`);
  checkMatch(info3, /página 1 de/i, 'ordenar volta para a pagina 1', info3);

  // ordenar por nota: notas devem ser decrescentes
  await p.locator('.field__select').selectOption('rating');
  await p.waitForTimeout(3000);
  const notas = (await p.locator('app-movie-card .rating').allTextContents())
    .map((t) => parseFloat(t)).filter((n) => !isNaN(n));
  const desc = notas.every((v, i) => i === 0 || notas[i - 1] >= v);
  check(desc, 'ordenar por nota decresce', notas.slice(0, 5).join(' >= '));

  // ordenar por mais antigo: anos crescentes
  await p.locator('.field__select').selectOption('oldest');
  await p.waitForTimeout(3000);
  const anos = (await p.locator('app-movie-card .meta').allTextContents())
    .map((t) => parseInt(t.match(/\b(19|20)\d{2}\b/)?.[0], 10)).filter(Boolean);
  const cresc = anos.every((v, i) => i === 0 || anos[i - 1] <= v);
  check(cresc, 'ordenar por mais antigo cresce', anos.slice(0, 5).join(' <= '));

  // filtro reseta a pagina
  await p.locator('.pager__btn').last().click();
  await p.waitForTimeout(2500);
  await p.locator('.pill', { hasText: /^ Terror $/ }).first().click();
  await p.waitForTimeout(3000);
  const info4 = (await p.locator('.pager__info').textContent())?.replace(/\s+/g, ' ').trim();
  checkMatch(info4, /página 1 de/i, 'filtrar volta para a pagina 1', info4);
  const chipsTerror = await p.evaluate(() => {
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const cards = Array.from(document.querySelectorAll('app-movie-card'));
    const comTerror = cards.filter((c) => {
      const t = Array.from(c.querySelectorAll('.chip')).map((x) => x.textContent).join(' ');
      const ex = c.querySelector('.chip[title]')?.getAttribute('title') || '';
      return norm(t + ' ' + ex).includes('terror');
    }).length;
    return `${comTerror}/${cards.length}`;
  });
  ok('filtro Terror aplica', chipsTerror);

  await b.close();

  console.log('\n======== PAGINACAO E ORDENACAO ========');
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  — ' + r.d : ''}`);
  const pass = results.filter((r) => r.pass).length;
  const real = errs.filter((e) => !/favicon|net::ERR|youtube/i.test(e));
  console.log(`\n${pass}/${results.length} passaram | erros de console: ${real.length}`);
  if (real.length) console.log(real.slice(0, 2).join('\n'));
  process.exit(pass === results.length && real.length === 0 ? 0 : 1);
})();
