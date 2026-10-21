import type { Message } from '@repo/shared/i18n';

const isMessage = (value: unknown): value is Message =>
  typeof value === 'object' && value !== null && typeof (value as Message).key === 'string';

/**
 * Vietnamese source copy with its values filled in, for logs and untranslated fallbacks.
 * A value may itself be a `Message` (a nested reason), which the app translates the same way.
 */
export const pmsSourceText = ({ key, values = [] }: Message): string =>
  key.replace(/\{(\d+)\}/g, (marker, index: string) => {
    if (Number(index) >= values.length) return marker;
    const value = values[Number(index)];
    return isMessage(value) ? pmsSourceText(value) : String(value ?? '');
  });

/** `detail` is receptionist-facing copy the app translates; `message` keeps the Vietnamese text for logs. */
export class PmsError extends Error {
  override readonly name: string = 'PmsError';
  constructor(
    readonly detail: Message,
    options?: ErrorOptions,
  ) {
    super(pmsSourceText(detail), options);
  }
}

/** Copy for any failure: PMS errors keep their message, other errors pass their text through untranslated. */
export const pmsErrorDetail = (error: unknown): Message =>
  error instanceof PmsError ? error.detail : { key: error instanceof Error ? error.message : String(error) };
