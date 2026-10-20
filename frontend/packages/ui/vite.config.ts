import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'preview',
  resolve: {
    alias: {
      '/@onboarding-fixture': fileURLToPath(
        new URL('../../tooling/verification/onboarding-fixture.tsx', import.meta.url),
      ),
      react: fileURLToPath(new URL('./node_modules/react', import.meta.url)),
      'react-dom': fileURLToPath(new URL('./node_modules/react-dom', import.meta.url)),
    },
    dedupe: ['react', 'react-dom'],
  },
  esbuild: { jsx: 'automatic' },
  define: {
    'process.env.TAMAGUI_TARGET': '"web"',
    'process.env.TEST_NATIVE_PLATFORM': '""',
    'process.env.TAMAGUI_DYNAMIC_COLOR_IOS': '""',
  },
  server: { host: '0.0.0.0' },
});
