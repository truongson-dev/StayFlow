package com.diid.stayflow.communication.application.port.outbound

fun interface GuestChannelMessageNotifications {
    fun enqueue(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
    )
}
