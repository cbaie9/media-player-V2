'use strict';

const { test, expect } = require('@playwright/test');
const { login, waitForSeries } = require('./helpers');

test.describe('Liste des séries', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForSeries(page);
  });

  test('V1.5.5 : affiche All Comics + onepiece, naruto, manwa_fixtures, formats_v152', async ({
    page,
  }) => {
    const items = page.locator('#series-list .card h2');
    // V1.5.5 : All Comics apparaît en 1re position (4 séries publiques)
    await expect(items).toHaveCount(5);
    const texts = await items.allTextContents();
    expect(texts.some((t) => t.includes('All Comics'))).toBe(true);
    expect(texts).toContain('onepiece');
    expect(texts).toContain('naruto');
    expect(texts).toContain('manwa_fixtures');
    expect(texts).toContain('formats_v152');
  });

  test('V1.5.5 : All Comics en première position avec badge "Tous"', async ({
    page,
  }) => {
    const firstCard = page.locator('#series-list .card').first();
    await expect(firstCard.locator('h2')).toContainText('All Comics');
    await expect(firstCard.locator('.badge-virtual')).toHaveText('Tous');
  });

  test('affiche comicsCount et imgCount', async ({ page }) => {
    const onepieceCard = page.locator('.card', { hasText: 'onepiece' });
    await expect(onepieceCard.locator('.meta p')).toContainText('3 comics');
    await expect(onepieceCard.locator('.meta p')).toContainText('1 images');
  });

  test('clic sur onepiece → page série', async ({ page }) => {
    await page.locator('.card', { hasText: 'onepiece' }).click();
    await expect(page).toHaveURL(/\/serie\/onepiece$/);
    await expect(page.locator('#serie-title')).toHaveText('onepiece');
  });

  test('V1.5.5 : clic All Comics → page All Comics', async ({ page }) => {
    await page.locator('.card', { hasText: 'All Comics' }).click();
    await expect(page).toHaveURL(/\/serie\/all-comics$/);
    await expect(page.locator('#serie-title')).toContainText('All Comics');
  });

  test('V1.5.5 : All Comics a une cover (coverUrl média directe)', async ({
    page,
  }) => {
    const allCard = page.locator('.card', { hasText: 'All Comics' });
    const img = allCard.locator('img.thumb');
    const src = await img.getAttribute('src');
    // Doit pointer vers /media/...
    expect(src).toMatch(/^\/media\//);
  });
});