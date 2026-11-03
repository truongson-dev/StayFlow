/** A panel's saved open state or width, kept in this browser. Unavailable storage reads as nothing saved and drops writes. */
export function readPanelPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writePanelPreference(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* The choice only lasts for this visit. */
  }
}
