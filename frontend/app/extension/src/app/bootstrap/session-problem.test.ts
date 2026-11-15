import { expect, it } from 'vitest';
import { sessionProblem } from './session-problem';

const CONSOLE_ONLY = 'Tài khoản Chủ cơ sở và Đại lý dùng trang Console. Extension dành cho nhân viên của cơ sở.';

it('sends an Owner or Agency without a hotel to the Console', () => {
  for (const identityType of ['OWNER', 'AGENCY'])
    expect(sessionProblem({ identityType, accommodationId: '', accessStatus: undefined })).toEqual({
      message: CONSOLE_ONLY,
      console: true,
    });
});

it('keeps the missing-hotel message for a Staff account, and for an identity not read yet', () => {
  for (const identityType of ['STAFF', undefined])
    expect(sessionProblem({ identityType, accommodationId: '', accessStatus: undefined })).toEqual({
      message: 'Không xác định được cơ sở làm việc cho tài khoản này.',
      console: false,
    });
});

it('reports a refused read of the rights of an account that has a hotel, and nothing else', () => {
  for (const accessStatus of [403, 404])
    expect(sessionProblem({ identityType: 'OWNER', accommodationId: 'hotel', accessStatus })).toEqual({
      message: 'Không tìm thấy cơ sở hoặc tài khoản không có quyền truy cập.',
      console: false,
    });
  expect(sessionProblem({ identityType: 'STAFF', accommodationId: 'hotel', accessStatus: 500 })).toEqual({
    message: undefined,
    console: false,
  });
});
