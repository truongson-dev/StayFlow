package com.diid.stayflow.communication.domain.model

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import java.time.Instant
import java.util.UUID

/** Apple channel membership is independent of a short-lived RTC/media lease. */
data class PttDevice(
    val accommodationId: String,
    val channelId: String,
    val staffId: String,
    val deviceId: String,
    val channelUuid: String,
    val token: String,
    val expiresAt: Instant,
    val active: Boolean,
    val updatedAt: Instant,
) {
    val deliveryId
        get() = "$staffId|$deviceId"

    override fun toString() = "PttDevice(scope=$accommodationId, channel=$channelId, staff=$staffId, device=$deviceId, token=redacted)"

    init {
        communicationRequire(
            accommodationId.isNotBlank() && channelId.isNotBlank() && staffId.isNotBlank(),
            CommunicationFailureKind.INVALID_INPUT,
            "PTT scope must not be blank",
        )
        communicationRequire(
            deviceId.length in 1..160 && deviceId.none(Char::isISOControl),
            CommunicationFailureKind.INVALID_INPUT,
            "Invalid PTT device identifier",
        )
        communicationRequire(
            token.length in 32..512 && token.length % 2 == 0 && token.matches(Regex("[a-fA-F0-9]+")),
            CommunicationFailureKind.INVALID_INPUT,
            "Invalid Apple PTT token",
        )
        communicationRequire(
            channelUuid == uuid(accommodationId, channelId),
            CommunicationFailureKind.INVALID_INPUT,
            "PTT channel does not match the requested scope",
        )
    }

    companion object {
        fun uuid(
            scope: String,
            channel: String,
        ): String = UUID.nameUUIDFromBytes((scope + "\u0000" + channel).toByteArray()).toString()
    }
}
