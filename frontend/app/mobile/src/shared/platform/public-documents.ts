import { Linking } from 'react-native';

// Each URL stays one whole literal: the test APK check allows exactly these production strings (verify-test-apk.py).

/** Public product policy, also available before an account signs in. */
export function openPrivacyPolicy() {
  return Linking.openURL('https://room.diid.vn/landing-page/chinh-sach-bao-mat');
}

/** Public terms of use, also available before an account signs in. */
export function openTermsOfUse() {
  return Linking.openURL('https://room.diid.vn/landing-page/dieu-khoan-su-dung');
}

/** The website's full guide for this staff app; Settings carries only a short in-app summary. */
export function openUserGuide() {
  return Linking.openURL('https://room.diid.vn/landing-page/huong-dan-su-dung/ung-dung-nhan-vien');
}
