import { Text, StatusPill } from '@di/ui';
import { supportStatusLabels, type SupportTicket } from '@repo/entities/support';
import { useConsoleText } from '@/shared/i18n';
import styles from './support-ticket-list.module.css';

export function SupportTicketList({
  tickets,
  selectedId,
  sourceName,
  onOpen,
}: {
  tickets: SupportTicket[];
  selectedId?: string;
  sourceName: (ticket: SupportTicket) => string;
  onOpen: (hotel: string | null, id: string) => void;
}) {
  const { t, message, intl } = useConsoleText();
  return (
    <div className={styles.list} aria-label={t('Danh sách ticket')}>
      {tickets.length === 0 && <Text muted>{t('Không có kết quả phù hợp')}</Text>}
      {tickets.map((ticket) => (
        <button
          key={ticket.id}
          type="button"
          className={styles.ticket}
          aria-pressed={ticket.id === selectedId}
          onClick={() => onOpen(ticket.accommodationId, ticket.id)}
        >
          <Text fontSize={14} fontWeight="600" numberOfLines={1}>
            {ticket.content.split('\n')[0]}
          </Text>
          <Text muted fontSize={12} numberOfLines={1}>
            {sourceName(ticket)} · {ticket.senderName || t('Chưa cung cấp')}
          </Text>
          <div className={styles.meta}>
            <StatusPill
              compact
              tone={ticket.status === 'COMPLETED' ? 'success' : ticket.status === 'ACCEPTED' ? 'warning' : 'info'}
            >
              {message(supportStatusLabels[ticket.status])}
            </StatusPill>
            <Text muted fontSize={12}>
              {ticket.code}
            </Text>
            <Text muted fontSize={12} numberOfLines={1}>
              {new Intl.DateTimeFormat(intl, {
                hour: '2-digit',
                minute: '2-digit',
                day: '2-digit',
                month: '2-digit',
                hour12: false,
              }).format(new Date(ticket.updatedAt))}
            </Text>
          </div>
        </button>
      ))}
    </div>
  );
}
