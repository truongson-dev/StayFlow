/* global document, window */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const base = process.env.CONSOLE_URL;
const email = process.env.CONSOLE_TEST_ADMIN_EMAIL;
const password = process.env.CONSOLE_TEST_PASSWORD;
// Every Console account signs in with password, then a six-digit code read from the fixture's mail sink (Mailpit).
const mail = process.env.CONSOLE_TEST_MAIL_URL;
if (!base || !email || !password || !mail)
  throw new Error(
    'Use an explicitly provisioned disposable Console fixture: CONSOLE_URL, CONSOLE_TEST_ADMIN_EMAIL, CONSOLE_TEST_PASSWORD, CONSOLE_TEST_MAIL_URL',
  );
const run = Date.now().toString(36);
const output = new URL('../../../artifacts/console-support/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
    : {},
);
const errors = [];
const contexts = [];
async function mailIds(user) {
  const response = await fetch(new URL('/api/v1/messages', mail));
  if (!response.ok) throw new Error('Mail sink unavailable');
  const { messages } = await response.json();
  return messages.filter((message) => message.To.some((to) => to.Address === user)).map((message) => message.ID);
}
/** Reads only a message that arrived after `before`; codes are never logged. */
async function mailCode(user, before) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const id = (await mailIds(user)).find((value) => !before.includes(value));
    if (id) {
      const detail = await fetch(new URL(`/api/v1/message/${encodeURIComponent(id)}`, mail));
      const { Text } = await detail.json();
      const code = Text.match(/^(?:Verification code|Mã xác minh|인증 코드): ([0-9]{6})\r?$/m)?.[1];
      if (code) return code;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error('No six-digit sign-in code delivered to the disposable mail sink');
}
async function login(type, user) {
  const context = await browser.newContext({
    viewport: { width: 1536, height: 1024 },
  });
  contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(
    new URL(type === 'ADMIN' ? '/login/admin' : type === 'AGENCY' ? '/login/agency' : '/login', base).href,
  );
  await page.getByLabel('Email', { exact: false }).fill(user);
  await page.getByLabel('Mật khẩu', { exact: false }).fill(password);
  const before = await mailIds(user);
  await page.getByRole('button', { name: type === 'ADMIN' ? 'Gửi mã xác minh' : 'Tiếp tục', exact: true }).click();
  await page.locator('#console-code').fill(await mailCode(user, before));
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.getByRole('main').waitFor();
  return page;
}
async function nav(page, name) {
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
}
async function fill(page, name, value) {
  await page
    .locator('input, textarea')
    .and(page.getByLabel(new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\s*\\*)?$')))
    .fill(value);
}
try {
  const admin = await login('ADMIN', email);
  assert.equal(await admin.getByRole('navigation').getByRole('button', { name: 'Khách hàng', exact: true }).count(), 0);
  await admin.getByRole('button', { name: 'Tạo đối tác', exact: true }).click();
  await fill(admin, 'Tên đối tác', 'Agency ' + run);
  await fill(admin, 'Email', `agency-${run}@example.test`);
  await fill(admin, 'Mật khẩu ban đầu', password);
  await admin.getByRole('button', { name: 'Lưu', exact: true }).click();
  await admin.getByRole('dialog').waitFor({ state: 'detached' });
  console.log('Admin creates Agency through UI');
  const agency = await login('AGENCY', `agency-${run}@example.test`);
  async function createHotel(existing) {
    await agency.getByRole('button', { name: 'Tạo client', exact: true }).click();
    await fill(agency, 'Tên khách sạn', `Hotel ${run}${existing ? ' second' : ''}`);
    await fill(agency, 'Mã khách sạn (duy nhất)', `H-${run}${existing ? '-2' : ''}`);
    await agency.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    if (existing) {
      await agency.getByRole('radio', { name: 'Chọn tài khoản có sẵn' }).click();
      await agency.getByRole('combobox', { name: 'Chủ khách sạn hiện có' }).selectOption({ index: 1 });
    } else {
      await fill(agency, 'Họ và tên', 'Owner ' + run);
      await fill(agency, 'Email chủ khách sạn', `owner-${run}@example.test`);
      await fill(agency, 'Mật khẩu ban đầu', password);
    }
    await agency.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await agency.getByRole('button', { name: 'Tạo client', exact: true }).click();
    await agency
      .getByRole('row')
      .filter({ hasText: `H-${run}${existing ? '-2' : ''}` })
      .first()
      .waitFor();
  }
  await createHotel(false);
  await createHotel(true);
  console.log('Agency creates hotel with new Owner, then reuses Owner');
  await agency.screenshot({
    path: new URL('agency-clients.png', output).pathname,
    fullPage: true,
  });
  const owner = await login('OWNER', `owner-${run}@example.test`);
  await owner
    .getByRole('combobox', { name: 'Khách sạn', exact: true })
    .locator('option')
    .nth(1)
    .waitFor({ state: 'attached' });
  assert.equal(await owner.getByRole('combobox', { name: 'Khách sạn', exact: true }).locator('option').count(), 2);
  await nav(owner, 'Ticket hỗ trợ');
  await owner.getByRole('button', { name: 'Tạo ticket', exact: true }).click();
  await owner.getByRole('combobox', { name: 'Danh mục', exact: true }).selectOption('USAGE');
  await fill(owner, 'Nội dung', 'Usage question ' + run);
  await owner.getByRole('button', { name: 'Gửi ticket', exact: true }).click();
  await owner
    .getByRole('row')
    .filter({ hasText: 'Usage question ' + run })
    .getByRole('button', { name: 'Xem', exact: true })
    .click();
  assert.equal(await owner.getByRole('button', { name: 'Tiếp nhận', exact: true }).count(), 0);
  await fill(owner, 'Phản hồi', 'Owner follow up');
  await owner.getByRole('button', { name: 'Gửi phản hồi', exact: true }).click();
  await owner.getByText('Owner follow up', { exact: true }).waitFor();
  await nav(agency, 'Ticket hỗ trợ');
  await agency
    .getByRole('row')
    .filter({ hasText: 'Usage question ' + run })
    .getByRole('button', { name: 'Xem', exact: true })
    .click();
  await agency.getByRole('button', { name: 'Tiếp nhận', exact: true }).click();
  await agency.getByRole('button', { name: 'Hoàn thành', exact: true }).waitFor();
  await fill(agency, 'Phản hồi', 'Agency investigates');
  await agency.getByRole('button', { name: 'Gửi phản hồi', exact: true }).click();
  await agency.getByText('Agency investigates', { exact: true }).waitFor();
  await agency.getByRole('button', { name: 'Chuyển sang quản trị viên', exact: true }).click();
  await agency.getByRole('button', { name: 'Gửi phản hồi', exact: true }).waitFor({ state: 'detached' });
  console.log('Owner sends ticket and reply; Agency accepts, replies and hands off');
  await nav(admin, 'Ticket hỗ trợ');
  await admin
    .getByRole('row')
    .filter({ hasText: 'Usage question ' + run })
    .getByRole('button', { name: 'Xem', exact: true })
    .click();
  await admin.getByText('Agency investigates', { exact: true }).waitFor();
  await fill(admin, 'Phản hồi', 'Technical fix');
  await admin.getByRole('button', { name: 'Gửi phản hồi', exact: true }).click();
  await admin.getByText('Technical fix', { exact: true }).waitFor();
  await admin.getByRole('button', { name: 'Hoàn thành', exact: true }).click();
  await admin.getByText('Đã hoàn thành', { exact: true }).waitFor();
  assert.equal(await admin.getByRole('button', { name: 'Chuyển sang đối tác hỗ trợ', exact: true }).count(), 0);
  await admin.screenshot({
    path: new URL('admin-ticket-completed.png', output).pathname,
    fullPage: true,
  });
  await owner.getByText('Technical fix', { exact: true }).waitFor({ timeout: 25000 });
  await owner.getByText('Đã hoàn thành', { exact: true }).waitFor();
  for (const width of [1366, 1024]) {
    await owner.setViewportSize({ width, height: 900 });
    const overflow = await owner.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `overflow at ${width}`);
  }
  console.log('Admin completes; Owner sees updated history and status');
  await owner.getByRole('button', { name: 'Chọn không gian console' }).click();
  await owner.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  await fill(owner, 'Mật khẩu hiện tại', password);
  await fill(owner, 'Mật khẩu mới', password + '-changed');
  await owner.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click();
  await owner.getByRole('button', { name: 'Tiếp tục', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  await writeFile(
    new URL('verification.json', output),
    JSON.stringify(
      {
        run,
        result: 'passed',
        errors,
        flows: [
          'agency creation',
          'new Owner onboarding',
          'existing Owner reuse',
          'shared Support thread',
          'handler handoff',
          'completion',
          'password change',
          'laptop layout',
        ],
      },
      null,
      2,
    ),
  );
  console.log('Console integration passed');
} catch (error) {
  for (const [i, context] of contexts.entries()) {
    const page = context.pages()[0];
    if (page) {
      await page.screenshot({
        path: new URL(`failure-${i}.png`, output).pathname,
        fullPage: true,
      });
      console.log(`Page ${i}:`, await page.locator('body').innerText());
    }
  }
  throw error;
} finally {
  await Promise.all(contexts.map((c) => c.close()));
  await browser.close();
}
