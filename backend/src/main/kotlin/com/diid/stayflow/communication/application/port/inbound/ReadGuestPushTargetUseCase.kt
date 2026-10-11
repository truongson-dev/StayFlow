package com.diid.stayflow.communication.application.port.inbound

import com.diid.stayflow.communication.application.result.GuestPushTargetResult

interface ReadGuestPushTargetUseCase {
    fun execute(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
        requireWritable: Boolean = true,
    ): GuestPushTargetResult?
}
