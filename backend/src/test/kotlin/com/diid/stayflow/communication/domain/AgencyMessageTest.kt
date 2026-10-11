package com.diid.stayflow.communication.domain

import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.model.AgencyMessage
import com.diid.stayflow.communication.domain.model.MessageAttachment
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class AgencyMessageTest {
    private val now = Instant.parse("2026-10-26T00:00:00Z")

    private fun message(
        body: String? = "Hello",
        attachments: List<MessageAttachment> = emptyList(),
        mentions: Set<String> = emptySet(),
    ) = AgencyMessage("message", "organization", "membership", "Member", body, "client", "hash", now, now, attachments, mentions)

    @Test fun `same clock edits still advance version and preserve original retry identity`() {
        val original = message()
        val edited = original.edit("membership", now, " New text ", now.minusSeconds(10))
        assertEquals(now.plusNanos(1000), edited.updatedAt)
        assertEquals("New text", edited.body)
        assertEquals(original.originalPayloadHash, edited.originalPayloadHash)
        assertEquals(original.createdAt, edited.createdAt)
        assertEquals(
            "COMMUNICATION_MESSAGE_CHANGED",
            assertThrows(CommunicationFailure::class.java) {
                edited.edit("membership", now, "Stale update", now)
            }.code,
        )
    }

    @Test fun `text cannot be removed from a text only message or edited by another membership`() {
        val original = message()
        assertEquals(
            "COMMUNICATION_MESSAGE_EMPTY",
            assertThrows(CommunicationFailure::class.java) {
                original.edit("membership", now, "  ", now)
            }.code,
        )
        assertEquals(
            "COMMUNICATION_EDIT_NOT_SENDER",
            assertThrows(CommunicationFailure::class.java) {
                original.edit("another-membership", now, "Changed", now)
            }.code,
        )
    }

    @Test fun `media only messages copy mutable input and retain media when caption is removed`() {
        val files = mutableListOf(MessageAttachment("image", "image/png", "image.png", 1, "key", now))
        val mentions = mutableSetOf("colleague")
        val original = message(null, files, mentions)
        files.clear()
        mentions.clear()
        assertEquals(1, original.attachments.size)
        assertEquals(setOf("colleague"), original.mentionedMembershipIds)
        assertEquals(1, original.edit("membership", now, null, now).attachments.size)
        assertThrows(UnsupportedOperationException::class.java) { (original.attachments as MutableList).clear() }
        assertThrows(UnsupportedOperationException::class.java) { (original.mentionedMembershipIds as MutableSet).clear() }
    }
}
