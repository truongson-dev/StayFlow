/**
 * R5-22: the one avatar text of the desk (header and profile): the initials of the last two words of a person's name,
 * where a Vietnamese name keeps the given name ("Trần Mai Dung" → "MD"). Without a name, the email's first two
 * letters stand in; with neither it is empty and the avatar shows its icon.
 */
export function personInitials(name: string | null | undefined, email?: string | null): string {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  const initials = words.length
    ? words
        .slice(-2)
        .map((word) => [...word][0])
        .join('')
    : (email?.split('@')[0]?.slice(0, 2) ?? '');
  return initials.toLocaleUpperCase('vi-VN');
}
