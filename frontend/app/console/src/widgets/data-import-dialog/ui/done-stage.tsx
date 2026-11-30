import type { ImportReport } from '@repo/entities/data-import';
import { useConsoleText } from '@/shared/i18n';
import { StageHeading } from './stage-heading';

/** After the import: how many rows were added and changed. */
export function DoneStage({ result }: { result: ImportReport }) {
  const { t } = useConsoleText();
  return (
    <StageHeading scene="done" title={t('Đã nhập xong')}>
      {t('Đã thêm mới {0} dòng và cập nhật {1} dòng.', result.add, result.change)}
    </StageHeading>
  );
}
