import { z } from 'zod';

const appConfigSchema = z.object({
  apiBaseUrl: z.url().refine((value) => /^https?:\/\//.test(value), {
    message: 'API URL must use HTTP or HTTPS',
  }),
});

export type AppConfig = z.infer<typeof appConfigSchema>;

/** Call at each app boundary; shared code never reads environment globals. */
export function createAppConfig(input: AppConfig): AppConfig {
  return appConfigSchema.parse(input);
}

export { clientPlatformSchema } from './client-platform';
export type { ClientPlatform } from './client-platform';
export { officialStoreUrls } from './store-urls';
