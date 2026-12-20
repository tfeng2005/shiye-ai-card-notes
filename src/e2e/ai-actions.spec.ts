import { expect, test, type Page } from '@playwright/test';
import { draft, mockDeepSeekSse, setApiKey } from './helpers';

const tag = '学习/物理/电磁学';
const subcards = [
  { title: '右手定则', markdown: '方向用右手定则判断。' },
  { title: '适用条件', markdown: '只考虑磁场、不考虑电场。' },
];

async function generate(page: Page, input: string): Promise<void> {
  await page.goto('/#/ai');
  await page.getByLabel('需要整理的原文').fill(input);
  await page.getByRole('button', { name: /生成卡片草稿/ }).click();
  await page.waitForURL(/#\/ai\/sessions\//);
  await expect(page.getByLabel('草稿标题')).toBeVisible();
}

test('AI 草稿动作：只保留正文、合并、拆成多张与重新生成', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await setApiKey(page, 'sk-actions-test');
  await mockDeepSeekSse(page, [
    draft({ title: '只留正文卡', tags: [tag], subcards }),
    draft({ title: '合并卡', tags: [tag], subcards }),
    draft({ title: '拆分卡', tags: [tag], subcards }),
    draft({ title: '重新生成前的卡', tags: [tag], subcards }),
    draft({ title: '重新生成后的卡', tags: [tag], subcards: [] }),
  ]);

  // 只保留正文：丢弃子卡片与 AI 标签建议，但仍需保存才入库。
  await generate(page, '只保留正文的原文');
  await page.getByRole('button', { name: '只保留正文' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '只保留正文' }).click();
  await expect(page.getByText('这份草稿没有子卡片。', { exact: false })).toBeVisible();
  await expect(
    page.getByRole('button', { name: new RegExp(`^学习/物理/电磁学`) }),
  ).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '保存卡片' }).first().click();
  await page.waitForURL(/#\/cards\/[^/]+$/);
  await expect(page.locator('[data-testid="subcard-editor"]')).toHaveCount(0);

  // 合并为一张：子卡片内容追加为正文二级标题。
  await generate(page, '合并的原文');
  await page.getByRole('button', { name: '合并为一张' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '合并为一张' }).click();
  await expect(page.locator('.prose-note').filter({ hasText: '右手定则' }).first()).toBeVisible();
  await page.getByRole('button', { name: '保存卡片' }).first().click();
  await page.waitForURL(/#\/cards\/[^/]+$/);
  await expect(page.locator('[data-testid="subcard-editor"]')).toHaveCount(0);
  await expect(page.getByLabel('卡片 Markdown 正文')).toHaveValue(/## 右手定则/);

  // 拆成多张：确认后一次写入主卡片与子卡片。
  await generate(page, '拆分的原文');
  await page.getByRole('button', { name: '拆成多张' }).click();
  const splitDialog = page.getByRole('dialog');
  await expect(splitDialog.getByText('保存为 3 张卡片')).toBeVisible();
  await splitDialog.getByRole('button', { name: '保存为 3 张卡片' }).click();
  await expect(page.getByText('已保存为 3 张卡片')).toBeVisible();
  await page.waitForURL(/#\/cards$/);

  // 重新生成：创建新会话，不覆盖当前草稿和已有卡片。
  await generate(page, '重新生成的原文');
  const previousUrl = page.url();
  await page.getByRole('button', { name: '重新生成' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '重新生成' }).click();
  await expect.poll(() => page.url()).not.toBe(previousUrl);
  await expect(page.getByLabel('草稿标题')).toHaveValue('重新生成后的卡');
  expect(errors).toEqual([]);
});
