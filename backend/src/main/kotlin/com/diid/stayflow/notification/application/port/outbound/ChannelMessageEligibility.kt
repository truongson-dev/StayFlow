package com.diid.stayflow.notification.application.port.outbound

fun interface ChannelMessageEligibility {
    fun eligible(
        accommodationId: String,
        channelId: String,
        messageId: String,
        staffId: String,
    ): Boolean
}
