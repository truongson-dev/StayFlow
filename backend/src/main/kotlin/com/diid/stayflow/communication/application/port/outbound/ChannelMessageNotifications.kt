package com.diid.stayflow.communication.application.port.outbound

fun interface ChannelMessageNotifications {
    fun enqueue(
        accommodationId: String,
        channelId: String,
        messageId: String,
        senderName: String,
        preview: String,
        recipientStaffIds: Set<String>,
        params: Map<String, Any>,
    )
}
