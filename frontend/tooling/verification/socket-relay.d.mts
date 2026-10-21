import type { Server } from 'node:net';

export function startSocketRelay(options?: {
  port?: number;
  hostname?: string;
}): Promise<{ port: number; path: string; close(): Promise<void> }>;
export function listenExtensionFixture(server: Server, origin: string, options?: { reports?: string[] }): Promise<void>;
