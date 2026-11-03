import type { NextConfig } from 'next';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
// Bake once per build; runtime environment cannot accidentally change the client identity.
const clientBuild = (process.env.NEXT_PUBLIC_CLIENT_BUILD ||= randomUUID());
// The release version the package already carries; baked in so every API request can name the build that sent it.
const appVersion = (
  JSON.parse(readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }
).version;
const config: NextConfig = {
  output: 'standalone',
  env: { NEXT_PUBLIC_CLIENT_BUILD: clientBuild, NEXT_PUBLIC_APP_VERSION: appVersion },
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
  devIndicators: false,
  // Dev-only: hosts allowed to load HMR/dev chunks (e.g. the Tailnet IP). Ignored in production builds.
  allowedDevOrigins: (process.env.CONSOLE_DEV_ORIGINS ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean),
  outputFileTracingRoot: path.resolve(import.meta.dirname, '../..'),
  transpilePackages: ['@repo/shared', '@repo/entities', '@repo/features', '@di/ui', '@tamagui/lucide-icons-2'],
  async headers() {
    return [
      {
        source: '/landing-page/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "default-src 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://www.youtube-nocookie.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
          },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
      { source: '/landing-page/download/:path+', headers: [{ key: 'Content-Disposition', value: 'attachment' }] },
    ];
  },
  async rewrites() {
    const origin = process.env.CONSOLE_API_BASE_URL;
    if (!origin) return [];
    const url = new URL(origin);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw new Error('CONSOLE_API_BASE_URL must be an HTTP(S) origin');
    return [{ source: '/api/:path*', destination: `${url.origin}/api/:path*`, basePath: false }];
  },
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      'react-native$': 'react-native-web',
    };
    config.resolve.extensions = ['.web.tsx', '.web.ts', '.web.js', ...config.resolve.extensions];
    config.module.rules.push({
      test: /\.svg$/,
      resourceQuery: /raw/,
      type: 'asset/source',
    });
    config.module.rules.push({
      test: /\.(ttf|woff2?|svg)$/,
      resourceQuery: /url/,
      type: 'asset/resource',
    });
    return config;
  },
};
export default config;
