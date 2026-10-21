import { fileURLToPath } from 'node:url';
const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
export default {
  root: path('./'),
  cacheDir: path('../../../node_modules/.vite-mobile-chat'),
  resolve: {
    alias: [
      { find: /^react-native-web$/, replacement: path('../../../node_modules/.pnpm/node_modules/react-native-web') },
      { find: /^react-native$/, replacement: path('./native-platform.tsx') },
      { find: '@di/ui/option-dialog.native', replacement: path('../mobile/native-dialog.tsx') },
      { find: '@di/ui/video-attachment.native', replacement: path('./native-media.tsx') },
      { find: '@di/ui/image-viewer.native', replacement: path('./native-media.tsx') },
      { find: '../../../widgets/voice-controls', replacement: path('../mobile/native-voice.tsx') },
      { find: /^react(\/.*)?$/, replacement: path('../../../packages/ui/node_modules/react') + '$1' },
      { find: /^react-dom(\/.*)?$/, replacement: path('../../../packages/ui/node_modules/react-dom') + '$1' },
      { find: '@di/ui', replacement: path('../../../packages/ui/src/index.ts') },
      { find: '@repo/shared', replacement: path('../../../packages/shared') },
      { find: '@repo/entities', replacement: path('../../../packages/entities') },
      { find: '@repo/features', replacement: path('../../../packages/features') },
      { find: '@tanstack/react-query', replacement: path('../../../node_modules/@tanstack/react-query') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  esbuild: { jsx: 'automatic' },
  define: {
    'process.env.TAMAGUI_TARGET': '"web"',
    'process.env.TEST_NATIVE_PLATFORM': '""',
    'process.env.TAMAGUI_DYNAMIC_COLOR_IOS': '""',
  },
  server: { host: '127.0.0.1', fs: { allow: [path('../../../')] }, watch: null },
};
