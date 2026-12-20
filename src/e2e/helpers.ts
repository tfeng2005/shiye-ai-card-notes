import { expect, type Page } from '@playwright/test';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function dismissToasts(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const close = page.getByRole('button', { name: '关闭提示' }).first();
    if ((await close.count()) === 0) return;
    await close.click({ timeout: 1000 }).catch(() => undefined);
  }
}

export async function createTag(page: Page, name: string, parentPath?: string): Promise<void> {
  await page.goto('/#/tags');
  await expect(page.getByRole('heading', { name: '标签', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '新建标签' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('标签名称').fill(name);
  if (parentPath) {
    await dialog.getByLabel('父标签').selectOption({ label: parentPath });
  }
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

export async function createType(
  page: Page,
  name: string,
  defaultTagPath?: string,
): Promise<void> {
  await page.goto('/#/types');
  await expect(page.getByRole('heading', { name: '卡片类型' })).toBeVisible();
  await page.getByRole('button', { name: '新建类型' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('名称').fill(name);
  if (defaultTagPath) {
    await dialog.getByRole('button', { name: '选择默认标签（可留空）' }).click();
    await dialog
      .getByRole('button', { name: new RegExp(`^${escapeRegExp(defaultTagPath)}`) })
      .first()
      .click();
    await page.keyboard.press('Escape');
  }
  await dialog.getByRole('button', { name: '创建类型' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

export async function createCard(
  page: Page,
  options: {
    title: string;
    body?: string;
    typeName?: string;
    tags?: string[];
    subcards?: Array<{ title: string; markdown: string }>;
    save?: boolean;
  },
): Promise<void> {
  const typeName = options.typeName ?? '知识卡';
  await page.goto('/#/cards');
  await page.getByRole('button', { name: '新建', exact: true }).click();
  const newDialog = page.getByRole('dialog');
  await newDialog
    .getByRole('button', { name: new RegExp(escapeRegExp(typeName)) })
    .first()
    .click();
  await page.waitForURL(/#\/cards\/[^/]+$/);
  await page.getByLabel('卡片标题', { exact: true }).fill(options.title);
  if (options.body) {
    await page.getByLabel('卡片 Markdown 正文').fill(options.body);
  }
  for (const tag of options.tags ?? []) {
    await page.getByRole('button', { name: '选择标签', exact: true }).click();
    await page
      .getByRole('button', { name: new RegExp(`^${escapeRegExp(tag)}`) })
      .first()
      .click();
  }
  if (options.tags && options.tags.length > 0) await page.keyboard.press('Escape');
  for (const sub of options.subcards ?? []) {
    await page.getByRole('button', { name: '添加子卡片' }).click();
    await page.getByLabel('子卡片标题').last().fill(sub.title);
    await page.getByLabel('子卡片 Markdown 内容').last().fill(sub.markdown);
  }
  if (options.save !== false) {
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByText('已保存', { exact: true })).toBeVisible();
  }
}

export async function saveCard(page: Page): Promise<void> {
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存', { exact: true })).toBeVisible();
}

export async function setApiKey(page: Page, key: string): Promise<void> {
  await page.goto('/#/settings?tab=ai');
  const keyInput = page.locator('#deepseek-key');
  await expect(keyInput).toBeVisible();
  await keyInput.fill(key);
  await page.getByRole('button', { name: '保存 Key' }).click();
  await expect(page.getByText('已配置', { exact: true })).toBeVisible();
}

export interface CapturedAIRequest {
  authorization?: string;
  body: Record<string, unknown>;
}

export async function mockDeepSeekSse(
  page: Page,
  drafts: Array<Record<string, unknown>>,
): Promise<{ requests: CapturedAIRequest[] }> {
  const requests: CapturedAIRequest[] = [];
  await page.route('https://api.deepseek.com/chat/completions', async (route) => {
    const request = route.request();
    const headers = request.headers();
    requests.push({
      authorization: headers.authorization,
      body: JSON.parse(request.postData() ?? '{}') as Record<string, unknown>,
    });
    const draft = drafts.shift();
    if (!draft) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ choices: [{ message: { content: '{}' } }] }),
      });
      return;
    }
    const text = JSON.stringify(draft);
    const splitAt = Math.max(1, Math.floor(text.length / 2));
    const first = text.slice(0, splitAt);
    const second = text.slice(splitAt);
    const sse =
      `data: ${JSON.stringify({ choices: [{ delta: { content: first } }] })}\n\n` +
      `data: ${JSON.stringify({ choices: [{ delta: { content: second } }] })}\n\n` +
      'data: [DONE]\n\n';
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: sse,
    });
  });
  return { requests };
}

export function draft(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    title: '洛伦兹力',
    cardType: '知识卡',
    markdown:
      '## 定义\n\n运动电荷在电磁场中受到的力：\n\n$$\n\\vec{F}=q(\\vec{E}+\\vec{v}\\times\\vec{B})\n$$\n\n只考虑磁场时，$\\vec{F}=q\\vec{v}\\times\\vec{B}$。',
    tags: ['学习/物理/电磁学'],
    subcards: [
      { title: '右手定则', markdown: '用右手定则判断 $\\vec v\\times\\vec B$ 的方向。' },
      { title: '适用条件', markdown: '只考虑磁场、不考虑电场时使用。' },
    ],
    ...overrides,
  };
}
