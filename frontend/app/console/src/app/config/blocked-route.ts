import type { ConsoleNavigationItem } from '@/widgets/console-shell';

const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The blocked menu item whose screen [path] belongs to, when this hotel's PMS makes that screen unavailable. */
export const blockedItemAt = (menu: readonly ConsoleNavigationItem[], path: string) =>
  menu.find((item) => item.blockedReason && within(path, item.path));

/**
 * Where the blocked-screen notice sends the person. They go back to the page they came from inside the Console,
 * unless there is none (a direct link or a reload) or it is itself blocked, which would only show the notice again;
 * then they land on [fallback], the first screen they can use.
 */
export const blockedExit = (
  previous: string | undefined,
  menu: readonly ConsoleNavigationItem[],
  fallback: string,
): { back: true } | { replace: string } =>
  previous && !blockedItemAt(menu, previous) ? { back: true } : { replace: fallback };
