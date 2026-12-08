'use strict';

const { test, expect } = require('@playwright/test');
const { login, waitForSeries } = require('./helpers');

test.describe('Page série', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await waitForSeries(page);
    await page.goto('/serie/onepiece');
    await expect(page.locator('#serie-title')).toHaveText('onepiece');
    await expect(page.locator('#comics-list .card').first()).toBeVisible();
  });

  test('onglet Comics actif par défaut', async ({ page }) => {
    await expect(
      page.locator('[role="tab"][data-tab="comics"]')
    ).toHaveAttribute('aria-selected', 'true');

    const count = await page.locator('#comics-list .card').count();
    expect(count).toBeGreaterThanOrEqual(3);
  });

  test('clic onglet Images → affiche les imagesets', async ({ page }) => {
    await page.click('[role="tab"][data-tab="img"]');
    await expect(
      page.locator('[role="tab"][data-tab="img"]')
    ).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#comics-list .card')).toHaveCount(1);
  });

  test('clic sur un comics → lecteur', async ({ page }) => {
    await page.locator('.card', { hasText: 'comics_a' }).first().click();
    await expect(page).toHaveURL(/\/reader\/onepiece\/comics\/comics_a$/);
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 3');
  });

  // -------------------------------------------------------------------------
  // V1.5.5 — Tri aléatoire
  // -------------------------------------------------------------------------

  test('V1.5.5 : option "Aléatoire" présente dans le select', async ({ page }) => {
    await expect(
      page.locator('#filter-sort option[value="random"]')
    ).toHaveCount(1);
    await expect(
      page.locator('#filter-sort option[value="random"]')
    ).toHaveText('Aléatoire');
  });

  test('V1.5.5 : sélectionner random ne casse pas la liste', async ({ page }) => {
    await page.selectOption('#filter-sort', 'random');
    // Attend le rendu
    await page.waitForTimeout(100);
    const count = await page.locator('#comics-list .card').count();
    expect(count).toBeGreaterThanOrEqual(3);
  });

  test('V1.5.5 : random préserve l\'ensemble des items (pas de perte)', async ({ page }) => {
    const before = await page.locator('#comics-list h3').allTextContents();

    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);

    const after = await page.locator('#comics-list h3').allTextContents();
    // Mêmes items (set), ordre potentiellement différent
    expect([...after].sort()).toEqual([...before].sort());
  });

  test('V1.5.5 : random conserve l\'ordre après changement de filtre page', async ({ page }) => {
    await page.goto('/serie/manwa_fixtures');
    await page.waitForLoadState('networkidle');

    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);
    const before = await page.locator('#comics-list h3').allTextContents();

    // Filtre qui ne retire rien
    await page.fill('#filter-min', '1');
    await page.fill('#filter-max', '1000');
    await page.waitForTimeout(400); // debounce

    const after = await page.locator('#comics-list h3').allTextContents();
    expect(after).toEqual(before);
  });

  test('V1.5.5 : random persiste dans l\'URL (?sort=random)', async ({ page }) => {
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);
    expect(page.url()).toMatch(/[?&]sort=random/);
  });

  test('V1.5.5 : ?sort=random dans l\'URL → tri actif au chargement', async ({ page }) => {
    await page.goto('/serie/onepiece?sort=random');
    await expect(page.locator('#filter-sort')).toHaveValue('random');
  });

  test('V1.5.5 : random produit un ordre différent de alpha (probabiliste)', async ({ page }) => {
    // manwa_fixtures a 4 comics → 1/24 chance d'ordre identique à alpha
    // 3 tentatives → probabilité d'échec ≈ 7e-5
    let different = false;
    for (let attempt = 0; attempt < 3 && !different; attempt++) {
      await page.goto('/serie/manwa_fixtures');
      await page.waitForLoadState('networkidle');

      const alpha = await page.locator('#comics-list h3').allTextContents();
      await page.selectOption('#filter-sort', 'random');
      await page.waitForTimeout(150);

      const shuffled = await page.locator('#comics-list h3').allTextContents();
      if (JSON.stringify(shuffled) !== JSON.stringify(alpha)) {
        different = true;
      }
    }
    expect(different).toBe(true);
  });

  test('V1.5.5 : reset revient à alpha', async ({ page }) => {
    await page.selectOption('#filter-sort', 'random');
    await page.waitForTimeout(100);
    await page.click('#filter-reset');
    await page.waitForTimeout(100);
    await expect(page.locator('#filter-sort')).toHaveValue('alpha');
  });
});