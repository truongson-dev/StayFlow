/**
 * What the session screen says when the signed-in account cannot go on in the extension (Vietnamese source copy,
 * translated when rendered), and whether the account belongs in the Console instead: an Owner or an Agency has no
 * hotel of its own here, a Staff account without one is only missing its hotel. No message: the generic failure.
 */
export function sessionProblem(input: {
  identityType: string | undefined;
  accommodationId: string;
  /** The HTTP status of a failed read of the account's rights. */
  accessStatus: number | undefined;
}): { message: string | undefined; console: boolean } {
  if (!input.accommodationId) {
    const toConsole = input.identityType !== undefined && input.identityType !== 'STAFF';
    return {
      message: toConsole
        ? 'Tài khoản Chủ cơ sở và Đại lý dùng trang Console. Extension dành cho nhân viên của cơ sở.'
        : 'Không xác định được cơ sở làm việc cho tài khoản này.',
      console: toConsole,
    };
  }
  return {
    message:
      input.accessStatus === 403 || input.accessStatus === 404
        ? 'Không tìm thấy cơ sở hoặc tài khoản không có quyền truy cập.'
        : undefined,
    console: false,
  };
}
