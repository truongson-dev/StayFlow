import { DiAgentStatusButton, type DiAgentStatusTone } from '@di/ui/diagent-status.web';
import type { PmsAgentStatus } from '@repo/features/sync-pms';
import { translateUi, useUiLanguage } from '@/shared/lib';
import type { PmsAgent } from '../model/use-pms-agent';

const TONE: Record<PmsAgentStatus['kind'], DiAgentStatusTone> = {
  WATCHING: 'watching',
  LEARNING: 'learning',
  NEEDS_HELP: 'needs-help',
  OFFLINE: 'offline',
};

function statusLabel(status: PmsAgentStatus) {
  if (status.kind === 'WATCHING') return translateUi('DiAgent đang theo dõi PMS');
  if (status.kind === 'LEARNING') return translateUi('DiAgent đang học PMS');
  if (status.kind === 'OFFLINE') return translateUi('DiAgent chưa kết nối PMS');
  if (status.help === 'CONFIRM') return translateUi('Tôi cần bạn xác nhận số liệu đọc từ PMS');
  if (status.help === 'SIGN_IN') return translateUi('Tôi cần bạn đăng nhập lại PMS');
  if (status.help === 'CHANGED') return translateUi('PMS vừa đổi giao diện, tôi cần học lại');
  return translateUi('Tôi chưa đọc xong PMS lần này');
}

/** DiAgent's mark in the page header: its state at a glance; pressing it opens DiAgent. */
export function DiAgentStatus({ agent, onOpen }: { agent: PmsAgent; onOpen(): void }) {
  useUiLanguage();
  if (!agent.status) return null;
  return (
    <DiAgentStatusButton
      tone={TONE[agent.status.kind]}
      count={agent.waiting}
      label={statusLabel(agent.status)}
      onPress={onOpen}
    />
  );
}
