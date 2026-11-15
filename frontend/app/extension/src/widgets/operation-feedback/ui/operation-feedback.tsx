import { translateUi, useErrorText, useUiLanguage } from '@/shared/lib';
import { ToastNotice, EmptyState, LoadFailedState, SoftPagination, Button, Spinner, Text, XStack } from '@di/ui';
import { OperationsEmptyIllustration } from '@di/ui/operations-empty.web';
import { apiErrorCode } from '@repo/shared/api';

export function OperationError({ error }: { error: unknown; inline?: boolean }) {
  const errorText = useErrorText();
  if (apiErrorCode(error) === 'WORK_SHIFT_REQUIRED') return <EmptyState message={errorText(error)} />;
  return error ? <ToastNotice eventKey={error}>{errorText(error)}</ToastNotice> : null;
}

/**
 * A query's loading, failed and empty states in place of its content. A failed load keeps a quiet status line with a
 * retry in the screen (R7-console-02) while the toast carries the error detail and the same retry. A failed refresh of
 * data still on screen (`loaded`) keeps only the toast.
 */
export function QueryFeedback({
  pending,
  error,
  empty,
  emptyKind = 'search',
  emptyTitle,
  emptyMessage,
  failed,
  loaded = false,
  onRetry,
}: {
  pending: boolean;
  error: unknown;
  empty?: boolean;
  emptyKind?: 'notifications' | 'rooms' | 'staff' | 'tasks' | 'search';
  emptyTitle?: string;
  emptyMessage?: string;
  /** The status line of a failed load, "Chưa tải được <thing>."; a general line when omitted. */
  failed?: string;
  /** The screen still shows this query's data, so a failed refresh needs no status line. */
  loaded?: boolean;
  onRetry: () => void;
}) {
  const errorText = useErrorText();
  if (apiErrorCode(error) === 'WORK_SHIFT_REQUIRED') return <EmptyState message={errorText(error)} />;
  if (pending)
    return (
      <XStack gap="$sm" alignItems="center" role="status">
        <Spinner color="$operationsAccentThemed" />
        <Text muted>{translateUi('Đang tải…')}</Text>
      </XStack>
    );
  if (error)
    return (
      <>
        <ToastNotice eventKey={error} action={{ label: translateUi('Thử lại'), onPress: onRetry }}>
          {errorText(error)}
        </ToastNotice>
        {!loaded && <LoadFailedState message={failed ?? translateUi('Chưa tải được dữ liệu.')} onRetry={onRetry} />}
      </>
    );
  if (empty)
    return (
      <EmptyState
        illustration={<OperationsEmptyIllustration kind={emptyKind} />}
        title={emptyTitle}
        message={emptyMessage ?? translateUi('Không có kết quả phù hợp. Thử thay đổi tìm kiếm hoặc bộ lọc.')}
      />
    );
  return null;
}

export function PageNavigation({
  page,
  hasNext,
  busy,
  onPage,
  soft = false,
  totalPages,
}: {
  totalPages?: number;
  soft?: boolean;
  page: number;
  hasNext: boolean;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  useUiLanguage();
  if (!page && !hasNext) return null;
  const pageLabel =
    totalPages === undefined ? translateUi('Trang {0}', page + 1) : translateUi('Trang {0}/{1}', page + 1, totalPages);
  if (soft)
    return (
      <SoftPagination
        previousLabel={translateUi('Trước')}
        nextLabel={translateUi('Sau')}
        pageLabel={pageLabel}
        previousDisabled={!page || busy}
        nextDisabled={!hasNext || busy}
        onPrevious={() => onPage(page - 1)}
        onNext={() => onPage(page + 1)}
      />
    );
  return (
    <XStack gap="$sm" alignItems="center" justifyContent="space-between">
      <Button intent="outline" disabled={!page || busy} onPress={() => onPage(page - 1)}>
        {translateUi('Trước')}
      </Button>
      <Text muted>{pageLabel}</Text>
      <Button intent="outline" disabled={!hasNext || busy} onPress={() => onPage(page + 1)}>
        {translateUi('Sau')}
      </Button>
    </XStack>
  );
}
