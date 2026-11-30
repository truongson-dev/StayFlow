import type { Page } from 'playwright';

export function startConsoleHost(): Promise<{ origin: string; stop: () => Promise<void> }>;
export function rememberConsoleSession(page: Page, origin: string, session: unknown): Promise<void>;
