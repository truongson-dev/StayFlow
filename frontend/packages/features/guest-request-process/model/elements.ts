/** Source: Process_GuestServiceRequest v2 (backend migration V0_1_32). The one place the screens' BPMN element ids live. */
export const GUEST_REQUEST_PROCESS_ID = 'Process_GuestServiceRequest';

export const GUEST_REQUEST_ELEMENTS = {
  begin: 'Task_BeginRequest',
  typeText: 'Task_TypeTextRequest',
} as const;
