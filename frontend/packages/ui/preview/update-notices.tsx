import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AppUpdateBanner,
  AppUpdateCard,
  AppUpdateFooter,
  Text,
  UIProvider,
  YStack,
  type AppUpdateStatus,
} from '../src';

// `?status=` is the state on open, `?next=` the outcome of every check the page runs.
const params = new URLSearchParams(location.search);
const initial = (params.get('status') ?? 'available') as AppUpdateStatus;
const next = (params.get('next') ?? initial) as AppUpdateStatus;
const update = { version: '0.1.13', build: '1932', notes: 'Cải thiện trải nghiệm cập nhật ứng dụng.' };

function NoticeFixture() {
  const [status, setStatus] = useState<AppUpdateStatus>(initial);
  const [dismissed, setDismissed] = useState(false);
  const [applied, setApplied] = useState(0);
  const check = () => {
    setStatus('checking');
    setTimeout(() => setStatus(next), 150);
  };
  const apply = () => setApplied((count) => count + 1);
  return (
    <YStack minHeight="100vh" padding={16} gap={16} backgroundColor="$background">
      {status === 'available' && !dismissed && (
        <AppUpdateBanner
          title={`Có bản mới ${update.version}`}
          actionLabel="Cập nhật"
          onAction={apply}
          onDismiss={() => setDismissed(true)}
        />
      )}
      <YStack data-testid="content" gap={8}>
        <Text>Form remains in place</Text>
        <Text data-testid="applied">Applied: {applied}</Text>
      </YStack>
      <AppUpdateCard
        version="0.1.12"
        build="1905"
        status={status}
        update={status === 'available' ? update : undefined}
        actionLabel="Cập nhật ngay"
        onApply={apply}
        onCheck={check}
      />
      <YStack data-testid="footer">
        <AppUpdateFooter version="0.1.12" status={status} update={update} onCheck={check} onApply={apply} />
      </YStack>
    </YStack>
  );
}

createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <NoticeFixture />
  </UIProvider>,
);
