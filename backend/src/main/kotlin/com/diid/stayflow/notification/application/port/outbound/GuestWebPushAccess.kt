package com.diid.stayflow.notification.application.port.outbound

import com.diid.stayflow.notification.application.command.GuestWebPushActor
import com.diid.stayflow.notification.application.result.GuestWebPushTargetResult

fun interface GuestWebPushIdentity {
    fun current(): GuestWebPushActor
}

fun interface GuestWebPushSessions {
    fun active(actor: GuestWebPushActor): Boolean
}

fun interface GuestWebPushTargets {
    fun read(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
        requireWritable: Boolean,
    ): GuestWebPushTargetResult?
}

data class GuestWebPushSettings(
    val enabled: Boolean,
    val applicationServerKey: String?,
)
