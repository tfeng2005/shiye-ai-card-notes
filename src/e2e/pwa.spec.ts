import { expect, test } from '@playwright/test';
import { createCard } from './helpers';

test('离线重载后仍可查看并编辑本地卡片', async ({ page, context }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, {
    timeout: 20_000,
  });

  await createCard(page, {
    title: '离线可读卡片',
    body: '离线时仍可编辑，公式 $E=mc^2$。',
  });

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('卡片标题', { exact: true })).toHaveValue('离线可读卡片');
  await page.getByLabel('卡片标题', { exact: true }).fill('离线修改后的标题');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存', { exact: true })).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('卡片标题', { exact: true })).toHaveValue('离线修改后的标题');
  await page.getByRole('tab', { name: '预览' }).click();
  await expect(page.locator('.katex').first()).toBeVisible();
  expect(errors).toEqual([]);
});
