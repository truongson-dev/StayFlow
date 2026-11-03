'use client';
import { useRouter } from 'next/navigation';
import { NotFoundPage } from '@di/ui';
import { useGuestText } from '@/shared/lib';

export function GuestNotFoundPage() {
  const router = useRouter();
  const { t } = useGuestText();
  return (
    <NotFoundPage
      heading={t('Không tìm thấy trang')}
      body={t('Đường dẫn này không tồn tại hoặc đã được chuyển đi.')}
      homeLabel={t('Về trang chính')}
      onHome={() => router.push('/')}
    />
  );
}
