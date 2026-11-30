export type AppearanceTheme = 'light' | 'dark';
const key = 'stayflow:appearance';
const listeners = new Set<() => void>();
export function getAppearanceTheme(): AppearanceTheme {
  try {
    return localStorage.getItem(key) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}
export function setAppearanceTheme(theme: AppearanceTheme) {
  localStorage.setItem(key, theme);
  for (const listener of listeners) listener();
}
export function subscribeAppearanceTheme(listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener();
  };
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
  };
}
