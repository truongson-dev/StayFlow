import { Button, Download, YStack } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import { StageHeading } from './stage-heading';

/** Step 1 of filling the template: the file with the hotel's current data in it. */
export function TemplateStage({ downloading, onDownload }: { downloading: boolean; onDownload: () => void }) {
  const { t } = useConsoleText();
  return (
    <YStack gap={16} alignItems="center">
      <StageHeading scene="template" title={t('Tải file mẫu')}>
        {t('File có sẵn dữ liệu hiện tại của khách sạn. Điền thêm, lưu lại rồi tải lên ở bước sau.')}
      </StageHeading>
      <Button intent="outline" disabled={downloading} onPress={onDownload}>
        <Download size={16} color="$actionTextThemed" />
        {downloading ? t('Đang tải…') : t('Tải file mẫu')}
      </Button>
    </YStack>
  );
}
