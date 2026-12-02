import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, expect } from '@playwright/test';
import { getArticles, articleUrl } from '../lib/content.ts';

const hiddenPaths = new Set([
  '/reviews/omnilux-contour-face',
  '/reviews/currentbody-series-2',
  '/reviews/solawave-wrinkle-retreat-pro',
  '/reviews/shark-cryoglow',
  '/comparisons/omnilux-vs-currentbody',
  '/comparisons/omnilux-vs-solawave',
  '/comparisons/omnilux-vs-solawave-vs-shark',
]);
const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4173');
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname), 'Use a local static export for browser checks');
const files = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(path.join(directory, entry.name)) : [path.join(directory, entry.name)]);
const articles = getArticles();
const expectedReviewPaths = articles.filter(article => article.section === 'reviews' && !hiddenPaths.has(articleUrl(article))).map(articleUrl).sort();
const expectedComparisonPaths = articles.filter(article => article.section === 'comparisons' && !hiddenPaths.has(articleUrl(article))).map(articleUrl).sort();
for (const route of hiddenPaths) {
  assert.ok(articles.some(article => articleUrl(article) === route), `Original MDX missing: ${route}`);
  assert.ok(fs.existsSync(`out${route}.html`), `Original draft export missing: ${route}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  headless: true, args: ['--no-sandbox'],
});
const page = await browser.newPage();
const failures = [];
page.on('pageerror', error => failures.push(error.message));
page.on('response', response => {
  if (response.url().startsWith(base.origin) && response.status() >= 400) failures.push(response.url());
});
await page.route('https://www.googletagmanager.com/**', route => route.fulfill({
  status: 200, contentType: 'application/javascript', body: '/* Local QA: no live tracking execution. */',
}));

try {
  const htmlFiles = files('out').filter(file => file.endsWith('.html'));
  // Check actual exported anchors, including all collection and recommendation cards.
  for (const file of htmlFiles) {
    const result = await page.evaluate(html => {
      const document = new DOMParser().parseFromString(html, 'text/html');
      return [...document.querySelectorAll('a[href]')].map(link => new URL(link.getAttribute('href'), 'https://proofwelllife.com').pathname);
    }, fs.readFileSync(file, 'utf8'));
    assert.ok(!result.some(route => hiddenPaths.has(route)), `Hidden entry still linked from ${file}`);
    assert.ok(!result.includes('/buying-guides/how-to-choose-led-mask'), `Deleted guide still linked from ${file}`);
  }
  const sitemap = fs.readFileSync('out/sitemap.xml', 'utf8');
  for (const route of hiddenPaths) {
    assert.ok(!sitemap.includes(`https://proofwelllife.com${route}<`), `Draft entered sitemap: ${route}`);
    const response = await page.goto(new URL(route, base).href, { waitUntil: 'networkidle' });
    assert.equal(response.status(), 200);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  }

  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(base.href, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const reviews = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Device Reviews', exact: true }) });
    const comparisons = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Compare Before You Buy', exact: true }) });
    await expect(reviews.locator('.article-card')).toHaveCount(expectedReviewPaths.length);
    await expect(comparisons.locator('.article-card')).toHaveCount(expectedComparisonPaths.length);
    const reviewLinks = await reviews.locator('.article-card').evaluateAll(cards => cards.map(card => card.getAttribute('href')).sort());
    assert.deepEqual(reviewLinks, expectedReviewPaths);
    assert.deepEqual(await comparisons.locator('.article-card').evaluateAll(cards => cards.map(card => card.getAttribute('href')).sort()), expectedComparisonPaths);
    for (const image of await reviews.locator('img').all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate(element => element.complete && element.naturalWidth > 0)).toBe(true);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Homepage overflow at ${width}`);

    await page.getByRole('button', { name: 'Search ProofWell' }).click();
    const input = page.getByRole('textbox', { name: 'Search articles' });
    for (const query of ['Omnilux', 'CurrentBody', 'Solawave', 'Shark']) {
      await input.fill(query);
      await expect(page.getByRole('dialog').getByRole('link')).toHaveCount(0);
    }
    await input.fill('Ulike');
    await expect(page.getByRole('dialog').getByRole('link')).toHaveCount(3);
    await input.fill('MEGELIN');
    await expect(page.getByRole('dialog').getByRole('link')).toHaveCount(3);
    await page.getByRole('button', { name: 'Close search' }).click();

    for (const [route, count] of [['/reviews', expectedReviewPaths.length], ['/comparisons', expectedComparisonPaths.length]]) {
      await page.goto(new URL(route, base).href, { waitUntil: 'networkidle' });
      await expect(page.locator('.landing-page .article-card')).toHaveCount(count);
      await expect(page.locator('.collection-label')).toContainText(`${count} ${count === 1 ? 'article' : 'articles'}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${route} overflow at ${width}`);
    }
    await page.goto(new URL('/buying-guides', base).href, { waitUntil: 'networkidle' });
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', 'https://proofwelllife.com/buying-guides');
    await expect(page.locator('head meta[name="robots"]')).toHaveAttribute('content', 'index, follow');
    const deviceGuide = page.getByRole('link', { name: 'Red Light Therapy Device Buying Guide', exact: true });
    await expect(deviceGuide).toHaveCount(1);
    await expect(deviceGuide).toHaveAttribute('href', '/red-light-therapy#device-catalog');
    await expect(page.locator('.landing-page')).not.toContainText('8 Specs That Actually Matter');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Buying Guides overflow at ${width}`);
    await deviceGuide.click();
    await expect(page).toHaveURL(new URL('/red-light-therapy#device-catalog', base).href);
    await expect(page.locator('#device-catalog')).toBeInViewport();
    await expect(page.locator('[data-product-id]').first()).toHaveAttribute('data-product-id', 'ulike-reglow-360');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb', exact: true }).getByRole('link', { name: 'Buying Guides', exact: true })).toHaveAttribute('href', '/buying-guides');
    for (const route of ['/nutrition', '/supplements']) {
      await page.goto(new URL(route, base).href, { waitUntil: 'networkidle' });
      const collagenCard = page.locator('.article-card[href="/supplements/collagen-vs-collagen-peptides"]');
      await expect(collagenCard).toHaveCount(1);
      await expect(collagenCard).toContainText('SCIENCE GUIDE');
      await expect(collagenCard).not.toContainText('DRAFT GUIDE');
      await collagenCard.click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText("Collagen vs. Collagen Peptides: What's the Difference?");
      await expect(page.locator('.article-faq details')).toHaveCount(6);
      const hero = page.locator('.article-hero > img');
      await expect.poll(() => hero.evaluate(image => image.complete && image.naturalWidth === 1536 && image.naturalHeight === 1024)).toBe(true);
      const tables = page.locator('.prose .table-scroll');
      await expect(tables).toHaveCount(2);
      if (width === 390) for (const table of await tables.all()) {
        await table.evaluate(node => node.scrollLeft = node.scrollWidth);
        assert.ok(await table.evaluate(node => node.scrollLeft > 0), 'Collagen comparison tables scroll on phones');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Collagen article overflow at ${width}`);
    }
  }
  assert.deepEqual(failures, []);
  console.log(JSON.stringify({
    exportedHtmlChecked: htmlFiles.length, hiddenEntries: hiddenPaths.size,
    homepageReviews: expectedReviewPaths.length, homepageComparisons: expectedComparisonPaths.length, searchAndCollections: 'passed',
    draftRoutesPreservedAndNoindex: true, hiddenEntriesAbsentFromSitemap: true,
    viewports: [390, 768, 1440], failures,
  }, null, 2));
} finally {
  await browser.close();
}
