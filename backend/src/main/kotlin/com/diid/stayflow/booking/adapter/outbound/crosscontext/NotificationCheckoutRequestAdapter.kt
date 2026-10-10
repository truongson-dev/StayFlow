package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.CheckoutRequestNotice
import com.diid.stayflow.booking.application.port.outbound.CheckoutRequestNotifier
import com.diid.stayflow.notification.application.command.EnqueueCheckoutRequestNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueCheckoutRequestNotificationUseCase

/** Stored title and body are the Vietnamese fallback; push and clients localize from `params`. */
class NotificationCheckoutRequestAdapter(
    private val enqueue: EnqueueCheckoutRequestNotificationUseCase,
) : CheckoutRequestNotifier {
    override fun notify(notice: CheckoutRequestNotice) {
        val rooms = notice.roomCodes.joinToString(", ")
        enqueue.execute(
            EnqueueCheckoutRequestNotificationCommand(
                notice.accommodationId,
                notice.eventId,
                notice.staffIds,
                "Khách yêu cầu trả phòng",
                if (notice.bookingId ==
                    null
                ) {
                    "Lưu trú ${notice.bookingCode} · phòng $rooms"
                } else {
                    "Đặt phòng ${notice.bookingCode} · phòng $rooms"
                },
                notice.expiresAt,
                mapOf("bookingCode" to notice.bookingCode, "roomCodes" to rooms) +
                    listOfNotNull(notice.bookingId?.let { "bookingId" to it }, notice.reservationId?.let { "reservationId" to it }) +
                    listOfNotNull(notice.bookingRoomId?.let { "bookingRoomId" to it }),
            ),
        )
    }
}
