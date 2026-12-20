import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  createCard,
  createTag,
  createType,
  draft,
  mockDeepSeekSse,
  setApiKey,
} from './helpers';

test('验收 1 + 6：Markdown/LaTeX 预览、保存与刷新持久化', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await createCard(page, {
    title: '公式渲染验证',
    body: '行内公式 $E=mc^2$ 与块级公式：\n\n$$\n\\int_0^1 x^2 dx\n$$',
  });
  await page.getByRole('tab', { name: '预览' }).click();
  await expect(page.locator('.katex').first()).toBeVisible();
  await expect(page.locator('.katex-display')).toHaveCount(1);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('卡片标题', { exact: true })).toHaveValue('公式渲染验证');
  await page.getByRole('tab', { name: '预览' }).click();
  await expect(page.locator('.katex-display')).toHaveCount(1);

  await page.getByRole('button', { name: '返回卡片库' }).click();
  await expect(page.getByTestId('card-row').filter({ hasText: '公式渲染验证' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('验收 4 + 5 + 8：三级标签、公式卡默认标签、标签筛选与全文搜索', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await createTag(page, '学习');
  await createTag(page, '数学', '学习');
  await createTag(page, '线性代数', '学习/数学');
  await createType(page, '公式卡', '学习/数学/线性代数');
  await createCard(page, {
    title: '矩阵的秩',
    typeName: '公式卡',
    body: '矩阵的秩是行空间维数。',
    subcards: [{ title: '全反射补充', markdown: '临界角满足 sinθc = n2/n1。' }],
  });
  await expect(
    page
      .locator('section[aria-label="卡片详情"]')
      .getByText('学习/数学/线性代数', { exact: true })
      .first(),
  ).toBeVisible();
  await page.getByRole('button', { name: '返回卡片库' }).click();
  await expect(page.getByTestId('card-row').filter({ hasText: '矩阵的秩' })).toHaveCount(1);

  await page.getByLabel('按标签筛选').selectOption({ label: '学习/数学/线性代数' });
  await expect(page.getByTestId('card-row')).toHaveCount(1);
  await expect(page.getByTestId('card-row')).toContainText('矩阵的秩');
  await page.getByLabel('按标签筛选').selectOption('');

  const search = page.getByLabel('搜索卡片');
  for (const query of ['矩阵', '行空间', '线性代数', 'sinθc']) {
    await search.fill(query);
    await expect(page.getByTestId('card-row').filter({ hasText: '矩阵的秩' })).toHaveCount(1);
  }
  await search.fill('完全不存在的搜索词');
  await expect(page.getByTestId('card-row')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('验收 3：至少 3 张子卡片，可折叠、排序、删除并参与搜索', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await createCard(page, {
    title: '子卡片验收',
    body: '主卡片正文',
    subcards: [
      { title: '甲', markdown: '子卡片内容甲' },
      { title: '乙', markdown: '子卡片内容乙' },
      { title: '丙', markdown: '子卡片内容丙' },
    ],
  });
  await expect(page.locator('[data-testid="subcard-editor"]')).toHaveCount(3);

  const first = page.locator('[data-testid="subcard-editor"]').first();
  await first.getByRole('button', { name: '收起子卡片' }).click();
  await expect(first.locator('textarea')).toHaveCount(0);
  await first.getByRole('button', { name: '展开子卡片' }).click();
  await expect(first.locator('textarea')).toHaveCount(1);

  const handles = page.getByRole('button', { name: '拖动子卡片排序' });
  await handles.first().scrollIntoViewIfNeeded();
  await handles.first().focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  const titles = await page
    .getByLabel('子卡片标题')
    .evaluateAll((elements) => elements.map((element) => (element as HTMLInputElement).value));
  expect(titles).toEqual(['乙', '甲', '丙']);

  await page
    .locator('[data-testid="subcard-editor"]')
    .last()
    .getByRole('button', { name: '删除子卡片' })
    .click();
  await expect(page.locator('[data-testid="subcard-editor"]')).toHaveCount(2);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '返回卡片库' }).click();
  await page.getByLabel('搜索卡片').fill('子卡片内容甲');
  await expect(page.getByTestId('card-row').filter({ hasText: '子卡片验收' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('验收 2 + 9：AI 整理流式草稿、确认保存、标签创建与密钥隔离', async ({ page }) => {
  test.setTimeout(90_000);
  const logs: string[] = [];
  const errors: string[] = [];
  page.on('console', (message) => {
    logs.push(message.text());
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  const secret = 'sk-e2e-secret-77123';
  await setApiKey(page, secret);
  const { requests } = await mockDeepSeekSse(page, [draft()]);

  await page.goto('/#/ai');
  await page.getByLabel('需要整理的原文').fill(
    '洛伦兹力是运动电荷在电磁场中受到的力：F = q(E + v × B)。只考虑磁场时 F = qv × B，方向用右手定则判断。',
  );
  await page.getByRole('button', { name: /生成卡片草稿/ }).click();
  await page.waitForURL(/#\/ai\/sessions\//);
  await expect(page.getByLabel('草稿标题')).toHaveValue('洛伦兹力');
  await expect(page.getByText('待确认', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.katex-display')).toHaveCount(1);
  const newTagButton = page.getByRole('button', { name: /学习\/物理\/电磁学/ });
  await expect(newTagButton).toHaveAttribute('aria-pressed', 'true');

  expect(requests).toHaveLength(1);
  expect(requests[0].authorization).toBe(`Bearer ${secret}`);
  expect(JSON.stringify(requests[0].body)).not.toContain(secret);

  await page.getByRole('button', { name: '保存卡片' }).first().click();
  await page.waitForURL(/#\/cards\/[^/]+$/);
  await expect(page.getByLabel('卡片标题', { exact: true })).toHaveValue('洛伦兹力');
  await expect(
    page
      .locator('section[aria-label="卡片详情"]')
      .getByText('学习/物理/电磁学', { exact: true })
      .first(),
  ).toBeVisible();
  await page.getByRole('tab', { name: '预览' }).click();
  await expect(page.locator('.katex-display')).toHaveCount(1);

  await page.goto('/#/settings?tab=data');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 JSON' }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const exported = await readFile(downloadPath!, 'utf8');
  expect(exported).toContain('洛伦兹力');
  expect(exported).not.toContain(secret);
  expect(exported).not.toContain('apiKey');
  expect(logs.filter((line) => line.includes(secret))).toEqual([]);
  expect(errors).toEqual([]);
});

test('AI 失败保留原文，可重试成功，也可降级保存原文', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await setApiKey(page, 'sk-retry-test');
  let mode: 'bad' | 'good' = 'bad';
  const goodDraft = draft({
    title: '重试成功',
    markdown: '重试后得到的正文。',
    tags: [],
    subcards: [],
  });
  await page.route('https://api.deepseek.com/chat/completions', async (route) => {
    if (mode === 'bad') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ choices: [{ message: { content: 'not valid json' } }] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        choices: [{ message: { content: JSON.stringify(goodDraft) } }],
      }),
    });
  });

  await page.goto('/#/ai');
  await page.getByLabel('需要整理的原文').fill('失败时保留原文。');
  await page.getByRole('button', { name: /生成卡片草稿/ }).click();
  await page.waitForURL(/#\/ai\/sessions\//);
  await expect(page.getByText('AI 整理没有完成')).toBeVisible();
  await expect(page.getByText('失败时保留原文。', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '重试整理' })).toBeVisible();
  await expect(page.getByRole('button', { name: '保存原文为普通卡片' })).toBeVisible();

  mode = 'good';
  await page.getByRole('button', { name: '重试整理' }).click();
  await expect(page.getByLabel('草稿标题')).toHaveValue('重试成功');

  await page.goto('/#/ai');
  mode = 'bad';
  await page.getByLabel('需要整理的原文').fill('另一段失败原文。');
  await page.getByRole('button', { name: /生成卡片草稿/ }).click();
  await page.waitForURL(/#\/ai\/sessions\//);
  await expect(page.getByText('AI 整理没有完成')).toBeVisible();
  await page.getByRole('button', { name: '保存原文为普通卡片' }).click();
  await page.waitForURL(/#\/cards\/[^/]+$/);
  await expect(page.getByLabel('卡片标题', { exact: true })).toHaveValue('另一段失败原文。');
  expect(errors).toEqual([]);
});

test('验收 7：JSON 导出后可完整恢复并替换现有数据', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await createTag(page, '备份标签');
  await createCard(page, {
    title: '备份里的卡片',
    body: '这条内容应该被 JSON 恢复回来。',
    tags: ['备份标签'],
    subcards: [{ title: '备份子卡片', markdown: '子卡片内容' }],
  });

  await page.goto('/#/settings?tab=data');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 JSON' }).click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const exported = await readFile(downloadPath!, 'utf8');
  expect(exported).toContain('备份里的卡片');

  await createCard(page, { title: '导入后应消失的卡片' });
  await page.goto('/#/settings?tab=data');
  await page.locator('input[type=file]').setInputFiles(downloadPath!);
  await expect(page.getByText('用备份替换当前数据？')).toBeVisible();
  await page.getByRole('button', { name: '替换并恢复' }).click();
  await expect(page.getByText(/恢复完成：/)).toBeVisible();

  await page.goto('/#/cards');
  await expect(page.getByTestId('card-row').filter({ hasText: '备份里的卡片' })).toHaveCount(1);
  await expect(page.getByTestId('card-row').filter({ hasText: '导入后应消失的卡片' })).toHaveCount(0);
  await page.getByTestId('card-row').filter({ hasText: '备份里的卡片' }).getByRole('link').click();
  await page.waitForURL(/#\/cards\/[^/]+$/);
  await expect(page.getByLabel('子卡片标题')).toHaveValue('备份子卡片');
  expect(errors).toEqual([]);
});
