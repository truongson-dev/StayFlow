package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition
import java.time.Instant
import java.util.Base64

/** Opaque keyset cursor shared by every inbox page. */
internal object NotificationCursor {
    fun encode(position: NotificationPosition): String =
        Base64
            .getUrlEncoder()
            .withoutPadding()
            .encodeToString("${position.createdAt}\n${position.id}".toByteArray(Charsets.UTF_8))

    fun decode(cursor: String): NotificationPosition =
        try {
            require(cursor.length <= 1024)
            val parts = String(Base64.getUrlDecoder().decode(cursor), Charsets.UTF_8).split('\n')
            require(parts.size == 2 && parts[1].isNotBlank())
            NotificationPosition(Instant.parse(parts[0]), parts[1])
        } catch (_: Exception) {
            throw NotificationFailure("NOTIFICATION_INVALID_INPUT", NotificationFailureKind.INVALID_INPUT, "Invalid notification cursor")
        }
}
