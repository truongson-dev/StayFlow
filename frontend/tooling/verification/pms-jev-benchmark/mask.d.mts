export type PiiKind = 'secret' | 'name' | 'email' | 'phone' | 'card' | 'id' | 'passport';
export type Pseudonym = { value: string; kind: PiiKind };
export type Masker = {
  mask<T>(value: T): T;
  pseudonyms(): Pseudonym[];
  leaksOriginal(serialized: string): boolean;
};
export function createMasker(input: { key: string; secrets?: string[]; names?: string[] }): Masker;
export function scanPii(
  serialized: string,
  pseudonyms: Pseudonym[],
): { found: Partial<Record<PiiKind, number>>; unregistered: Partial<Record<PiiKind, number>> };
