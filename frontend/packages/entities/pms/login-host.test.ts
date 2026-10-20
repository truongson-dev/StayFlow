import { expect, it } from 'vitest';
import { resolvePmsOrigin } from './login-host';

it('keeps only the origin of a typed host or URL', () => {
  expect(resolvePmsOrigin('ten-khach-san.example.vn')).toEqual({
    ok: true,
    origin: 'https://ten-khach-san.example.vn',
  });
  expect(resolvePmsOrigin(' https://pms.example.vn/Login?next=1 ')).toEqual({
    ok: true,
    origin: 'https://pms.example.vn',
  });
  expect(resolvePmsOrigin('http://localhost:8080/app')).toEqual({ ok: true, origin: 'http://localhost:8080' });
});

it('refuses an empty address and any scheme but http(s)', () => {
  expect(resolvePmsOrigin(undefined)).toEqual({ ok: false, error: { key: 'Nhập địa chỉ PMS của khách sạn.' } });
  expect(resolvePmsOrigin('  ')).toEqual({ ok: false, error: { key: 'Nhập địa chỉ PMS của khách sạn.' } });
  for (const typed of ['ftp://pms.example.vn', 'javascript:alert(1)', 'https://']) {
    expect(resolvePmsOrigin(typed)).toEqual({
      ok: false,
      error: { key: 'Tên miền không hợp lệ: "{0}".', values: [typed] },
    });
  }
});
