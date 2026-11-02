import type { ImportSource } from '@repo/entities/data-import';
import { useConsoleText } from '@/shared/i18n';
import { StageHeading } from './stage-heading';

/** While the backend reads the file (nothing is saved) or while it saves the rows. */
export function WaitingStage({ kind, source }: { kind: 'reading' | 'importing'; source: ImportSource }) {
  const { t } = useConsoleText();
  return kind === 'reading' ? (
    <StageHeading scene="reading" title={source === 'EXTERNAL' ? t('Đang đọc file…') : t('Đang kiểm tra file…')}>
      {t('Chưa có gì được lưu. Bạn sẽ được xem trước kết quả.')}
    </StageHeading>
  ) : (
    <StageHeading scene="importing" title={t('Đang nhập dữ liệu…')}>
      {t('Vui lòng giữ cửa sổ này mở cho đến khi xong.')}
    </StageHeading>
  );
}
