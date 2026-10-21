import { beforeAll, describe, expect, it } from 'vitest';
import path from 'node:path';
import { ESLint, Linter } from 'eslint';
import boundaries, { checkImport, uiEntrypoints } from './boundaries.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const check = (file, source) => checkImport(path.join(root, file), source);

describe('FSD boundaries', () => {
  it.each([
    ['app/console/pages/landing-page/[[...path]].tsx', '@/pages/landing'],
    ['app/console/src/widgets/landing-hero/index.ts', '@/widgets/pricing'],
    ['app/console/src/pages/landing-landing/index.ts', '@/app/config'],
    ['app/console/src/pages/landing-landing/index.ts', '@/widgets/landing-hero/hero'],
    ['app/console/src/pages/landing-landing/index.ts', '@repo/pwa/src/app'],
    ['app/console/src/pages/home/index.ts', '@repo/pwa/src/pages/landing'],
    ['app/console/src/components/old.tsx', 'react'],
    ['app/console/src/widgets/landing-hero/index.ts', 'tamagui'],
    ['app/pwa/src/pages/services/index.ts', '@/app/providers'],
    ['app/pwa/src/widgets/services/index.ts', '@/widgets/chat'],
    ['app/pwa/src/pages/services/index.ts', '@repo/mobile/src/pages/home'],
    ['app/pwa/src/pages/services/index.ts', 'tamagui'],
    ['app/pwa/app/page.tsx', '@/pages/services'],
    ['app/pwa/pages/index.tsx', '@/app/bootstrap'],
    ['packages/shared/api/client.ts', '@repo/entities/user'],
    ['packages/entities/user/index.ts', '@repo/features/sign-in'],
    ['packages/features/sign-in/index.ts', '../../../app/mobile/src/pages/home'],
    ['packages/features/sign-in/model/store.ts', '@repo/features/other'],
    ['packages/entities/user/index.ts', '../room'],
    ['app/mobile/src/pages/home/index.ts', '@repo/features/sign-in/model/store'],
    ['app/mobile/src/pages/home/index.ts', '../../../../../packages/entities/user/model/store'],
    ['packages/features/sign-in/index.ts', 'expo-camera'],
    ['packages/shared/api/client.ts', 'tamagui'],
    ['packages/shared/lib/native.ts', 'react-native'],
    ['packages/shared/ui/index.ts', 'react-native'],
    ['packages/shared/api/client.ts', '@repo/shared/ui'],
    ['packages/shared/api/client.ts', '../../ui/src/assets'],
    ['packages/features/sign-in/index.ts', '../../ui/src/assets'],
    ['app/mobile/src/pages/home/index.ts', '@di/ui/src/assets'],
    ['packages/ui/src/assets/index.ts', '@repo/entities/session'],
    ['packages/ui/src/assets/index.ts', '@repo/shared/api'],
    ['packages/ui/src/assets/index.ts', '../../../../app/extension/src/app/providers'],
    ['packages/entities/user/model/store.ts', '@repo/shared/ui'],
    ['packages/entities/user/model/store.ts', '../../../shared/ui'],
    ['app/mobile/src/shared/platform/index.ts', '../../pages/home'],
    ['app/mobile/src/pages/home/index.ts', '../../../../extension/src/pages/home'],
    ['app/mobile/src/pages/home/index.ts', '@/app/providers'],
    ['app/mobile/src/pages/home/index.ts', '@/pages/other'],
    ['app/mobile/src/pages/home/index.ts', '@/widgets/room-board/ui/board'],
    ['app/mobile/src/widgets/room-board/index.ts', '@/widgets/other'],
    ['app/mobile/src/widgets/room-board/index.ts', '@/pages/home'],
    ['app/extension/src/pages/home/index.ts', '~/app/providers'],
    ['app/extension/src/pages/home/index.ts', '@@/src/app/providers'],
    ['app/extension/src/pages/home/index.ts', '~~/src/app/providers'],
    ['app/mobile/src/pages/home/index.ts', '@repo/extension/src/pages/home'],
    ['app/mobile/src/pages/home/index.ts', '../../../../../packages/ui/src/components/button'],
    ['app/mobile/src/pages/home/index.ts', '@di/ui/src/components/button'],
    ['app/mobile/src/pages/home/index.ts', 'tamagui'],
    ['app/extension/src/app/providers/index.ts', '@tamagui/core'],
    ['app/mobile/src/components/button.tsx', 'react'],
    ['app/mobile/src/pages/home/index.ts', '../../../app/index'],
    ['packages/features/sign-in/index.ts', 'react-dom/client'],
    ['packages/entities/user/index.ts', 'next/navigation'],
    ['packages/features/voice/index.ts', 'livekit-client'],
    ['tooling/verification/probe.ts', '../../packages/features/sign-in/model/store'],
    ['tooling/verification/probe.ts', '../../packages/ui/src/components/button'],
    ['packages/entities/user/index.ts', '@di/ui'],
    ['packages/shared/api/index.ts', '../../ui'],
    ['packages/ui/src/index.ts', '@repo/entities/user'],
    ['packages/ui/src/index.ts', '@repo/shared/api'],
    ['packages/ui/src/index.ts', '../../../app/mobile/src/app/providers'],
    ['app/mobile/app/index.tsx', '@/widgets/room-board'],
    ['app/mobile/app/index.tsx', '@repo/features/sign-in'],
    ['app/mobile/app/index.tsx', '@/app/providers'],
    ['app/mobile/app/_layout.tsx', '@/pages/home'],
    ['app/extension/entrypoints/popup/main.tsx', '@/pages/home'],
    ['app/extension/entrypoints/background.ts', '@/shared/platform'],
    ['app/extension/entrypoints/popup/main.tsx', '@/app/bootstrap/mount'],
  ])('rejects %s importing %s', (file, source) => {
    expect(check(file, source)).toBeTruthy();
  });
  it.each([
    ['app/pwa/app/page.tsx', '@/app/bootstrap'],
    ['app/pwa/app/layout.tsx', '@/app/providers'],
    ['app/pwa/src/pages/services/index.ts', '@di/ui'],
    ['app/pwa/src/app/bootstrap/index.ts', '@/pages/services'],
    ['packages/features/sign-in/index.ts', '@repo/entities/user'],
    ['packages/entities/user/model/store.ts', './types'],
    ['app/mobile/src/pages/home/index.ts', '@di/ui'],
    ['app/mobile/src/widgets/attachment-image/index.ts', '@di/ui/image-viewer.native'],
    ['app/mobile/src/pages/tasks/index.ts', '@di/ui/video-attachment.native'],
    ['app/extension/src/pages/task-detail/ui/task-attachments.tsx', '@di/ui/media-viewer.web'],
    ['app/pwa/src/widgets/guest-requests/request-chat.tsx', '@di/ui/message-composer.web'],
    ['app/pwa/src/pages/guest-entry/guest-entry-page.tsx', '@di/ui/camera-preview.web'],
    ['app/extension/src/pages/group-arrival/ui/group-arrival-page.tsx', '@di/ui/reception-arrival.web'],
    ['app/extension/src/pages/settings/ui/display-preferences-page.tsx', '@di/ui/option-dialog.web'],
    ['app/extension/src/pages/dispatch/ui/dispatch-page.tsx', '@di/ui/card-actions-menu.web'],
    ['packages/shared/api/index.ts', '../schemas'],
    ['app/mobile/src/pages/home/index.ts', '@/widgets/room-board'],
    ['app/mobile/src/pages/home/index.ts', '@/pages/home/model/types'],
    ['app/mobile/src/app/bootstrap/index.ts', '@/app/providers/app-providers'],
    ['app/mobile/src/shared/platform/index.ts', './files'],
    ['app/mobile/app/index.tsx', '@/pages/technical'],
    ['app/mobile/app/(tabs)/index.tsx', '@/pages/technical'],
    ['app/mobile/app/_layout.tsx', '@/app/bootstrap'],
    ['app/extension/entrypoints/popup/main.tsx', '@/app/bootstrap'],
    ['app/extension/entrypoints/popup/main.tsx', '~/app/bootstrap'],
    ['app/extension/src/pages/home/index.ts', '~/widgets/room-board'],
    ['app/extension/src/pages/home/index.ts', '@@/src/widgets/room-board'],
    ['app/extension/src/pages/home/index.ts', '~~/src/widgets/room-board'],
    ['app/extension/wxt.config.ts', './src/app/config/host-permissions'],
    ['tooling/verification/probe.ts', '../../packages/features/sign-in/index'],
    ['tooling/verification/probe.ts', '../../packages/ui/src/index'],
    ['tooling/verification/probe.ts', '../../packages/ui/src/components/option-dialog.web'],
    ['tooling/verification/probe.ts', '../../app/extension/src/app/providers/runtime'],
    ['app/extension/wxt.config.ts', '../../tooling/build/pms-playwright-runtime.mjs'],
    ['app/mobile/metro.config.cjs', '@di/ui/config'],
    ['packages/ui/src/components/button.native.tsx', 'tamagui'],
    ['packages/ui/src/index.ts', './components/button'],
    ['packages/ui/src/index.ts', './assets/index'],
    ['packages/ui/src/assets/index.ts', './brand/logo'],
    ['packages/ui/src/components/button.web.tsx', '../config'],
  ])('allows %s importing %s', (file, source) => {
    expect(check(file, source)).toBeNull();
  });

  it('takes the public @di/ui subpaths from the package exports', () => {
    expect([...uiEntrypoints]).toEqual(
      expect.arrayContaining(['config', 'assets', 'desktop.web', 'option-dialog.native']),
    );
    for (const entry of uiEntrypoints) {
      expect(check('app/extension/src/pages/home/index.ts', `@di/ui/${entry}`)).toBeNull();
    }
  });

  it.each(['@di/ui/bpmn-map', '@di/ui/button', '@di/ui/components'])(
    'rejects the non-exported subpath %s',
    (source) => {
      expect(check('app/extension/src/pages/home/index.ts', source)).toBeTruthy();
    },
  );
});

