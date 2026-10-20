/** Source: Process_Checkout v2 (backend migration V0_1_32). The one place the screens' BPMN element ids live. */
export const CHECK_OUT_PROCESS_ID = 'Process_Checkout';

export const CHECK_OUT_ELEMENTS = {
  /** The guest's confirm dialog ("Yêu cầu trả phòng"). */
  guestRequest: 'Task_GuestRequestPWA',
  /** The desk began the checkout of a whole booking, or of the last room still in house. */
  initiate: 'Task_ReceptionInitiate',
  /** The desk began the checkout of one room while others of its booking stay. */
  checkOutRoom: 'Task_ReceptionCheckOutRoom',
  summarize: 'Task_SummarizeCharges',
  printInvoice: 'Task_PrintInvoiceConfirm',
  returnKey: 'Task_ReturnKey',
  finalize: 'Task_FinalizeCheckout',
} as const;
export type CheckOutElement = (typeof CHECK_OUT_ELEMENTS)[keyof typeof CHECK_OUT_ELEMENTS];
