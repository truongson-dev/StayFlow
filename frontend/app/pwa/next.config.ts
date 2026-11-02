import type { NextConfig } from 'next';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const wechatDirectory = path.dirname(require.resolve('qr-decode-wechat'));
const wechatAsset = readdirSync(wechatDirectory).find((name) => /^wasm-.*\.js$/.test(name));
if (!wechatAsset) throw new Error('Pinned WeChat assets missing');
import { pwaBackendOrigin } from './src/app/config/server';

const backendOrigin = pwaBackendOrigin(process.env.PWA_API_BASE_URL);
// The release version the package already carries; baked in so every API request can name the build that sent it.
const appVersion = (
  JSON.parse(readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }
).version;

const nextConfig: NextConfig = {
  output: 'standalone',
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
  outputFileTracingRoot: path.resolve(import.meta.dirname, '../..'),
  // Match Spring multipart request limit (251MB); default Next proxy truncates at 10MB.
  experimental: { proxyClientMaxBodySize: '251mb' },
  transpilePackages: ['@di/ui', '@repo/shared', '@repo/entities', '@repo/features', '@tamagui/lucide-icons-2'],
  webpack(config, { webpack }) {
    config.resolve.alias = {
      ...config.resolve.alias,
      'react-native$': 'react-native-web',
      'wechat-qr-assets': path.join(wechatDirectory, wechatAsset),
    };
    // The upstream universal bundle contains unreachable Node-only branches.
    config.plugins.push(
      new webpack.NormalModuleReplacementPlugin(/^node:(fs|path)$/, (resource: { request: string }) => {
        resource.request = resource.request.slice(5);
      }),
    );
    config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false };
    config.resolve.extensions = ['.web.tsx', '.web.ts', '.web.js', ...config.resolve.extensions];
    // Existing @di/ui font assets use the public Vite-compatible ?url convention.
    config.module.rules.push({ test: /\.svg$/, resourceQuery: /raw/, type: 'asset/source' });
    config.module.rules.push({ test: /\.(ttf|woff2?|svg)$/, resourceQuery: /url/, type: 'asset/resource' });
    return config;
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${backendOrigin}/api/:path*`, basePath: false }];
  },
  async headers() {
    return [
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      { source: '/:path*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ];
  },
};
export default nextConfig;