// Exercise the actual ESLint visitor, including re-exports and lazy imports.
describe('ESLint integration', () => {
  it.each([
    "import { User } from '@repo/entities/user';",
    "export { User } from '@repo/entities/user';",
    "export * from '@repo/entities/user';",
    "import('@repo/entities/user');",
    "require('@repo/entities/user');",
  ])('rejects upward dependencies in %s', (code) => {
    const messages = new Linter().verify(
      code,
      [
        {
          plugins: { architecture: { rules: { boundaries } } },
          rules: { 'architecture/boundaries': 'error' },
        },
      ],
      { filename: path.join(root, 'packages/shared/api/example.js') },
    );
    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe('architecture/boundaries');
  });
});

// Use the real workspace configuration and TypeScript parser without writing fixtures.
describe('workspace ESLint regression checks', () => {
  const eslint = new ESLint({ cwd: root });

  // Load workspace plugins and the TypeScript parser outside individual test budgets.
  beforeAll(async () => {
    await eslint.lintText('export const probe = 1;', { filePath: path.join(root, 'packages/shared/api/probe.ts') });
  }, 30_000);
  async function lint(code, file = 'packages/shared/api/probe.ts') {
    const [result] = await eslint.lintText(code, { filePath: path.join(root, file) });
    return result.messages;
  }

  it.each([
    ['packages/shared/api/probe.ts', '@repo/features/sign-in'],
    ['packages/features/sign-in/model/probe.ts', '@repo/entities/session/model/types'],
    ['packages/entities/session/model/probe.ts', '@repo/entities/access'],
    ['app/mobile/src/widgets/room-board/probe.ts', '@/pages/home'],
    ['app/console/src/widgets/console-shell/probe.ts', '@/pages/provider-clients'],
    ['packages/features/sign-in/model/probe.ts', '@di/ui'],
  ])('rejects type-expression imports from %s to %s', async (file, source) => {
    const messages = await lint(`export type Probe = import('${source}').Session;`, file);
    expect(messages.map((message) => message.ruleId)).toEqual(['architecture/boundaries']);
  });

  it.each([
    "import { Probe } from '@/pages/home'; void Probe;",
    "export { Probe } from '@/pages/home';",
    "export * from '@/pages/home';",
    "import('@/pages/home');",
    "export type Probe = import('@/pages/home').Probe;",
  ])('checks app aliases in every import syntax: %s', async (code) => {
    const messages = await lint(code, 'app/mobile/src/widgets/room-board/probe.ts');
    expect(messages.map((message) => message.ruleId)).toEqual(['architecture/boundaries']);
  });

  it('checks aliased CommonJS imports in the rule visitor', () => {
    const messages = new Linter().verify(
      "require('@/pages/home');",
      [
        {
          plugins: { architecture: { rules: { boundaries } } },
          rules: { 'architecture/boundaries': 'error' },
        },
      ],
      { filename: path.join(root, 'app/mobile/src/widgets/room-board/probe.js') },
    );
    expect(messages.map((message) => message.ruleId)).toEqual(['architecture/boundaries']);
  });

  it.each([
    ['packages/features/sign-in/model/probe.ts', '@repo/entities/session'],
    ['packages/entities/session/model/probe.ts', './types'],
  ])('allows public and owner-local type imports from %s to %s', async (file, source) => {
    expect(await lint(`export type Probe = import('${source}').Session;`, file)).toEqual([]);
  });

  it.each([
    'chrome',
    'browser',
    'window',
    'document',
    'location',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'navigator',
    'Notification',
  ])('rejects direct, globalThis and computed access to %s', async (name) => {
    for (const expression of [name, `globalThis.${name}`, `globalThis['${name}']`]) {
      const messages = await lint(`export const probe = ${expression};`);
      expect(messages.map((message) => message.ruleId)).toContain('no-restricted-globals');
    }
  });

  it.each([
    'process.env',
    "process['env']",
    'import.meta.env',
    "import.meta['env']",
    'globalThis.process.env',
    "globalThis['process']['env']",
  ])('rejects environment access through %s', async (expression) => {
    for (const file of [
      'packages/shared/api/probe.ts',
      'packages/shared/lib/probe.ts',
      'packages/entities/task/model/probe.ts',
      'packages/features/manage-task/model/probe.ts',
    ]) {
      const messages = await lint(`export const probe = ${expression};`, file);
      expect(messages.map((message) => message.ruleId)).toEqual(['no-restricted-syntax']);
    }
  });

  it('allows platform-neutral globals and application-owned platform access', async () => {
    expect(await lint('export const probe = [globalThis.fetch, globalThis.URL];')).toEqual([]);
    expect(
      await lint('export const probe = globalThis.localStorage;', 'app/extension/src/shared/platform/storage/probe.ts'),
    ).toEqual([]);
    expect(
      await lint('export const probe = process.env.EXPO_PUBLIC_API_BASE_URL;', 'app/mobile/src/app/bootstrap/probe.ts'),
    ).toEqual([]);
  });
});

describe('Console public Pages Router entrypoint', () => {
  it('delegates to App and allows widget public APIs from pages', () => {
    expect(check('app/console/pages/landing-page/[[...path]].tsx', '@/app/landing')).toBeNull();
    expect(check('app/console/src/pages/landing-landing/index.ts', '@/widgets/landing-hero')).toBeNull();
    expect(check('app/console/src/widgets/landing-hero/index.ts', '@di/ui/marketing.web')).toBeNull();
  });
});
