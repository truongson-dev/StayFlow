import { useState } from 'react';
import { SoftPagination, YStack } from '@di/ui';
import { useGuestText } from '@/shared/lib';

/** Presentation window only; quantities, prices and pending intents stay in the original shared features. */
export function useMinimartPage(length: number) {
  const [requested, setRequested] = useState(0);
  const page = Math.min(requested, Math.max(0, length - 1));
  return {
    page,
    setPage: setRequested,
    previous: () => setRequested(Math.max(0, page - 1)),
    next: () => setRequested(Math.max(0, Math.min(length - 1, page + 1))),
  };
}

export function MinimartPagination({
  page,
  total,
  onPrevious,
  onNext,
}: {
  page: number;
  total: number;
  onPrevious(): void;
  onNext(): void;
}) {
  const { t } = useGuestText();
  if (total < 2) return null;
  return (
    <YStack data-testid="minimart-pagination" flexShrink={0}>
      <SoftPagination
        presentation="icons"
        previousLabel={t('Trang trước')}
        nextLabel={t('Trang sau')}
        pageLabel={`${page + 1} / ${total}`}
        previousDisabled={page === 0}
        nextDisabled={page >= total - 1}
        onPrevious={onPrevious}
        onNext={onNext}
      />
    </YStack>
  );
}
