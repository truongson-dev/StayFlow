import { ImportDataIllustration } from '@di/ui/import-data.web';
import { RadioCardGroup } from '@di/ui/desktop.web';
import type { ImportSource } from '@repo/entities/data-import';
import { useConsoleText } from '@/shared/i18n';

/** The first screen: fill the StayFlow template, or bring a file from another system. */
export function ChooseStage({ source, onChange }: { source: ImportSource; onChange: (source: ImportSource) => void }) {
  const { t } = useConsoleText();
  return (
    <RadioCardGroup
      label={t('Cách nhập dữ liệu')}
      value={source}
      minCardWidth={240}
      onValueChange={(value) => onChange(value === 'EXTERNAL' ? 'EXTERNAL' : 'TEMPLATE')}
      options={[
        {
          value: 'TEMPLATE',
          title: t('Tự nhập vào file mẫu'),
          description: t('Tải file có sẵn dữ liệu của khách sạn, điền thêm rồi tải lên lại.'),
          illustration: <ImportDataIllustration scene="fill" size="card" />,
        },
        {
          value: 'EXTERNAL',
          title: t('Đã có file từ hệ thống khác'),
          description: t('Tải file lên, hệ thống tự ghép cột cho đúng.'),
          illustration: <ImportDataIllustration scene="transfer" size="card" />,
        },
      ]}
    />
  );
}
