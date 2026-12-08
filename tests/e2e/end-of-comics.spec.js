'use strict';

const { test, expect } = require('@playwright/test');
const { login, waitForSeries } = require('./helpers');

async function gotoLastPage(page) {
  await login(page);
  await waitForSeries(page);
  await page.goto('/reader/onepiece/comics/comics_a');
  await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 3');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#page-indicator')).toHaveText('Page 3 / 3');
}

async function gotoLastPageFromAllComics(page) {
  await login(page);
  await waitForSeries(page);
  await page.goto('/reader/onepiece/comics/comics_a?from=all-comics');
  await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 3');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#page-indicator')).toHaveText('Page 3 / 3');
}

test.describe('Fin de comics', () => {
  test('dernière page + Suivant → overlay', async ({ page }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await expect(page.locator('#end-title')).toHaveText('Fin du comics');
  });

  test('dernière page + clic droite → overlay', async ({ page }) => {
    await gotoLastPage(page);
    const box = await page.locator('#page-container').boundingBox();
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2);
    await expect(page.locator('#end-overlay')).toBeVisible();
  });

  test('V1.2 : overlay contient au plus 6 suggestions réelles', async ({
    page,
  }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await expect(page.locator('#suggestions .card').first()).toBeVisible();

    const count = await page
      .locator('#suggestions .card:not(.card-empty)')
      .count();
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(6);
  });

  test('V1.2 : les slots vides comblent jusqu\'à 6 emplacements', async ({
    page,
  }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await expect(page.locator('#suggestions .card').first()).toBeVisible();

    const total = await page.locator('#suggestions .card').count();
    expect(total).toBe(6);

    const realCount = await page
      .locator('#suggestions .card:not(.card-empty)')
      .count();
    const emptyCount = await page
      .locator('#suggestions .card.card-empty')
      .count();
    expect(realCount + emptyCount).toBe(6);
  });

  test('suggestions ≠ comics courant', async ({ page }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await expect(page.locator('#suggestions .card').first()).toBeVisible();

    const names = await page
      .locator('#suggestions .card:not(.card-empty) h3')
      .allTextContents();
    expect(names).not.toContain('comics_a');
  });

  test('suggestions affichent une vraie vignette', async ({ page }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await expect(page.locator('#suggestions .card').first()).toBeVisible();

    const img = page
      .locator('#suggestions .card:not(.card-empty) img.thumb')
      .first();
    const src = await img.getAttribute('src');
    expect(src).not.toMatch(/^data:image\/svg/);
    expect(src).toMatch(/^\/media\//);
  });

  test('bouton Fermer → overlay disparaît', async ({ page }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await page.click('#close-overlay');
    await expect(page.locator('#end-overlay')).toBeHidden();
  });

  test("Échap dans l'overlay → ferme l'overlay (pas de nav)", async ({
    page,
  }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#end-overlay')).toBeHidden();
    await expect(page).toHaveURL(
      /\/reader\/onepiece\/comics\/comics_a$/
    );
  });

  test('bouton Retour au menu → page de la série', async ({ page }) => {
    await gotoLastPage(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await page.click('#back-menu');
    await expect(page).toHaveURL(/\/serie\/onepiece$/);
  });

  // -------------------------------------------------------------------------
  // V1.5.5 — from=all-comics
  // -------------------------------------------------------------------------

  test('V1.5.5 : depuis all-comics → suggestions cross-série (hints différents)', async ({
    page,
  }) => {
    await gotoLastPageFromAllComics(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await expect(page.locator('#suggestions .card').first()).toBeVisible();

    // Vérifie la présence de hints de série
    const hints = await page
      .locator('#suggestions .card:not(.card-empty) .serie-hint')
      .allTextContents();
    expect(hints.length).toBeGreaterThan(0);

    // Fixture : 2 séries publiques (onepiece + manga_x).
    // Le courant est onepiece/comics/comics_a → exclu.
    // Il reste 2 comics onepiece (b, c) + comics manga_x → 4 candidats.
    // Donc au moins 1 suggestion vient de manga_x.
    const uniqueSeries = new Set(hints);
    expect(uniqueSeries.size).toBeGreaterThanOrEqual(2);
  });

  test('V1.5.5 : depuis all-comics → bouton retour pointe sur /serie/all-comics', async ({
    page,
  }) => {
    await login(page);
    await waitForSeries(page);
    await page.goto('/reader/onepiece/comics/comics_a?from=all-comics');

    const back = page.locator('#back-to-serie');
    const href = await back.getAttribute('href');
    expect(href).toBe('/serie/all-comics');
  });

  test('V1.5.5 : Échap depuis un reader ?from=all-comics → retour all-comics', async ({
    page,
  }) => {
    await login(page);
    await waitForSeries(page);
    await page.goto('/reader/onepiece/comics/comics_a?from=all-comics');
    await expect(page.locator('#page-indicator')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/serie\/all-comics$/);
  });

  test('V1.5.5 : suggestions depuis all-comics → overlay contient 6 suggestions', async ({
    page,
  }) => {
    await gotoLastPageFromAllComics(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();
    await expect(page.locator('#suggestions .card').first()).toBeVisible();

    // Avec 4 candidats (2 onepiece + 2 manga_x), on a 4 réelles + 2 slots vides
    const real = await page
      .locator('#suggestions .card:not(.card-empty)')
      .count();
    expect(real).toBeGreaterThanOrEqual(3);

    const total = await page.locator('#suggestions .card').count();
    expect(total).toBe(6);
  });

  test('V1.5.5 : bouton retour overlay pointe vers /serie/all-comics', async ({
    page,
  }) => {
    await gotoLastPageFromAllComics(page);
    await page.click('#next');
    await expect(page.locator('#end-overlay')).toBeVisible();

    const backMenu = page.locator('#back-menu');
    const href = await backMenu.getAttribute('href');
    expect(href).toBe('/serie/all-comics');
  });
});