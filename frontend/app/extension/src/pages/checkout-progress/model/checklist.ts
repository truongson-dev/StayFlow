export interface CheckoutMilestones {
  initiatedAt: string;
  inspectionRequired?: boolean;
  inspectionCompletedAt?: string | null;
  keyReturnedAt?: string | null;
  finalizedAt?: string | null;
}
/** A missing milestone is pending, never inferred from another step or a financial amount. */
export function checkoutChecklist(value: CheckoutMilestones) {
  return [
    { id: 'request', label: 'Đã nhận yêu cầu trả phòng', at: value.initiatedAt },
    ...(value.inspectionRequired ? [{ id: 'inspection', label: 'Kiểm phòng', at: value.inspectionCompletedAt }] : []),
    { id: 'key', label: 'Nhận lại chìa khóa', at: value.keyReturnedAt },
    { id: 'complete', label: 'Hoàn tất trả phòng', at: value.finalizedAt },
  ];
}
