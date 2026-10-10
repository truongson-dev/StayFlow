package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.AcceptCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.ManageCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.result.CheckoutResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.forbidden
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * Receive every active room only after a sent inspection is complete; a checkout the desk skipped or never sent has
 * none to wait for. All claims share one transaction.
 */
class AcceptCheckoutInspectionService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val flow: CheckoutFlow,
    private val chat: ManageCheckoutChatUseCase,
) : AcceptCheckoutInspectionUseCase {
    override fun execute(
        accommodationId: String,
        bookingId: String,
    ): CheckoutResult =
        bookingOperation {
            val scope = access.require(accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            if (scope.actor?.staff != true) forbidden("Only staff may receive checkout")
            work.execute {
                bookings.find(accommodationId, bookingId, lock = true) ?: missing()
                val state = flow.read(scope, bookingId)
                val checkout = state.checkout ?: conflict("Checkout not started", "BOOKING_CHECKOUT_CHAT_NOT_ACTIVE")
                if (checkout.finalizedAt != null) conflict("Checkout finalized", "BOOKING_CHECKOUT_CHAT_NOT_ACTIVE")
                if (checkout.inspectionRequired && checkout.inspectionCompletedAt == null) {
                    conflict(
                        "Room inspection is not complete",
                        "BOOKING_INSPECTION_PENDING",
                        mapOf("pending" to checkout.inspectionTaskIds.size),
                    )
                }
                val rooms = bookings.rooms(accommodationId, listOf(bookingId)).filter { it.status == BookingRoomStatus.IN_HOUSE }
                if (rooms.isEmpty()) conflict("No active rooms", "BOOKING_CHECKOUT_CHAT_NOT_ACTIVE")
                rooms.forEach { chat.claim(accommodationId, bookingId, it.id) }
                state
            }
        }
}
