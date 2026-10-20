import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const apps = ['console', 'extension', 'mobile', 'pwa'];

describe('resolved Turbo app environment', () => {
  for (const command of ['build', 'typecheck']) {
    it(`inherits ${command} inputs and dependencies when disabling app caches`, () => {
      const result = spawnSync('pnpm', ['exec', 'turbo', 'run', command, '--dry=json'], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, TURBO_TELEMETRY_DISABLED: '1' },
      });
      expect(result.status, result.stderr).toBe(0);
      const plan = JSON.parse(result.stdout);
      const selected = command === 'build' ? apps : ['console', 'extension', 'pwa'];
      for (const app of selected) {
        const task = plan.tasks.find((entry) => entry.taskId === `@repo/${app}#${command}`);
        expect(task, app).toBeDefined();
        const definition = task.resolvedTaskDefinition;
        expect(definition.cache, app).toBe(false);
        expect(definition.dependsOn, app).toContain(`^${command}`);
        expect(definition.passThroughEnv, app).toContain(command === 'build' ? 'DIROOM_BUILD_ENV' : 'DIROOM_DEV_ENV');
        expect(definition.env, app).toContain('WXT_API_BASE_URL');
        expect(definition.env, app).toContain('WXT_CONSOLE_URL');
        if (command === 'build') expect(definition.env, app).toContain('EXPO_PUBLIC_CONSOLE_URL');
        if (command === 'build') {
          expect(definition.passThroughEnv, app).toContain('DIROOM_PRODUCTION_ENV_HOST');
          expect(definition.passThroughEnv, app).toContain('SSH_AUTH_SOCK');
          expect(definition.outputs, app).toContain('.next/**');
        }
      }
    }, 30000);
  }
});
