import { ConsoleDataTable as DataTable } from '@/shared/ui';
import { Text, YStack } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import type { FolioLineView } from '../lib/folio-view';

const tones = { in: '$actionTextThemed', out: '$actionWarningTextThemed', plain: '$color' } as const;

/** One time-ordered list of everything on an account, charges and receipts alike. */
export function FolioMoneyLines({ lines }: { lines: readonly FolioLineView[] }) {
  const { t } = useConsoleText();
  return (
    <DataTable
      fit
      appearance="flat"
      label={t('Các khoản tiền')}
      emptyMessage={t('Chưa có khoản tiền nào.')}
      rows={lines}
      rowKey={(line) => line.id}
      columns={[
        { key: 'date', title: t('Ngày'), width: 112, render: (line) => <Text fontSize={14}>{line.date}</Text> },
        {
          key: 'title',
          title: t('Nội dung'),
          width: 220,
          minWidth: 140,
          render: (line) => (
            <YStack minWidth={0}>
              <Text fontSize={14} fontWeight="500">
                {line.title}
              </Text>
              {line.detail && (
                <Text fontSize={13} muted>
                  {line.detail}
                </Text>
              )}
            </YStack>
          ),
        },
        { key: 'room', title: t('Phòng'), width: 72, render: (line) => <Text fontSize={14}>{line.room}</Text> },
        {
          key: 'amount',
          title: t('Số tiền'),
          width: 124,
          align: 'right',
          render: (line) => (
            <Text
              fontSize={14}
              fontWeight="600"
              color={tones[line.tone]}
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {line.amount}
            </Text>
          ),
        },
      ]}
    />
  );
}
