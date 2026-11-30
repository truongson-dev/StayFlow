import { ListLayout } from '@di/ui/list-layout.native';
import { useState } from 'react';
import type { Accommodation } from '@repo/entities/property';
import { Button, SearchFilterBar, LoadFailedState, LoadingSkeleton, Text, ToastNotice } from '@di/ui';
import { useMobileText } from '../../../shared/lib';

export function SelectAccommodationPage({
  accommodations,
  pending,
  error,
  busy,
  onSelect,
  onRetry,
  onSignOut,
}: {
  accommodations: readonly Accommodation[];
  pending: boolean;
  error: unknown;
  busy: boolean;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onSignOut: () => void;
}) {
  const { t, errorText } = useMobileText();
  const [search, setSearch] = useState('');
  const visible = accommodations.filter((item) =>
    item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  return (
    <ListLayout
      resetKey={search}
      toolbar={
        <>
          <Text role="heading" fontSize={20} fontWeight="600">
            {t('Chọn cơ sở làm việc')}
          </Text>
          {accommodations.length > 5 && (
            <SearchFilterBar
              appearance="quiet"
              value={search}
              onChange={setSearch}
              searchLabel={t('Tìm cơ sở…')}
              clearLabel={t('Xóa tìm kiếm')}
            />
          )}
        </>
      }
    >
      {!pending && !error && accommodations.length > 0 && visible.length === 0 && (
        <Text color="$muted">{t('Không có kết quả phù hợp.')}</Text>
      )}
      {pending ? (
        <LoadingSkeleton variant="detail" accessibilityLabel={t('Đang tải cơ sở')} />
      ) : error ? (
        <>
          <ToastNotice tone="error" eventKey={error}>
            {errorText(error)}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được danh sách cơ sở.')} onRetry={onRetry} />
        </>
      ) : accommodations.length === 0 ? (
        <Text>{t('Tài khoản chưa có cơ sở nào.')}</Text>
      ) : (
        visible.map((item) => (
          <Button key={item.id} disabled={busy} onPress={() => onSelect(item.id)}>
            {item.name}
          </Button>
        ))
      )}
      <Button intent="danger" disabled={busy} onPress={onSignOut}>
        {t('Đăng xuất')}
      </Button>
    </ListLayout>
  );
}
