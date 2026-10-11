package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.command.RecordGuestOrderPaymentCommand
import com.diid.stayflow.billing.application.port.inbound.RecordGuestOrderPaymentUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayments

/**
 * The cash of a guest order is one folio payment keyed `guest-cash:{orderId}` in the INTERNAL namespace with the order code as its reference;
 * billing checks `billing.payment.create` for the current actor and takes the cash into the open shift.
 */
class BillingInventoryPaymentsAdapter(
    private val payments: RecordGuestOrderPaymentUseCase,
) : InventoryPayments {
    override fun receiveCash(
        accommodationId: String,
        bookingId: String?,
        orderId: String,
        orderCode: String,
        amount: Long,
        reservationId: String?,
    ): String =
        inventoryContext {
            payments
                .execute(RecordGuestOrderPaymentCommand(accommodationId, bookingId, orderId, orderCode, amount, reservationId))
                .payment
                .id
        }
}
