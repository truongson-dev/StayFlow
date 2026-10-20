import type { Message } from '@repo/shared/i18n';
import type { ProcessOverview, ProcessSummary, TransitionStatus } from '../model/process-map';

// Source copy of the DiFlow verdicts as a `Message` each application translates, so Console and Mobile read the
// same status the same way. Tones and colors stay with each application's presentation.
const statusLabels: Readonly<Record<TransitionStatus, Message>> = {
  RED: { key: 'Nghẽn nặng' },
  ORANGE: { key: 'Nghẽn' },
  YELLOW: { key: 'Chậm' },
  GREEN: { key: 'Ổn định' },
  INSUFFICIENT_DATA: { key: 'Chưa đủ dữ liệu' },
};
const unanswered: Message = { key: 'Chưa có kết quả' };
const notConnected: Message = { key: 'Chưa kết nối phân tích' };

/** A process without a status is one the analysis server did not answer for. */
export function processStatusLabel(status: TransitionStatus | null): Message {
  return status ? statusLabels[status] : unanswered;
}
/** `analysisEnabled` false (no DiFlow in this installation) tells a permanent absence apart from a silent server. */
export function processSummaryInsight(summary: ProcessSummary, analysisEnabled = true): Message {
  if (summary.status === null) return analysisEnabled ? { key: 'Phân tích chưa phản hồi' } : notConnected;
  if (summary.status === 'INSUFFICIENT_DATA') return { key: 'Chưa đủ lượt để chấm điểm' };
  if (summary.status === 'GREEN') return { key: 'Mọi bước đúng nhịp' };
  return { key: '{0} bước chậm', values: [summary.attentionCount ?? 0] };
}
/** Null while the live count could not be read; the caller then says nothing about it. */
export function processSummaryActivity(summary: ProcessSummary): Message | null {
  return summary.activeCount === null ? null : { key: '{0} đang xử lý', values: [summary.activeCount] };
}
/** One sentence for the whole hotel: trouble first, calm when every scored process is on pace. */
export function processOverviewHeadline(overview: ProcessOverview, analysisEnabled = true): Message {
  if (!analysisEnabled) return notConnected;
  if (overview.attention > 0) return { key: '{0} quy trình cần chú ý', values: [overview.attention] };
  if (overview.healthy > 0)
    return overview.unscored === 0 ? { key: 'Mọi quy trình đang đúng nhịp' } : { key: 'Chưa phát hiện điểm nghẽn' };
  return overview.unanswered === overview.total
    ? { key: 'Phân tích chưa phản hồi' }
    : { key: 'Chưa đủ dữ liệu để chấm điểm' };
}
/** A DiFlow median or a case's waiting time, in whole seconds, minutes, or hours and minutes. */
export function processDuration(seconds: number): Message {
  const total = Math.round(seconds);
  if (total < 60) return { key: '{0} giây', values: [total] };
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return { key: '{0} phút', values: [minutes] };
  return { key: '{0} giờ {1} phút', values: [Math.floor(minutes / 60), minutes % 60] };
}
