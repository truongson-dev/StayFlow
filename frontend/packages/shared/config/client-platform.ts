import { z } from 'zod';

/** The client application a request or release belongs to. */
export const clientPlatformSchema = z.enum(['ANDROID', 'IOS', 'EXTENSION', 'CONSOLE']);
export type ClientPlatform = z.infer<typeof clientPlatformSchema>;
