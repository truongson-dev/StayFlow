/** Source: Process_CheckIn v2 (backend migration V0_1_32). The one place the screens' BPMN element ids live. */
export const CHECK_IN_PROCESS_ID = 'Process_CheckIn';

export const CHECK_IN_ELEMENTS = {
  classify: 'Task_ClassifyGuestFlow',
  scan: 'Task_ScanOrEnterCheckInQR',
  match: 'Task_MatchGuestInfo',
  edit: 'Task_EditGuestInfo',
  checkRoom: 'Task_CheckRoomAndSelect',
  assign: 'Task_AssignGuestsToRoom',
  inputAndAssign: 'Task_InputAndAssignGuests',
  approve: 'Task_ApproveCheckIn',
  issueAccessQr: 'Task_IssueAccessQR',
  /** The end the "Còn người chưa có phòng?" gateway takes when the whole arrival has a room. */
  end: 'EndEvent_GuestGrantedAccess',
} as const;
export type CheckInElement = (typeof CHECK_IN_ELEMENTS)[keyof typeof CHECK_IN_ELEMENTS];
