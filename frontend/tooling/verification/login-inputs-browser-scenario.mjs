import assert from 'node:assert/strict';

/** Real DOM input behavior against the built extension, with only the challenge API stubbed. */
export async function verifyLoginInputs(page, directory) {
  await page.getByRole('heading', { name: 'Đăng nhập', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Nhân viên', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Chủ cơ sở', exact: true }).count(), 0);
  await page.screenshot({ path: `${directory}/login.png`, fullPage: true });
  const email = page.getByLabel('Email', { exact: true });
  const password = page.locator('#login-password');
  await email.fill('login-review@example.test');
  await email.press('ControlOrMeta+a');
  const selection = await email.evaluate((input) => ({
    start: input.selectionStart,
    end: input.selectionEnd,
    background: globalThis.getComputedStyle(input, '::selection').backgroundColor,
  }));
  assert.equal(selection.start, 0);
  assert.equal(selection.end, (await email.inputValue()).length);
  assert.notEqual(selection.background, 'rgba(0, 0, 0, 0)');
  await page.screenshot({ path: `${directory}/login-selection.png`, fullPage: true });
  await email.press('Home');
  await email.press('Shift+ArrowRight');
  assert.equal(await email.evaluate((input) => input.selectionEnd - input.selectionStart), 1);
  await email.press('Tab');
  assert.equal(await password.evaluate((input) => input === globalThis.document.activeElement), true);
  await password.fill('FixturePassword123!');
  await page.getByRole('button', { name: 'Hiện mật khẩu', exact: true }).click();
  assert.equal(await password.getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Ẩn mật khẩu', exact: true }).click();
  assert.equal(await password.getAttribute('type'), 'password');
  const request = '**/api/authentication/otp/request';
  const verify = '**/api/authentication/otp/verify';
  await page.route(request, (route) => {
    // The hotel entrance sends the email and password only; the backend resolves the role.
    assert.deepEqual(Object.keys(route.request().postDataJSON()).sort(), ['email', 'password']);
    return route.fulfill({ json: { challengeId: 'login-review-challenge' } });
  });
  try {
    await password.press('Enter');
    const code = page.getByLabel('Mã xác minh', { exact: true });
    await code.waitFor();
    assert.equal(await page.locator('input[autocomplete="one-time-code"]').count(), 1);
    await code.focus();
    await code.pressSequentially('004219');
    assert.equal(await code.inputValue(), '004219');
    await code.press('Home');
    await code.press('ArrowRight');
    await code.press('ArrowRight');
    await code.press('Shift+ArrowRight');
    await code.press('7');
    assert.equal(await code.inputValue(), '007219');
    await code.press('Backspace');
    assert.equal(await code.inputValue(), '00219');
    await code.evaluate(async (input) => {
      const data = new globalThis.DataTransfer();
      data.setData('text/plain', '00 42-19');
      input.dispatchEvent(
        new globalThis.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
      // InputOTP restores its caret in requestAnimationFrame after paste. Wait for
      // that update before Select All, otherwise the stale caret overwrites selection.
      await new Promise((done) => globalThis.requestAnimationFrame(done));
    });
    assert.equal(await code.inputValue(), '004219');
    await code.press('ControlOrMeta+a');
    await code.press('Backspace');
    assert.equal(await code.inputValue(), '');
    await code.fill('004219');
    const box = await code.boundingBox();
    assert.ok(box);
    await page.mouse.click(box.x + (box.width * 2.5) / 6, box.y + box.height / 2);
    await code.press('8');
    assert.equal(await code.inputValue(), '008219');
    await page.screenshot({ path: `${directory}/login-otp.png`, fullPage: true });
    assert.ok(Math.abs(await centerOffset(code)) <= 1, 'OTP cells are centered in their column');
    let release;
    const held = new Promise((done) => (release = done));
    await page.route(verify, async (route) => {
      await held;
      return route.fulfill({ status: 401, json: { code: 'INVALID_OTP' } });
    });
    await code.press('Enter');
    await page.locator('input[autocomplete="one-time-code"]:disabled').waitFor();
    // The submit action says the code is being verified, with its spinner, while the request is held.
    const verifying = page.getByRole('button', { name: 'Đang xác minh…', exact: true });
    await verifying.waitFor();
    assert.equal(await verifying.getAttribute('aria-busy'), 'true');
    assert.equal(await verifying.getByRole('progressbar').count(), 1);
    // Disabled styles must not reveal the editing field over the dimmed cells.
    assert.equal(await paintedOpacity(code), 0);
    await page.screenshot({ path: `${directory}/login-otp-verifying.png`, fullPage: true });
    release();
    await page.getByRole('button', { name: 'Xác minh', exact: true }).waitFor();
    assert.equal(await code.inputValue(), '008219');
    await page.getByRole('button', { name: 'Quay lại đăng nhập', exact: true }).click();
  } finally {
    await page.unroute(request);
    await page.unroute(verify);
  }
}

/** Horizontal distance between the visible code cells' center and their content column's center. */
function centerOffset(code) {
  return code.evaluate((input) => {
    let frame = input.parentElement;
    while (frame && globalThis.getComputedStyle(frame).display !== 'grid') frame = frame.parentElement;
    const column = frame?.parentElement?.parentElement;
    if (!frame || !column) return Number.NaN;
    const row = frame.querySelector('[aria-hidden="true"]')?.firstElementChild;
    if (!row?.firstElementChild || !row.lastElementChild) return Number.NaN;
    const first = row.firstElementChild.getBoundingClientRect();
    const last = row.lastElementChild.getBoundingClientRect();
    const box = column.getBoundingClientRect();
    const style = globalThis.getComputedStyle(column);
    const left = box.left + parseFloat(style.paddingLeft);
    const right = box.right - parseFloat(style.paddingRight);
    return (first.left + last.right) / 2 - (left + right) / 2;
  });
}

function paintedOpacity(code) {
  return code.evaluate((input) => {
    let opacity = 1;
    for (let node = input; node; node = node.parentElement)
      opacity *= Number(globalThis.getComputedStyle(node).opacity);
    return opacity;
  });
}
