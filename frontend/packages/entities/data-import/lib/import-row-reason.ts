import { isApiErrorCode } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import type { ImportRowError } from '../model/data-import.schema';
import { importColumnTitle } from './import-labels';

type Translate = (message: Message) => string;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : typeof value === 'number' ? String(value) : null;

const generic: Message = { key: 'Dòng này chưa hợp lệ' };

/**
 * Why a row cannot be imported, in plain words for the owner. The backend names the code, the column to fix and the
 * value it met; this turns them into one sentence ("Hạng phòng DLY chưa có"). A column title is translated before it
 * goes into the sentence, so `translate` is the caller's. A code with no sentence of its own still names its column
 * when it has one.
 */
export function importRowReason(error: ImportRowError, translate: Translate): Message {
  const title = importColumnTitle(error.column);
  const column = title ? translate(title) : null;
  const params = error.params ?? {};
  const value = text(params.value);
  switch (isApiErrorCode(error.code) ? error.code : undefined) {
    case 'DATA_IMPORT_REQUIRED_VALUE':
      return column ? { key: '{0} bị trống', values: [column] } : { key: 'Còn thiếu thông tin bắt buộc' };
    case 'DATA_IMPORT_INVALID_NUMBER':
      return column ? { key: '{0} phải là một số hợp lệ', values: [column] } : { key: 'Có giá trị không phải số' };
    case 'DATA_IMPORT_INVALID_CHOICE':
      return column && value
        ? { key: '{0} "{1}" không nằm trong các lựa chọn', values: [column, value] }
        : column
          ? { key: '{0} không nằm trong các lựa chọn', values: [column] }
          : { key: 'Có giá trị không nằm trong các lựa chọn' };
    case 'DATA_IMPORT_VALUE_TOO_LONG':
      return column ? { key: '{0} quá dài', values: [column] } : { key: 'Có giá trị quá dài' };
    case 'DATA_IMPORT_REFERENCE_MISSING':
      return column && value
        ? { key: '{0} {1} chưa có', values: [column, value] }
        : column
          ? { key: '{0} chưa có', values: [column] }
          : { key: 'Có mục được nhắc tới chưa có trong khách sạn' };
    case 'DATA_IMPORT_CODE_NOT_FOUND':
      return { key: 'Không tìm thấy mục có mã này để cập nhật' };
    case 'DATA_IMPORT_NAME_AMBIGUOUS':
      return { key: 'Có nhiều mục trùng tên, hãy điền mã để chọn đúng mục' };
    case 'DATA_IMPORT_ITEM_TYPE_LOCKED':
      return { key: 'Mặt hàng đã có nên không đổi được loại' };
    case 'DATA_IMPORT_RECORD_INACTIVE':
      return { key: 'Mục này đang ngừng hoạt động nên không cập nhật được' };
    case 'DATA_IMPORT_DUPLICATE_IN_FILE': {
      const first = text(params.firstRow);
      return first
        ? { key: 'Trùng với dòng {0} trong file', values: [first] }
        : { key: 'Trùng với một dòng khác trong file' };
    }
    case 'DATA_IMPORT_NO_READY_STATUS':
      return { key: 'Khách sạn chưa có trạng thái phòng "Sẵn sàng" để tạo phòng mới' };
    default:
      return column ? { key: '{0} chưa hợp lệ', values: [column] } : generic;
  }
}
