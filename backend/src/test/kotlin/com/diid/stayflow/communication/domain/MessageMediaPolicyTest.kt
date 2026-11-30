package com.diid.stayflow.communication.domain

import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class MessageMediaPolicyTest {
    @Test fun `all supported media accept exactly 25 MiB and reject the next byte`() {
        for (type in listOf("image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime")) {
            MessageMediaPolicy.requireMedia(25L * 1024 * 1024, type)
            assertThrows(CommunicationFailure::class.java) { MessageMediaPolicy.requireMedia(25L * 1024 * 1024 + 1, type) }
        }
    }

    @Test fun `an attachment over 25 MiB is too large while an empty one is invalid media`() {
        val large = assertThrows(CommunicationFailure::class.java) { MessageMediaPolicy.requireUpload(25L * 1024 * 1024 + 1, "video/mp4") }
        assertEquals("COMMUNICATION_MEDIA_TOO_LARGE", large.code)
        assertEquals(CommunicationFailureKind.PAYLOAD_TOO_LARGE, large.kind)
        assertEquals(mapOf("maxBytes" to MessageMediaPolicy.MAX_ATTACHMENT_BYTES), large.params)
        val empty = assertThrows(CommunicationFailure::class.java) { MessageMediaPolicy.requireUpload(0, "image/png") }
        assertEquals("COMMUNICATION_INVALID_MEDIA", empty.code)
        assertEquals(CommunicationFailureKind.INVALID_INPUT, empty.kind)
    }

    @Test fun `unknown upload type allows sniffing but detected type must be accepted`() {
        MessageMediaPolicy.requireUpload(1, null)
        MessageMediaPolicy.requireUpload(1, "application/octet-stream")
        MessageMediaPolicy.requireMedia(1, "image/png", "IMAGE/PNG; charset=binary")
        assertThrows(CommunicationFailure::class.java) { MessageMediaPolicy.requireMedia(1, "text/html", "application/octet-stream") }
    }
}
