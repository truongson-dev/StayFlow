import type { ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Button,
  ChevronDown,
  Clipboard,
  Minus,
  Plus,
  Text,
  Wallet,
  XStack,
  YStack,
} from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import { amountToCollect, chargesVat, type Folio } from '@repo/entities/folio';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import type { FolioLineView } from '../lib/folio-view';
import { FolioMoneyLines } from './folio-money-lines';
import type { FolioMoneyAction } from './folio-money-dialog';
import styles from './reservation-folio.module.css';

/** The permission each money action needs. */
export const folioActionPermissions: Readonly<Record<FolioMoneyAction, string>> = {
  payment: 'billing.payment.create',
  refund: 'billing.payment.refund',
  receivable: 'billing.folio.transfer_receivable',
  fee: 'billing.folio.adjust',
  reduction: 'billing.folio.adjust',
};

function Figure({ label, value, tone }: { label: string; value: string; tone?: 'due' | 'refund' }) {
  return (
    <YStack gap={2} flex={1} minWidth={120}>
      <Text muted fontSize={13}>
        {label}
      </Text>
      <Text
        fontSize={tone ? 24 : 20}
        lineHeight={tone ? 32 : 28}
        fontWeight="600"
        color={tone === 'due' ? '$actionTextThemed' : tone === 'refund' ? '$actionWarningTextThemed' : undefined}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </Text>
    </YStack>
  );
}

/**
 * One account on one calm surface: its figures, what the desk can do with it, and every line of its money. `heading`
 * names it when the screen shows more than one; `listTitle` heads the lines when it is alone.
 */
export function FolioAccount({
  folio,
  heading,
  listTitle,
  lines,
  can,
  onAction,
  onStatement,
  onInvoices,
  transferBelow,
  busy = false,
  cashNotice,
}: {
  folio: Folio;
  heading?: ReactNode;
  listTitle?: string;
  lines: readonly FolioLineView[];
  can: (permission: string) => boolean;
  onAction: (action: FolioMoneyAction) => void;
  onStatement: () => void;
  onInvoices?: () => void;
  /** Beside another account: everything stays in this column. Alone, the figures take the width with Collect beside them. */
  transferBelow: boolean;
  busy?: boolean;
  cashNotice?: ReactNode;
}) {
  const { t, intl } = useConsoleText();
  const money = (amount: number) => formatMoney(amount, intl);
  const open = folio.status === 'OPEN';
  const allowed = (action: FolioMoneyAction) => open && can(folioActionPermissions[action]);
  const pay = allowed('payment') && (
    <Button
      disabled={busy || ((folio.pendingCashAmount ?? 0) > 0 && amountToCollect(folio) === 0)}
      onPress={() => onAction('payment')}
    >
      <Wallet size={18} color="$primaryForeground" />
      {t('Thu tiền')}
    </Button>
  );
  return (
    <YStack gap={16} minWidth={0}>
      {heading}
      <XStack gap={16} flexWrap="wrap" alignItems="center">
        <YStack gap={4} flex={1} minWidth={240}>
          <XStack gap={16} flexWrap="wrap">
            <Figure label={t('Tổng cộng')} value={money(folio.total)} />
            <Figure label={t('Đã ghi nhận thanh toán')} value={money(folio.paid)} />
            {(folio.pendingCashAmount ?? 0) > 0 && (
              <Figure
                label={t('Khách đã trả cho buồng phòng (chờ bàn giao)')}
                value={money(folio.pendingCashAmount ?? 0)}
              />
            )}
            <Figure
              label={t(folio.balance < 0 ? 'Cần hoàn lại' : 'Khách còn phải trả')}
              value={money(folio.balance < 0 ? -folio.balance : amountToCollect(folio))}
              tone={folio.balance < 0 ? 'refund' : 'due'}
            />
          </XStack>
          {chargesVat(folio) && (
            <Text muted fontSize={13}>
              {t('Đã gồm VAT {0}', money(folio.vat))}
            </Text>
          )}
        </YStack>
        {!transferBelow && pay}
      </XStack>
      {cashNotice}
      <XStack gap={4} flexWrap="wrap" alignItems="center">
        {transferBelow && pay}
        {allowed('refund') && (
          <Button compactAction intent="ghost" onPress={() => onAction('refund')}>
            <ArrowLeft size={16} color="$actionTextThemed" />
            {t('Hoàn tiền')}
          </Button>
        )}
        {allowed('fee') && (
          <Button compactAction intent="ghost" onPress={() => onAction('fee')}>
            <Plus size={16} color="$actionTextThemed" />
            {t('Thêm khoản phí')}
          </Button>
        )}
        {allowed('reduction') && (
          <Button compactAction intent="ghost" onPress={() => onAction('reduction')}>
            <Minus size={16} color="$actionTextThemed" />
            {t('Giảm trừ')}
          </Button>
        )}
        <CardActionsMenu
          label={t('Hóa đơn')}
          width={220}
          options={[
            { label: t('Xem chi tiết bill'), onSelect: onStatement },
            ...(onInvoices ? [{ label: t('Hóa đơn điện tử'), onSelect: onInvoices }] : []),
          ]}
          trigger={({ expanded, controls, onPress }) => (
            <Button
              compactAction
              intent="ghost"
              aria-haspopup="menu"
              aria-expanded={expanded}
              aria-controls={controls}
              onPress={onPress}
            >
              <Clipboard size={18} color="$actionTextThemed" />
              {t('Hóa đơn')}
              <ChevronDown size={16} color="$actionTextThemed" />
            </Button>
          )}
        />
      </XStack>
      <YStack gap={8} minWidth={0}>
        {listTitle && (
          <Text fontSize={15} fontWeight="600">
            {listTitle}
          </Text>
        )}
        <div className={styles.lines}>
          <FolioMoneyLines lines={lines} />
        </div>
      </YStack>
      {transferBelow && folio.balance > 0 && allowed('receivable') && (
        <Button
          intent="link"
          disabled={busy || (folio.pendingCashAmount ?? 0) > 0}
          alignSelf="flex-start"
          onPress={() => onAction('receivable')}
        >
          <ArrowRight size={16} />
          {t('Chuyển cho bên khác trả')}
        </Button>
      )}
    </YStack>
  );
}
