import type { Message } from '../i18n';

/**
 * What every screen shows in place of a guest's name and personal data once they are deleted, by retention after
 * checkout or at the guest's own request. A name the viewer may not read is a different case and says so differently.
 */
export const erasedPersonLabel: Message = { key: 'Đã xóa' };

/**
 * The two-letter avatar of a person: the initials of the last two words, as Vietnamese names read ("Nguyễn Thị Ánh"
 * → "TÁ"). NFC keeps an accented initial one letter, so a name stored decomposed never loses its accent.
 */
export function personInitials(name: string, locale = 'vi-VN'): string {
  return name
    .normalize('NFC')
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => Array.from(part)[0] ?? '')
    .join('')
    .toLocaleUpperCase(locale);
}
