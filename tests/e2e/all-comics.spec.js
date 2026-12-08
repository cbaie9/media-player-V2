'use strict';

const { test, expect } = require('@playwright/test');
const { login, waitForSeries } = require('./helpers');

test.describe('Série virtuelle All Comics', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForSeries(page);
  });

  // ---------------------------------------------------------------------
  // Présence sur la page Séries
  // ---------------------------------------------------------------------

  test('carte All Comics visible avec badge Tous', async ({ page }) => {
    const allCard = page.locator('#series-list .card', { hasText: 'All Comics' });
    await expect(allCard).toBeVisible();
    await expect(allCard.locator('.badge-virtual')).toHaveText('Tous');
  });

  test('carte All Comics en première position', async ({ page }) => {
    const firstCard = page.locator('#series-list .card').first();
    await expect(firstCard.locator('h2')).toContainText('All Comics');
  });

  test('carte All Comics affiche comicsCount et imgCount', async ({ page }) => {
    const allCard = page.locator('#series-list .card', { hasText: 'All Comics' });
    await expect(allCard.locator('.meta p')).toContainText('comics');
    await expect(allCard.locator('.meta p')).toContainText('images');
  });

  // ---------------------------------------------------------------------
  // Page All Comics
  // ---------------------------------------------------------------------

  test('clic carte → page All Comics', async ({ page }) => {
    await page.locator('.card', { hasText: 'All Comics' }).click();
    await expect(page).toHaveURL(/\/serie\/all-comics$/);
    await expect(page.locator('#serie-title')).toContainText('All Comics');
  });

  test('H1 porte le badge Tous', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await expect(page.locator('#serie-title .badge-virtual')).toHaveText('Tous');
  });

  test('liste contient des comics de plusieurs séries', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await expect(page.locator('#comics-list .card').first()).toBeVisible();

    const hints = await page.locator('.serie-hint').allTextContents();
    const uniqueSeries = new Set(hints);
    expect(uniqueSeries.size).toBeGreaterThanOrEqual(2);
  });

  test('onglets Comics / Images présents', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await expect(page.locator('[role="tab"][data-tab="comics"]')).toBeVisible();
    await expect(page.locator('[role="tab"][data-tab="img"]')).toBeVisible();
  });

  // ---------------------------------------------------------------------
  // Onglet Images — V1.5.5
  //
  // NOTE : la fixture E2E (tests/e2e/server-fixture.js) n'a qu'UNE img
  // publique (onepiece/img/cover_a-0001.png). L'onglet Images d'All Comics
  // agrège donc 1 seul item pour un reader. Le test vérifie donc :
  //   - que l'onglet Images est fonctionnel (≥ 1 item rendu)
  //   - que chaque item porte un hint `.serie-hint` → preuve qu'il vient
  //     bien du chemin d'agrégation All Comics (une série réelle n'émet
  //     JAMAIS de hint)
  //
  // Pour tester une VRAIE agrégation multi-séries sur Images, ajouter une
  // img publique dans une 2e série de server-fixture.js (ex :
  // `manwa_fixtures/img/...`) et remonter l'assertion à `>= 2`.
  // ---------------------------------------------------------------------

  test('clic onglet Images → imagesets agrégés', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await page.click('[role="tab"][data-tab="img"]');
    await page.waitForTimeout(100);

    const cards = page.locator('#comics-list .card');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(1);

    // Preuve d'agrégation : chaque item porte un hint de série d'origine.
    // Une carte rendue depuis /serie/onepiece n'aurait PAS de .serie-hint.
    const hints = await page.locator('#comics-list .serie-hint').count();
    expect(hints).toBe(count);
  });

  // ---------------------------------------------------------------------
  // Navigation vers le reader
  // ---------------------------------------------------------------------

  test('clic comics → reader avec ?from=all-comics', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await page.waitForSelector('#comics-list .card a');

    const firstLink = page.locator('#comics-list .card a').first();
    const href = await firstLink.getAttribute('href');
    expect(href).toContain('?from=all-comics');

    await firstLink.click();
    await expect(page).toHaveURL(/\?from=all-comics$/);
  });

  test('reader ouvert depuis all-comics → titre = "All Comics · name"', async ({
    page,
  }) => {
    await page.goto('/serie/all-comics');
    await page.locator('#comics-list .card a').first().click();
    await expect(page.locator('#reader-title')).toContainText('All Comics');
  });

  test('reader ouvert depuis all-comics → bouton retour pointe sur /serie/all-comics', async ({
    page,
  }) => {
    await page.goto('/serie/all-comics');
    await page.locator('#comics-list .card a').first().click();
    const back = page.locator('#back-to-serie');
    await expect(back).toHaveAttribute('href', '/serie/all-comics');
    await expect(back).toContainText('All Comics');
  });

  // ---------------------------------------------------------------------
  // Recherche + filtres + tri
  // ---------------------------------------------------------------------

  test('recherche fonctionne sur All Comics', async ({ page }) => {
    await page.goto('/serie/all-comics');
    const beforeCount = await page.locator('#comics-list .card').count();
    expect(beforeCount).toBeGreaterThan(1);

    await page.fill('#search-input', 'comics_a');
    await page.waitForTimeout(400);
    const afterCount = await page.locator('#comics-list .card').count();
    expect(afterCount).toBeLessThan(beforeCount);
  });

  test('tri alpha fonctionne sur All Comics', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await page.selectOption('#filter-sort', 'alpha');
    await page.waitForTimeout(100);
    const names = await page.locator('#comics-list h3').allTextContents();
    const sorted = [...names].sort();
    expect(names).toEqual(sorted);
  });

  test('tri aléatoire fonctionne sur All Comics', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await expect(
      page.locator('#filter-sort option[value="random"]')
    ).toHaveCount(1);

    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);
    const count = await page.locator('#comics-list .card').count();
    expect(count).toBeGreaterThan(1);
  });

  // ---------------------------------------------------------------------
  // Admin vs Reader
  // ---------------------------------------------------------------------

  test('admin : accès à All Comics avec badge 🔒 sur comics admin', async ({
    page,
  }) => {
    await page.click('#logout');
    await page.waitForURL(/\/login/);

    await login(page, 'admin', 'admin_pw');
    await waitForSeries(page);

    await page.goto('/serie/all-comics');
    await page.waitForSelector('#comics-list .card');

    const lockCount = await page.locator('.lock-badge').count();
    expect(lockCount).toBeGreaterThan(0);
  });

  test('reader : All Comics n\'affiche PAS de comics admin', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await page.waitForSelector('#comics-list .card');
    const lockCount = await page.locator('.lock-badge').count();
    expect(lockCount).toBe(0);
  });
});