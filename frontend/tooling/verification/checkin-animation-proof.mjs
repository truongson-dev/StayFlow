import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { assertPwaFitsViewport } from './pwa-browser-controls.mjs';

const motionParts = {
  dates: '.stayflow-step-flip',
  purpose: '.stayflow-step-case',
  room: '.stayflow-step-door',
  channel: '.stayflow-step-phone',
  introduction: '.stayflow-step-introduce,.stayflow-step-profile,.stayflow-step-wave',
  party: '.stayflow-step-join-left,.stayflow-step-join-right',
  'payment-shared-all': '.stayflow-pay-collect-0,.stayflow-pay-collect-1,.stayflow-pay-collect-2',
  'payment-separate': '.stayflow-pay-local-bill,.stayflow-pay-money-room',
  'payment-shared-stay': '.stayflow-pay-collect-0,.stayflow-pay-service',
};

/** Exercises rendered art within the existing real onboarding journey, rather than a duplicate app harness. */
export async function verifyCheckinAnimation(page, { scene, step, action, directory, capture, fit }) {
  const selector = `[data-checkin-illustration="${scene}"] svg[data-checkin-scene="${scene}"]`;
  const svg = page.locator(selector);
  await svg.waitFor();
  await svg.evaluate(async (node) => {
    const panel = node.closest('.checkin-panel');
    await Promise.all((panel?.getAnimations() ?? []).map((animation) => animation.finished.catch(() => undefined)));
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await svg.count(), 1, 'one visible hero represents this decision');
  assert.equal(await svg.locator('..').getAttribute('data-checkin-step'), String(step));
  const parts = svg.locator(motionParts[scene]);
  assert.ok(await parts.count(), 'the scene has an actionable moving object');
  const actionButton = page.getByRole('button', { name: action, exact: true });
  const beforeBounds = { svg: await svg.boundingBox(), action: await actionButton.boundingBox() };
  const first = await parts.evaluateAll((nodes) => nodes.map((node) => globalThis.getComputedStyle(node).transform));
  const timings = await svg.evaluate((node) =>
    node.getAnimations({ subtree: true }).map((animation) => ({
      name: animation.animationName,
      duration: animation.effect.getComputedTiming().duration,
      iterations: animation.effect.getComputedTiming().iterations,
    })),
  );
  assert.ok(timings.length > 0, 'normal motion starts actual artwork animations');
  assert.ok(
    timings.every((timing) => timing.iterations === 1 && Number(timing.duration) <= 5000),
    'art performs one bounded action',
  );
  await page.waitForFunction(
    (selector) => {
      const node = globalThis.document.querySelector(selector);
      return node && node.getAnimations({ subtree: true }).some((animation) => Number(animation.currentTime) >= 1200);
    },
    selector,
    { timeout: 3000 },
  );
  const moving = await parts.evaluateAll((nodes) => nodes.map((node) => globalThis.getComputedStyle(node).transform));
  assert.notDeepEqual(moving, first, 'meaningful object transform changes during play');
  const duringBounds = { svg: await svg.boundingBox(), action: await actionButton.boundingBox() };
  if (capture)
    await page.screenshot({
      animations: 'allow',
      path: resolve(directory, `animation-${step}-${scene}-moving-390.png`),
    });
  await page.waitForFunction(
    (selector) => {
      const node = globalThis.document.querySelector(selector);
      return node && node.getAnimations({ subtree: true }).every((animation) => animation.playState !== 'running');
    },
    selector,
    { timeout: 6500 },
  );
  const settled = await parts.evaluateAll((nodes) => nodes.map((node) => globalThis.getComputedStyle(node).transform));
  await page.waitForTimeout(200);
  assert.deepEqual(
    await parts.evaluateAll((nodes) => nodes.map((node) => globalThis.getComputedStyle(node).transform)),
    settled,
    'the illustration stays still after its action',
  );

  const afterBounds = { svg: await svg.boundingBox(), action: await actionButton.boundingBox() };
  for (const stage of [duringBounds, afterBounds])
    for (const item of ['svg', 'action'])
      for (const metric of ['x', 'y', 'width', 'height'])
        assert.ok(
          Math.abs(stage[item][metric] - beforeBounds[item][metric]) < 1,
          'artwork motion does not shift the form or primary action',
        );
  const layouts = [];
  for (const variant of [
    { width: 390, height: 844, scheme: 'light' },
    { width: 320, height: 568, scheme: 'light' },
    { width: 320, height: 568, scheme: 'dark' },
  ]) {
    await page.setViewportSize({ width: variant.width, height: variant.height });
    await page.emulateMedia({ colorScheme: variant.scheme, reducedMotion: 'reduce' });
    await page.waitForFunction((selector) => {
      const node = globalThis.document.querySelector(selector);
      return node && node.getAnimations({ subtree: true }).length === 0;
    }, selector);
    const staticFrame = await parts.evaluateAll((nodes) =>
      nodes.map((node) => globalThis.getComputedStyle(node).transform),
    );
    await page.waitForTimeout(120);
    assert.deepEqual(
      await parts.evaluateAll((nodes) => nodes.map((node) => globalThis.getComputedStyle(node).transform)),
      staticFrame,
      'reduced motion is a static instructional frame',
    );
    assert.equal(
      await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
      true,
      'no horizontal overflow',
    );
    const field =
      scene === 'dates'
        ? page.getByRole('button', { name: 'Nhận phòng', exact: true })
        : scene === 'purpose'
          ? page.getByRole('combobox', { name: 'Mục đích lưu trú', exact: true })
          : scene === 'room'
            ? page.getByRole('combobox', { name: 'Chọn hạng phòng', exact: true })
            : scene === 'channel'
              ? page.getByRole('combobox', { name: 'Bạn đặt phòng qua đâu?', exact: true })
              : null;
    const back = page.getByRole('button', { name: 'Quay lại', exact: true });
    const title = page.getByRole('heading', { level: 1 });
    const backBounds = await back.boundingBox();
    const titleBounds = await title.boundingBox();
    assert.ok(
      backBounds &&
        titleBounds &&
        Math.abs(backBounds.y + backBounds.height / 2 - titleBounds.y - titleBounds.height / 2) < 3,
      'back control and screen title share the same horizontal row',
    );
    const cta = page.getByRole('button', { name: action, exact: true });
    if (field) {
      const fieldBounds = await field.boundingBox();
      const actionBounds = await cta.boundingBox();
      assert.ok(
        fieldBounds && actionBounds && fieldBounds.y >= 0 && fieldBounds.y + fieldBounds.height <= actionBounds.y + 1,
        'the decision field is initially visible above the footer action',
      );
      assert.equal(
        await field.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(globalThis.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
        true,
        'the initial decision field receives a tap without scrolling',
      );
    }
    await assertPwaFitsViewport(page, fit);
    if (scene === 'dates') {
      const day = page.locator('button[aria-current="date"]');
      const shape = await day.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return {
          width: box.width,
          height: box.height,
          radius: parseFloat(globalThis.getComputedStyle(node).borderRadius),
        };
      });
      assert.ok(
        Math.abs(shape.width - shape.height) < 1 && shape.radius >= shape.width / 2,
        'calendar day controls are circular',
      );
    }
    const bounds = await cta.boundingBox();
    assert.ok(
      bounds &&
        bounds.x >= -1 &&
        bounds.y >= -1 &&
        bounds.x + bounds.width <= variant.width + 1 &&
        bounds.y + bounds.height <= variant.height + 1,
      'the primary action stays in the viewport',
    );
    const tabbar = await page.getByRole('tablist', { name: 'Điều hướng khai báo', exact: true }).boundingBox();
    assert.ok(
      tabbar && bounds.y + bounds.height <= tabbar.y + 1,
      'the primary action is not covered by destination navigation',
    );
    if (!(await cta.isDisabled()))
      assert.equal(
        await cta.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(globalThis.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
        true,
        'the action can receive a tap at its center',
      );
    if (scene === 'introduction') {
      const manual = page.getByRole('button', { name: 'Nhập tay / dùng hộ chiếu', exact: true });
      const handle = await manual.elementHandle();
      assert.equal(
        await cta.evaluate(
          (node, manual) =>
            node.parentElement.parentElement === manual.parentElement && !node.closest('.checkin-panel'),
          handle,
        ),
        true,
        'scan and manual entry share the same footer outside scroll content',
      );
      const manualBounds = await manual.boundingBox();
      assert.ok(
        manualBounds &&
          manualBounds.y >= bounds.y + bounds.height - 1 &&
          manualBounds.y + manualBounds.height <= tabbar.y + 1,
        'both input choices stay visible above navigation',
      );
      assert.equal(
        await manual.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(globalThis.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
        true,
        'manual entry receives an initial tap without scrolling',
      );
    }
    if (capture)
      await page.screenshot({
        animations: 'disabled',
        path: resolve(directory, `animation-${step}-${scene}-${variant.scheme}-${variant.width}.png`),
      });
    layouts.push({ ...variant, static: true, ctaVisible: true, noCollision: true, noOverflow: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  return {
    scene,
    step,
    first,
    moving,
    settled,
    timings,
    bounds: { before: beforeBounds, during: duringBounds, after: afterBounds },
    layouts,
  };
}
