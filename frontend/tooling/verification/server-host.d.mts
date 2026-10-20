import type { ChildProcess, SpawnOptions } from 'node:child_process';

export interface ServerHost {
  child: ChildProcess;
  completion: Promise<void>;
  stop(): Promise<void>;
  failure(message: string): Error;
  readonly output: string;
  readonly stopped: boolean;
}
export interface ListeningHost extends ServerHost {
  origin: string;
  port: number;
}
export function spawnHost(
  command: string,
  args: string[],
  options?: SpawnOptions & { onOutput?: (output: string) => void },
): ServerHost;
export function startServerHost(
  command: string,
  args: string[],
  options?: SpawnOptions & { timeoutMs?: number; readyPath?: string },
): Promise<ListeningHost>;
export function startNextHost(
  app: string,
  options?: { development?: boolean; port?: number; env?: NodeJS.ProcessEnv; timeoutMs?: number; readyPath?: string },
): Promise<ListeningHost>;
