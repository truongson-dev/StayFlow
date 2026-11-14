import type { FocusableControl } from '@di/ui';
export function focusFieldById(id: string, control?: FocusableControl | null): boolean {
  const element = (
    globalThis as {
      document?: {
        getElementById: (
          id: string,
        ) => { scrollIntoView?: (options: unknown) => void; focus?: (options: unknown) => void } | null;
      };
    }
  ).document?.getElementById(id);
  if (!element) return false;
  element.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  (control?.focus ? control : element).focus?.({ preventScroll: true });
  return true;
}
