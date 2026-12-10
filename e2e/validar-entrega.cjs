const assert = require('node:assert/strict');
const { mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.CINEMATCH_PLAYWRIGHT || 'playwright');
const base = process.env.CINEMATCH_URL || 'http://127.0.0.1:3000';
const out = process.env.CINEMATCH_EVIDENCE || '.local/validacao';

(async () => {
  const browser = await chromium.launch(process.env.CINEMATCH_BROWSER ? { channel: process.env.CINEMATCH_BROWSER } : {});
  try {
    mkdirSync(out, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const start = Date.now();
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const cards = page.locator('app-movie-card');
    await cards.first().waitFor();
    const firstCardMs = Date.now() - start;
    const initialCards = await cards.count();
    await page.screenshot({ path: path.join(out, 'catalogo-desktop.png') });
    await cards.first().click();
    const modal = page.getByRole('dialog');
    await modal.waitFor();
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: /cinepipo|abrir chat/i }).first().click();
    const query = 'Recomende uma comédia leve de até 120 minutos.';
    await page.getByRole('textbox', { name: 'Mensagem para o Cinepipo' }).fill(query);
    const sent = Date.now();
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/chat') && r.request().method() === 'POST', { timeout: 120000 }),
      page.getByRole('button', { name: 'Enviar mensagem' }).click(),
    ]);
    assert.equal(response.status(), 200);
    const body = await response.json();
    assert.ok(body.recommendations.length > 0);
    await page.getByRole('log').locator('app-movie-card').first().waitFor();
    const chatCardsMs = Date.now() - sent;
    await page.screenshot({ path: path.join(out, 'chat-desktop.png') });
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
    mobile.on('pageerror', e => errors.push(e.message));
    await mobile.goto(base, { waitUntil: 'domcontentloaded' });
    await mobile.locator('app-movie-card').first().waitFor();
    const width = () => mobile.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, screen: screen.width, overflow: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > screen.width + 1 && e.clientWidth).slice(0, 8).map(e => e.tagName + '.' + String(e.className)) }));
    const closed = await width();
    await mobile.getByRole('button', { name: /cinepipo|abrir chat/i }).first().click();
    await mobile.getByRole('textbox', { name: 'Mensagem para o Cinepipo' }).waitFor();
    const open = await width();
    await mobile.screenshot({ path: path.join(out, 'chat-mobile.png') });
    const evidence = { utc: new Date().toISOString(), browser: browser.version(), base, initialCards, firstCardMs, modalEscape: true, chat: { query, chatCardsMs, provider: body.provider, model: body.model, source: body.recommendationSource, degraded: body.degraded ?? false, count: body.recommendations.length }, mobile: { closed, open }, errors };
    console.log(JSON.stringify(evidence));
    writeFileSync(path.join(out, 'navegador.json'), JSON.stringify(evidence, null, 2) + '\n');
    assert.equal(closed.document, 390, JSON.stringify(closed));
    assert.equal(open.document, 390, JSON.stringify(open));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });