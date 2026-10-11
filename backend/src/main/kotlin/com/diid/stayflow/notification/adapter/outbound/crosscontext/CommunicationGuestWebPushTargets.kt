package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.inbound.ReadGuestPushTargetUseCase
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTargets
import com.diid.stayflow.notification.application.result.GuestWebPushTargetResult

class CommunicationGuestWebPushTargets(
    private val targets: ReadGuestPushTargetUseCase,
) : GuestWebPushTargets {
    override fun read(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
        requireWritable: Boolean,
    ): GuestWebPushTargetResult? =
        targets.execute(accommodationId, reservationId, channelId, messageId, requireWritable)?.let {
            GuestWebPushTargetResult(it.taskId, it.checkoutReservationId, it.channelId, it.messageId)
        }
}
