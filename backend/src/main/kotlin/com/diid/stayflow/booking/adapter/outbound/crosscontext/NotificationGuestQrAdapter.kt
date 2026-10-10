package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.GuestQrNotice
import com.diid.stayflow.booking.application.port.outbound.GuestQrNotifier
import com.diid.stayflow.notification.application.command.EnqueueGuestQrReadyNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestQrReadyNotificationUseCase

/** Stored title and body are the Vietnamese fallback; push and clients localize from `params`. */
class NotificationGuestQrAdapter(
    private val enqueue: EnqueueGuestQrReadyNotificationUseCase,
) : GuestQrNotifier {
    override fun notify(notice: GuestQrNotice) {
        enqueue.execute(
            EnqueueGuestQrReadyNotificationCommand(
                notice.accommodationId,
                notice.eventId,
                notice.staffId,
                "Mã QR cho khách đã sẵn sàng",
                "Phòng ${notice.roomCode} · mở ứng dụng để đưa mã QR cho khách",
                notice.expiresAt,
                mapOf("reservationId" to notice.reservationId, "roomCode" to notice.roomCode) +
                    listOfNotNull(notice.bookingId?.let { "bookingId" to it }) +
                    listOfNotNull(notice.guestName?.let { "guestName" to it.take(GUEST_NAME_LIMIT) }),
            ),
        )
    }

    private companion object {
        const val GUEST_NAME_LIMIT = 200
    }
}
