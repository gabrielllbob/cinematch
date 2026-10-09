const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://localhost:4200', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('app-movie-card', { timeout: 30000 });
  await p.waitForTimeout(3000);

  const info = await p.evaluate(() => {
    const cards = document.querySelectorAll('app-movie-card');
    const page = document.querySelector('.page');
    const wallpaper = document.querySelector('.wallpaper-img');
    const ripple = document.querySelector('.ripple-layer');
    const firstCard = cards[0];
    const cardRect = firstCard ? firstCard.getBoundingClientRect() : null;
    return {
      totalCards: cards.length,
      page: page ? { zIndex: getComputedStyle(page).zIndex, position: getComputedStyle(page).position } : null,
      wallpaper: wallpaper ? { zIndex: getComputedStyle(wallpaper).zIndex, position: getComputedStyle(wallpaper).position, width: window.innerWidth, height: window.innerHeight } : null,
      ripple: ripple ? { zIndex: getComputedStyle(ripple).zIndex, position: getComputedStyle(ripple).position, pointerEvents: getComputedStyle(ripple).pointerEvents } : null,
      cardRect: cardRect ? { x: cardRect.left, y: cardRect.top, width: cardRect.width, height: cardRect.height } : null,
    };
  });
  console.log('INFO:', JSON.stringify(info, null, 1));

  await p.screenshot({ path: 'e2e/_debug_cards.png', fullPage: true });
  await b.close();
})();
