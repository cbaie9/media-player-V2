'use strict';

const { test, expect } = require('@playwright/test');
const { login, waitForSeries } = require('./helpers');

test.describe('Tri aléatoire', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForSeries(page);
  });

  // ---------------------------------------------------------------------
  // Présence de l'option
  // ---------------------------------------------------------------------

  test('option Aléatoire présente dans le sélecteur', async ({ page }) => {
    await page.goto('/serie/onepiece');
    const option = page.locator('#filter-sort option[value="random"]');
    await expect(option).toHaveCount(1);
    await expect(option).toHaveText('Aléatoire');
  });

  test('option Aléatoire positionnée après les autres tris', async ({ page }) => {
    await page.goto('/serie/onepiece');
    const values = await page.locator('#filter-sort option').evaluateAll(
      (opts) => opts.map((o) => o.value)
    );
    expect(values).toEqual(['alpha', 'pages_asc', 'pages_desc', 'random']);
  });

  // ---------------------------------------------------------------------
  // Comportement au chargement
  // ---------------------------------------------------------------------

  test('?sort=random dans l\'URL active le tri', async ({ page }) => {
    await page.goto('/serie/onepiece?sort=random');
    await expect(page.locator('#filter-sort')).toHaveValue('random');
    // Liste rendue
    const count = await page.locator('#comics-list .card').count();
    expect(count).toBeGreaterThan(0);
  });

  test('sélectionner random réécrit l\'URL', async ({ page }) => {
    await page.goto('/serie/onepiece');
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);
    expect(page.url()).toMatch(/[?&]sort=random/);
  });

  // ---------------------------------------------------------------------
  // Préservation des items
  // ---------------------------------------------------------------------

  test('random préserve l\'ensemble (pas de perte)', async ({ page }) => {
    await page.goto('/serie/manwa_fixtures');
    await page.waitForLoadState('networkidle');

    const alpha = await page.locator('#comics-list h3').allTextContents();
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(150);

    const shuffled = await page.locator('#comics-list h3').allTextContents();
    expect([...shuffled].sort()).toEqual([...alpha].sort());
  });

  // ---------------------------------------------------------------------
  // Filtres compatibles
  // ---------------------------------------------------------------------

  test('filtre pages conserve l\'ordre random', async ({ page }) => {
    await page.goto('/serie/manwa_fixtures');
    await page.waitForLoadState('networkidle');
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(150);

    const before = await page.locator('#comics-list h3').allTextContents();

    await page.fill('#filter-min', '1');
    await page.fill('#filter-max', '1000');
    await page.waitForTimeout(400);

    const after = await page.locator('#comics-list h3').allTextContents();
    expect(after).toEqual(before);
  });

  test('recherche fonctionne en mode random', async ({ page }) => {
    await page.goto('/serie/manwa_fixtures');
    await page.waitForLoadState('networkidle');
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(150);

    await page.fill('#search-input', 'manwa_many');
    await page.waitForTimeout(400);

    const names = await page.locator('#comics-list h3').allTextContents();
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => n.toLowerCase().includes('manwa_many'))).toBe(true);
  });

  // ---------------------------------------------------------------------
  // Reset
  // ---------------------------------------------------------------------

  test('reset revient à alpha', async ({ page }) => {
    await page.goto('/serie/onepiece');
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);
    await page.click('#filter-reset');
    await page.waitForTimeout(100);
    await expect(page.locator('#filter-sort')).toHaveValue('alpha');
  });

  // ---------------------------------------------------------------------
  // Changement d'onglet
  // ---------------------------------------------------------------------

  test('changement d\'onglet reset à alpha (C9)', async ({ page }) => {
    await page.goto('/serie/onepiece');
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);

    await page.click('[role="tab"][data-tab="img"]');
    await page.waitForTimeout(100);
    // Reset au changement d'onglet
    await expect(page.locator('#filter-sort')).toHaveValue('alpha');
  });

  // ---------------------------------------------------------------------
  // Compatibilité All Comics
  // ---------------------------------------------------------------------

  test('random fonctionne sur All Comics', async ({ page }) => {
    await page.goto('/serie/all-comics');
    await page.waitForSelector('#comics-list .card');

    const count = await page.locator('#comics-list .card').count();
    expect(count).toBeGreaterThan(1);

    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(150);

    const after = await page.locator('#comics-list .card').count();
    expect(after).toBe(count);
  });
});