/** The QR hand-off's next action: typed arrivals leave; declared groups stay together until reception completes them. */
export function arrivalSuccessDoneLabel(groupCode: string | null, moreToSeat: boolean) {
  if (groupCode === null) return null;
  return moreToSeat ? 'Nhận khách tiếp theo' : 'Xem trạng thái đoàn';
}
