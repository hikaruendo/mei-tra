import { expect, test } from '@playwright/test';
import ja from '../messages/ja.json';
import en from '../messages/en.json';

for (const [lang, messages, width] of [['ja', ja, 375], ['en', en, 1280]] as const) {
  test.describe(`ログイン前のトップページ (${lang})`, () => {
    test.use({ locale: lang, viewport: { width, height: 850 } });

    test('手札の選択で次の先手を確認し、参加方法を選べる', async ({ page }) => {
      await page.goto(lang === 'ja' ? '/' : '/en');
      const { hero, trick } = messages.landing;
      const main = page.getByRole('main');
      const headline = [hero.title, hero.highlight].join(lang === 'ja' ? '' : ' ');
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(headline);
      await expect(main.getByText(hero.note, { exact: true })).toBeVisible();
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
        'content', [headline, hero.note, hero.summary].join(lang === 'ja' ? '' : ' '),
      );
      const status = main.getByRole('status');
      await expect(status).toHaveText(trick.prompt);
      for (const play of ['low', 'high'] as const) {
        const card = main.getByRole('button', { name: trick[play] });
        await card.click();
        await expect(card).toHaveAttribute('aria-pressed', 'true');
        await expect(status).toHaveText(play === 'low' ? trick.lowResult : trick.highResult);
      }
      await expect(main.getByRole('button', { name: trick.low })).toHaveAttribute('aria-pressed', 'false');
      await main.getByRole('button', { name: trick.high }).click();
      await expect(status).toHaveText(trick.prompt);

      for (const [label, title] of [
        [hero.guest, messages.auth.guestTitle],
        [hero.login, messages.auth.login],
        [hero.signup, messages.auth.signup],
      ]) {
        await main.getByRole('button', { name: label, exact: true }).first().click();
        await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
        await page.getByRole('button', { name: '×' }).click();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });

    test('対局画面と共有画像を言語ごとに表示する', async ({ page }) => {
      await page.goto(lang === 'ja' ? '/' : '/en');
      const table = page.getByRole('img', { name: messages.landing.play.caption });
      await table.scrollIntoViewIfNeeded();
      await expect(table).toHaveAttribute('src', new RegExp(`table-${lang}\\.png`));
      await expect.poll(() => table.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

      const og = page.locator('meta[property="og:image"]');
      await expect(og).toHaveAttribute('content', new RegExp(`/landing/og-${lang}\\.png$`));
      const url = (await og.getAttribute('content'))!;
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', url);
      const size = await page.evaluate(async path => {
        const img = new Image();
        img.src = path;
        await img.decode();
        return [img.naturalWidth, img.naturalHeight];
      }, new URL(url).pathname);
      expect(size).toEqual([1200, 630]);
    });
  });
}
