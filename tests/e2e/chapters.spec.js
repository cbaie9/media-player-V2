'use strict';

const { test, expect } = require('@playwright/test');
const { login, waitForSeries } = require('./helpers');

const SERIE = 'formats_v152';
const FOLDER = 'comics';

async function goToSerie(page) {
  await login(page);
  await waitForSeries(page);
  await page.goto('/serie/' + SERIE);
  await expect(page.locator('#comics-list .card').first()).toBeVisible();
}

async function openEndOverlay(page, url) {
  await page.goto(url);
  await expect(page.locator('#page-indicator')).toBeVisible();
  // Aller à la dernière page puis Suivant
  for (let i = 0; i < 5; i++) {
    const indicator = await page.locator('#page-indicator').textContent();
    const m = indicator.match(/Page (\d+) \/ (\d+)/);
    if (m && m[1] === m[2]) break;
    await page.keyboard.press('ArrowRight');
  }
  await page.click('#next');
  await expect(page.locator('#end-overlay')).toBeVisible();
}

test.describe('V1.5.6 — Formats & chapitres', () => {
  // -------------------------------------------------------------------------
  // Format <id>_p<page>-<nom>.<ext>
  // -------------------------------------------------------------------------

  test('PAGE_ID : affiche uniquement <nom> et lit les pages dans l\'ordre', async ({
    page,
  }) => {
    await goToSerie(page);
    const card = page.locator('#comics-list .card', { hasText: 'paged_demo' });
    await expect(card).toBeVisible();
    await expect(card.locator('h3')).toHaveText('paged_demo');
    // L'id et le numéro de page ne doivent pas apparaître dans le nom
    await expect(card.locator('h3')).not.toContainText('987654321');
    await expect(card.locator('h3')).not.toContainText('~');
    await expect(card.locator('.meta')).toContainText('2 pages');

    await card.locator('a').click();
    await expect(page).toHaveURL(
      /\/reader\/formats_v152\/comics\/paged_demo$/
    );
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#page-indicator')).toHaveText('Page 2 / 2');
  });

  // -------------------------------------------------------------------------
  // Affichage des chapitres (nom = <nom> uniquement)
  // -------------------------------------------------------------------------

  test('nom affiché = <nom> uniquement pour les chapitres', async ({ page }) => {
    await goToSerie(page);
    const cards = page.locator('#comics-list .card', { hasText: 'chapter_demo' });
    await expect(cards).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const h3 = await cards.nth(i).locator('h3').textContent();
      expect(h3.trim()).toBe('chapter_demo');
    }
  });

  test('clic sur le comics de base (sans précédent) → lecteur direct', async ({
    page,
  }) => {
    await goToSerie(page);
    await page
      .locator('#comics-list a[href="/reader/formats_v152/comics/chapter_demo"]')
      .click();
    await expect(page).toHaveURL(
      /\/reader\/formats_v152\/comics\/chapter_demo$/
    );
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
  });

  // -------------------------------------------------------------------------
  // Avertissement « pas le premier chapitre »
  // -------------------------------------------------------------------------

  test('clic sur un chapitre avec précédent → avertissement avant redirection', async ({
    page,
  }) => {
    await goToSerie(page);
    const link = page.locator('#comics-list a[data-has-previous="true"]').first();
    await link.click();

    // Pas de redirection tant que l'utilisateur n'a pas choisi
    await expect(page).toHaveURL(/\/serie\/formats_v152$/);
    const modal = page.locator('#chapter-warning');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText("n'est pas le premier chapitre");
    await expect(page.locator('#chapter-warning-continue')).toHaveText(
      'Continuer quand même'
    );
    await expect(page.locator('#chapter-warning-first')).toHaveText(
      'Lire le premier chapitre'
    );
  });

  test('avertissement → « Continuer quand même » ouvre le chapitre cliqué', async ({
    page,
  }) => {
    await goToSerie(page);
    const link = page.locator(
      '#comics-list a[href="/reader/formats_v152/comics/chapter_demo~ch001"]'
    );
    await link.click();
    await expect(page.locator('#chapter-warning')).toBeVisible();
    await page.click('#chapter-warning-continue');
    await expect(page).toHaveURL(
      /\/reader\/formats_v152\/comics\/chapter_demo~ch001$/
    );
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
  });

  test('avertissement → « Lire le premier chapitre » ouvre le premier comics', async ({
    page,
  }) => {
    await goToSerie(page);
    await page
      .locator('#comics-list a[href="/reader/formats_v152/comics/chapter_demo~ch002"]')
      .click();
    await expect(page.locator('#chapter-warning')).toBeVisible();
    await page.click('#chapter-warning-first');
    await expect(page).toHaveURL(
      /\/reader\/formats_v152\/comics\/chapter_demo$/
    );
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
  });

  test('avertissement → Annuler reste sur la page série', async ({ page }) => {
    await goToSerie(page);
    await page.locator('#comics-list a[data-has-previous="true"]').first().click();
    await expect(page.locator('#chapter-warning')).toBeVisible();
    await page.click('#chapter-warning-cancel');
    await expect(page.locator('#chapter-warning')).toBeHidden();
    await expect(page).toHaveURL(/\/serie\/formats_v152$/);
  });

  // -------------------------------------------------------------------------
  // Encadré « Continué avec la suite »
  // -------------------------------------------------------------------------

  test('fin de comics avec suite → encadré paysage nom + 1re image', async ({
    page,
  }) => {
    await login(page);
    await waitForSeries(page);
    await openEndOverlay(
      page,
      '/reader/formats_v152/comics/chapter_demo'
    );

    const box = page.locator('#continuation-box');
    await expect(box).toBeVisible();
    await expect(box.locator('.continuation-label')).toHaveText(
      'Continué avec la suite'
    );
    await expect(box).toContainText('chapter_demo');
    await expect(box).toContainText('001');

    const img = page.locator('#continuation-cover');
    const src = await img.getAttribute('src');
    expect(src).toBe(
      '/media/formats_v152/comics/123456789_chapter_demo-001-0001.png'
    );

    const rect = await box.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect.width).toBeGreaterThan(rect.height);

    // Les recommandations restent affichées en parallèle
    await expect(page.locator('#suggestions .card').first()).toBeVisible();
  });

  test('clic sur l\'encadré suite → ouvre le chapitre suivant', async ({
    page,
  }) => {
    await login(page);
    await waitForSeries(page);
    await openEndOverlay(
      page,
      '/reader/formats_v152/comics/chapter_demo'
    );
    await page.click('#continuation-link');
    await expect(page).toHaveURL(
      /\/reader\/formats_v152\/comics\/chapter_demo~ch001$/
    );
    await expect(page.locator('#page-indicator')).toHaveText('Page 1 / 2');
  });

  test('dernier chapitre sans suite → encadré masqué', async ({ page }) => {
    await login(page);
    await waitForSeries(page);
    await openEndOverlay(
      page,
      '/reader/formats_v152/comics/chapter_demo~ch002'
    );
    await expect(page.locator('#continuation-box')).toBeHidden();
    await expect(page.locator('#suggestions .card').first()).toBeVisible();
  });

  // -------------------------------------------------------------------------
  // Page « série de chapitres »
  // -------------------------------------------------------------------------

  test('lien « Série de chapitres » visible dans le lecteur', async ({ page }) => {
    await login(page);
    await waitForSeries(page);
    await page.goto('/reader/formats_v152/comics/chapter_demo~ch001');
    const link = page.locator('#chapter-series-link');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute(
      'href',
      '/chapters/formats_v152/comics/chapter_demo'
    );
  });

  test('page série de chapitres : ordre, positions, covers et numérotation', async ({
    page,
  }) => {
    await login(page);
    await waitForSeries(page);
    await page.goto('/chapters/formats_v152/comics/chapter_demo');
    const cards = page.locator('#chapters-list .chapter-card');
    await expect(cards).toHaveCount(3);

    // Ordre de chapitre : base, 001, 002 (positions 1..3)
    await expect(cards.nth(0)).toHaveAttribute('data-position', '1');
    await expect(cards.nth(1)).toHaveAttribute('data-position', '2');
    await expect(cards.nth(2)).toHaveAttribute('data-position', '3');

    await expect(cards.nth(0).locator('h3')).toHaveText('chapter_demo');
    await expect(cards.nth(1).locator('h3')).toHaveText('chapter_demo');
    await expect(cards.nth(2).locator('h3')).toHaveText('chapter_demo');

    await expect(cards.nth(0).locator('.chapter-position')).toHaveText(
      'Position 1 / 3'
    );
    await expect(cards.nth(1).locator('.chapter-position')).toHaveText(
      'Position 2 / 3'
    );
    await expect(cards.nth(2).locator('.chapter-position')).toHaveText(
      'Position 3 / 3'
    );

    await expect(cards.nth(0).locator('.chapter-number')).toHaveText(
      'Chapitre original'
    );
    await expect(cards.nth(1).locator('.chapter-number')).toHaveText(
      'Chapitre 001'
    );
    await expect(cards.nth(2).locator('.chapter-number')).toHaveText(
      'Chapitre 002'
    );

    // Première image de chaque chapitre
    const src0 = await cards.nth(0).locator('img.thumb').getAttribute('src');
    const src1 = await cards.nth(1).locator('img.thumb').getAttribute('src');
    expect(src0).toMatch(/^\/media\/formats_v152\/comics\//);
    expect(src1).toMatch(/^\/media\/formats_v152\/comics\//);
  });

  test('page série de chapitres : clic chapitre avec précédent → avertissement', async ({
    page,
  }) => {
    await login(page);
    await waitForSeries(page);
    await page.goto('/chapters/formats_v152/comics/chapter_demo');
    await expect(page.locator('#chapters-list .chapter-card')).toHaveCount(3);

    const link = page.locator('#chapters-list a[data-has-previous="true"]').first();
    await link.click();
    await expect(page.locator('#chapter-warning')).toBeVisible();
    await page.click('#chapter-warning-first');
    await expect(page).toHaveURL(
      /\/reader\/formats_v152\/comics\/chapter_demo$/
    );
  });

  test('page série de chapitres inexistante → message', async ({ page }) => {
    await login(page);
    await waitForSeries(page);
    await page.goto('/chapters/formats_v152/comics/inconnu');
    await expect(page.locator('#chapters-empty')).toBeVisible();
  });
});
