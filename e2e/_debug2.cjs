const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('http://localhost:4200', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('app-movie-card', { timeout: 30000 });
  await p.waitForTimeout(3000);

  const info = await p.evaluate(() => {
    const img = document.querySelector('.wallpaper-img');
    const ripple = document.querySelector('.ripple-layer');
    const pageEl = document.querySelector('.page');
    const canvas = ripple?.querySelector('canvas');
    const cards = document.querySelectorAll('app-movie-card');

    const firstCard = cards[0];
    const cardRect = firstCard ? firstCard.getBoundingClientRect() : null;
    const cardVisible = cardRect ? cardRect.height > 0 : false;

    // Checa se o canvas está por cima visualmente
    const canvasZ = canvas ? getComputedStyle(canvas).zIndex : 'n/a';
    const canvasPos = canvas ? getComputedStyle(canvas).position : 'n/a';

    return {
      totalCards: cards.length,
      cardVisible: cardVisible,
      img: img ? 'EXISTE (PROBLEMA!)' : 'não existe (OK)',
      pageZ: pageEl ? getComputedStyle(pageEl).zIndex : 'n/a',
      rippleZ: ripple ? getComputedStyle(ripple).zIndex : 'n/a',
      ripplePE: ripple ? getComputedStyle(ripple).pointerEvents : 'n/a',
      canvasZ: canvasZ,
      canvasW: canvas ? canvas.width : 'n/a',
      canvasH: canvas ? canvas.height : 'n/a',
      cardRect: cardRect,
    };
  });
  console.log('INFO:', JSON.stringify(info, null, 1));

  // Move mouse para ativar o ripple
  await p.mouse.move(400, 400);
  await p.waitForTimeout(300);
  await p.mouse.move(500, 450);
  await p.waitForTimeout(300);
  await p.mouse.move(600, 500);
  await p.waitForTimeout(600);

  await p.screenshot({ path: 'docs/assets/screenshots/23-ripple-final.png', fullPage: true });
  console.log('Screenshot salvo');

  console.log('Erros:', errs.filter(e => !/favicon|net::ERR|youtube/i.test(e)).slice(0, 3));
  await b.close();
})();
