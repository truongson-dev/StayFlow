import { describe, expect, it } from 'vitest';
import { einvoiceProviderFieldErrors, einvoiceProviderOtpFieldErrors } from './field-errors';

const draft = {
  endpoint: 'https://api.meinvoice.vn',
  enabled: false,
  taxCode: '0101234567',
  username: 'hotel',
  clientId: '',
  clientSecret: '',
  password: '',
};
const allCredentials = { key: 'Nhập đủ cả ba thông tin đăng nhập: mã ứng dụng, khóa ứng dụng và mật khẩu.' };

describe('einvoice provider field errors', () => {
  it('keeps the stored secret when every credential is blank', () => {
    expect(einvoiceProviderFieldErrors(draft, true)).toEqual({});
    expect(einvoiceProviderFieldErrors({ ...draft, clientId: 'a', clientSecret: 'b', password: 'c' }, false)).toEqual(
      {},
    );
  });

  it('asks for the credentials of a new connection on the first one', () => {
    expect(einvoiceProviderFieldErrors(draft, false)).toEqual({ clientId: allCredentials });
  });

  it('reports a partial set of credentials on the first blank one', () => {
    expect(einvoiceProviderFieldErrors({ ...draft, clientId: 'a', password: 'c' }, true)).toEqual({
      clientSecret: allCredentials,
    });
  });

  it('says how to fix the connection fields, in field order', () => {
    const errors = einvoiceProviderFieldErrors({ ...draft, endpoint: 'ftp://x', taxCode: ' ', username: '' }, true);
    expect(Object.keys(errors)).toEqual(['endpoint', 'taxCode', 'username']);
    expect(errors.endpoint).toEqual({ key: 'Nhập địa chỉ API hợp lệ, bắt đầu bằng https:// hoặc http://.' });
    expect(errors.taxCode).toEqual({ key: 'Nhập mã số thuế người bán.' });
  });
});

describe('einvoice provider OTP field errors', () => {
  it('asks for the six emailed digits', () => {
    expect(einvoiceProviderOtpFieldErrors('12a')).toEqual({ code: { key: 'Nhập đủ 6 chữ số trong email xác nhận.' } });
    expect(einvoiceProviderOtpFieldErrors('123456')).toEqual({});
  });
});
