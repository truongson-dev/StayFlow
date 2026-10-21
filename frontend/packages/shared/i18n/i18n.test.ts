import { describe, expect, it } from 'vitest';
import { createI18n, intlLocale, matchLocale, translate } from './index';

const i18n = () =>
  createI18n({
    app: { en: { 'Phòng {0}': 'Room {0}', Đóng: 'Close' }, ko: { 'Phòng {0}': '{0}호', Đóng: '닫기' } },
    ui: { en: { Đóng: 'Dismiss' }, ko: {} },
  });

describe('shared i18n', () => {
  it('uses Vietnamese source copy as the key and follows the active language', async () => {
    const instance = i18n();
    expect(translate(instance, 'app', 'Phòng {0}', ['101'])).toBe('Phòng 101');
    await instance.changeLanguage('en');
    expect(translate(instance, 'app', 'Phòng {0}', ['101'])).toBe('Room 101');
    await instance.changeLanguage('ko');
    expect(translate(instance, 'app', 'Phòng {0}', ['101'])).toBe('101호');
  });

  it('keeps namespaces apart and passes unknown copy through untranslated', async () => {
    const instance = i18n();
    await instance.changeLanguage('en');
    expect(translate(instance, 'ui', 'Đóng')).toBe('Dismiss');
    expect(translate(instance, 'app', '  Đóng ')).toBe('  Close ');
    await instance.changeLanguage('ko');
    expect(translate(instance, 'ui', 'Đóng')).toBe('Đóng');
    expect(translate(instance, 'app', 'Phòng {0}', ['Phòng {0}'])).toBe('Phòng {0}호');
    expect(translate(instance, 'app', 'Khách sạn Biển Xanh')).toBe('Khách sạn Biển Xanh');
  });

  it('translates for an explicit locale without switching the instance', () => {
    const instance = i18n();
    expect(translate(instance, 'app', 'Đóng', [], 'ko')).toBe('닫기');
    expect(instance.language).toBe('vi');
  });

  it('matches browser and device tags to supported locales', () => {
    expect(['ko-KR', 'en_US', 'VI', 'fr-FR', '', null].map(matchLocale)).toEqual(['ko', 'en', 'vi', null, null, null]);
    expect(intlLocale('ko')).toBe('ko-KR');
  });
});
