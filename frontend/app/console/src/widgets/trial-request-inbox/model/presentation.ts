import type { TrialRequestCancelReason, TrialRequestStatus } from '@repo/entities/trial-request';
export const trialRequestStatusLabels: Record<TrialRequestStatus, string> = {
  OPEN: 'Chờ nhận',
  CLAIMED: 'Đã nhận',
  COMPLETED: 'Đã hoàn thành',
  CANCELLED: 'Đã hủy',
};
/** Vietnamese source labels for why a request was cancelled; INVALID covers spam and fake details. */
export const trialRequestCancelReasonLabels: Record<TrialRequestCancelReason, string> = {
  UNREACHABLE: 'Không liên hệ được khách',
  NO_LONGER_NEEDED: 'Khách không còn nhu cầu',
  INVALID: 'Thông tin không hợp lệ hoặc spam',
  OTHER: 'Lý do khác',
};
