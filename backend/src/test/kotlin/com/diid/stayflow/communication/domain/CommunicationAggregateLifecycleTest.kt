package com.diid.stayflow.communication.domain

import com.diid.stayflow.communication.adapter.outbound.persistence.mapper.CommunicationPersistenceMapper
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.model.MessageAttachment
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
import com.diid.stayflow.notification.domain.model.PushDelivery
import com.diid.stayflow.notification.domain.model.PushDeliveryStatus
import com.diid.stayflow.notification.domain.model.PushDevice
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Modifier
import java.time.Duration
import java.time.Instant

class CommunicationAggregateLifecycleTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")
    private val later = now.plusSeconds(10)
    private val sender = CommunicationActor(CommunicationActorKind.STAFF, "staff", "hotel")
    private val mapper = CommunicationPersistenceMapper()

    private fun channel() = Channel.createInternal("channel", "hotel", "Internal", null, 0, "staff", now)

    private fun attachment() = MessageAttachment("attachment", "image/png", "photo.png", 12, "blob", now)

    private fun message(attachments: List<MessageAttachment> = emptyList()) =
        Message.send(
            "message",
            "hotel",
            "channel",
            "staff",
            null,
            "original",
            "client",
            now,
            attachments,
            "original-hash",
        )

    private fun session() = VoiceSession.join("session", "hotel", "channel", "staff", now, "provider", now.plusSeconds(120))

    private fun intent() =
        Notification.enqueue(
            "intent",
            "hotel",
            "task",
            "staff",
            "event",
            "TASK_AVAILABLE",
            "Title",
            "Preview",
            now.plusSeconds(600),
            now,
        )

    private fun delivery() = PushDelivery.enqueue("delivery", "intent", "device", now)

    @Test fun `lifecycle aggregates expose neither constructors setters nor general copy`() {
        listOf(
            Channel::class.java,
            Message::class.java,
            VoiceSession::class.java,
            PushDevice::class.java,
            Notification::class.java,
            PushDelivery::class.java,
        ).forEach { type ->
            assertTrue(type.declaredConstructors.filterNot { it.isSynthetic }.all { Modifier.isPrivate(it.modifiers) }, type.name)
            assertTrue(type.methods.none { it.name == "copy" || it.name.startsWith("copy$") || it.name.startsWith("set") }, type.name)
            assertTrue(type.declaredFields.filterNot { Modifier.isStatic(it.modifiers) }.all { Modifier.isFinal(it.modifiers) }, type.name)
        }
    }

    @Test fun `factories initialize lifecycle without caller supplied terminal state`() {
        val channel = channel()
        assertTrue(channel.active)
        assertFalse(channel.voiceOpen)
        assertNull(channel.taskId)
        assertEquals(now, channel.createdAt)
        assertEquals(now, channel.updatedAt)
        val task = Channel.createTask("task-channel", "hotel", "task", "Guest", now)
        assertTrue(task.active)
        assertFalse(task.voiceOpen)
        assertEquals("task", task.taskId)
        assertNull(task.createdByStaffId)
        val message = message()
        assertEquals(now, message.createdAt)
        assertEquals(now, message.updatedAt)
        val voice = session()
        assertNull(voice.leftAt)
        assertNull(voice.removedAt)
        assertEquals(now, voice.lastSeenAt)
        val device = PushDevice.register("device", "hotel", "staff", "android", "valid-token".repeat(3), now)
        assertTrue(device.active)
        assertEquals(now, device.updatedAt)
        assertEquals(NotificationPushStatus.PENDING, intent().pushStatus)
        assertEquals(now, intent().nextAttemptAt)
        assertEquals(PushDeliveryStatus.PENDING, delivery().status)
        assertEquals(0, delivery().attempts)
        assertNull(delivery().providerMessageId)
        assertNull(delivery().errorCode)
    }

    @Test fun `archived channel remains archived through permitted transitions and persistence round trip`() {
        val open = channel().openVoice(later)
        val archived = open.archive(later.plusSeconds(1))
        assertTrue(open.voiceOpen)
        assertFalse(archived.active)
        assertFalse(archived.voiceOpen)
        assertThrows(CommunicationFailure::class.java) { archived.openVoice(later) }
        assertThrows(CommunicationFailure::class.java) { archived.rename("New", null, 2, later) }
        assertThrows(CommunicationFailure::class.java) { Channel.createTask("c", "hotel", "task", "Guest", now).openVoice(later) }
        val restored = mapper.toDomain(mapper.toEntity(archived))
        assertEquals(archived, restored)
        assertEquals(archived.hashCode(), restored.hashCode())
        assertFalse(restored.closeVoice(later).active)
        assertEquals(now, restored.createdAt)
    }

    @Test fun `message snapshots mutable attachment input and prevents mutation through returned list`() {
        val supplied = mutableListOf(attachment())
        val sent = message(supplied)
        val originalHashCode = sent.hashCode()
        supplied.clear()
        assertEquals(listOf(attachment()), sent.attachments)
        assertThrows(UnsupportedOperationException::class.java) { (sent.attachments as MutableList<MessageAttachment>).clear() }
        assertEquals(originalHashCode, sent.hashCode())
        val edited = sent.edit(sender, "Edited", later)
        assertEquals(listOf(attachment()), edited.attachments)
        assertThrows(UnsupportedOperationException::class.java) { (edited.attachments as MutableList<MessageAttachment>).add(attachment()) }
        assertEquals("original", sent.body)
        assertEquals("original-hash", edited.originalPayloadHash)
        assertEquals(now, edited.createdAt)
        assertEquals(later, edited.updatedAt)
    }

    @Test fun `message edits preserve author and idempotency history through mapper round trip`() {
        val edited = message(listOf(attachment())).edit(sender, "  Edited  ", later)
        val restored = mapper.toDomain(mapper.toEntity(edited), edited.attachments.map { mapper.toEntity(edited.id, it) })
        assertEquals(edited, restored)
        assertEquals(edited.hashCode(), restored.hashCode())
        assertEquals("Edited", restored.body)
        assertEquals("original-hash", restored.originalPayloadHash)
        assertThrows(CommunicationFailure::class.java) { restored.edit(sender.copy(id = "other"), "forged", later) }
        assertThrows(CommunicationFailure::class.java) { message().edit(sender, " ", later) }
        val supplied = mutableListOf(attachment())
        val historical =
            Message.rehydrate(
                "historical",
                "hotel",
                "channel",
                "staff",
                null,
                "  preserved historical text  ",
                "client",
                now,
                later,
                supplied,
                "hash",
            )
        supplied.clear()
        assertEquals("  preserved historical text  ", historical.body)
        assertEquals(1, historical.attachments.size)
        assertThrows(UnsupportedOperationException::class.java) { (historical.attachments as MutableList<MessageAttachment>).clear() }
    }

    @Test fun `voice history retains closure removal and expired provider token without reviving lease`() {
        val lease = Duration.ofSeconds(60)
        val joined = session()
        assertThrows(CommunicationFailure::class.java) { joined.providerRemoved(later) }
        assertThrows(CommunicationFailure::class.java) { joined.heartbeat(now.plusSeconds(60), lease) }
        val renewed = joined.renewJoin(later, lease, Duration.ofSeconds(120))
        assertEquals(now, renewed.joinedAt)
        assertEquals(later, renewed.lastSeenAt)
        assertEquals(later.plusSeconds(120), renewed.tokenExpiresAt)
        val closed = renewed.close(later.plusSeconds(1), VoiceEndReason.CONNECT_FAILED).providerRemoved(later.plusSeconds(2))
        val restored =
            VoiceSession.rehydrate(
                closed.id,
                closed.accommodationId,
                closed.channelId,
                closed.staffId,
                closed.joinedAt,
                closed.leftAt,
                closed.lastSeenAt,
                closed.providerIdentity,
                closed.tokenExpiresAt,
                closed.removedAt,
                closed.ownerId,
                closed.endReason,
            )
        assertEquals(closed, restored)
        assertEquals(closed.hashCode(), restored.hashCode())
        assertEquals(VoiceEndReason.CONNECT_FAILED, restored.endReason)
        assertSame(restored, restored.close(now.plusSeconds(600), VoiceEndReason.CLIENT_ERROR))
        assertThrows(CommunicationFailure::class.java) {
            VoiceSession.rehydrate("active", "hotel", "channel", "staff", now, null, now, "active", now, endReason = VoiceEndReason.LEFT)
        }
        assertThrows(CommunicationFailure::class.java) { restored.renewJoin(now.plusSeconds(600), lease, lease) }
        val legacy =
            VoiceSession.rehydrate(
                "legacy",
                "hotel",
                "channel",
                "staff",
                now,
                later,
                now,
                "legacy",
                now,
                later,
            )
        assertEquals(now, legacy.tokenExpiresAt)
        assertEquals(later, legacy.leftAt)
        assertEquals(null, legacy.endReason)
    }

    @Test fun `revoked device history does not reapply active registration token policy`() {
        val device = PushDevice.register("device", "hotel", "staff", "android", "valid-token".repeat(3), now)
        val revoked = device.revoke(later)
        val restored =
            PushDevice.rehydrate(
                revoked.id,
                revoked.accommodationId,
                revoked.recipientId,
                revoked.deviceId,
                revoked.token,
                revoked.active,
                revoked.createdAt,
                revoked.updatedAt,
            )
        assertEquals(revoked, restored)
        assertEquals(revoked.hashCode(), restored.hashCode())
        assertTrue(device.active)
        assertFalse(restored.active)
        val historical = PushDevice.rehydrate("device", "hotel", "staff", "android", "revoked:device", false, now, later)
        assertFalse(historical.active)
        assertThrows(NotificationFailure::class.java) { PushDevice.register("device", "hotel", "staff", "android", "revoked:device", now) }
    }

    @Test fun `delivery attempts progress only while pending and preserve outcomes through history`() {
        val initial = delivery()
        val retry = initial.failed("UNAVAILABLE", false, later)
        assertEquals(0, initial.attempts)
        assertEquals(1, retry.attempts)
        assertEquals(PushDeliveryStatus.PENDING, retry.status)
        val sent = retry.succeeded("provider-message", later.plusSeconds(1))
        val failed = retry.failed("INVALID_TOKEN", true, later.plusSeconds(1))
        for (terminal in listOf(sent, failed)) {
            val restored =
                PushDelivery.rehydrate(
                    terminal.id,
                    terminal.notificationId,
                    terminal.deviceId,
                    terminal.status,
                    terminal.attempts,
                    terminal.providerMessageId,
                    terminal.errorCode,
                    terminal.updatedAt,
                )
            assertEquals(terminal, restored)
            assertEquals(terminal.hashCode(), restored.hashCode())
            assertEquals(2, restored.attempts)
            assertThrows(NotificationFailure::class.java) { restored.succeeded("again", later) }
            assertThrows(NotificationFailure::class.java) { restored.failed("again", false, later) }
        }
        assertNull(sent.errorCode)
        assertEquals("provider-message", sent.providerMessageId)
        assertEquals("INVALID_TOKEN", failed.errorCode)
    }

    @Test fun `intent transitions preserve claim backoff cancellation and completion history`() {
        val initial = intent()
        val claimed = initial.claim(now)
        assertEquals(now.plusSeconds(30), claimed.nextAttemptAt)
        assertThrows(NotificationFailure::class.java) { claimed.claim(later) }
        val retry = initial.afterAttempt(listOf(delivery().failed("UNAVAILABLE", false, later)), later)
        assertEquals(NotificationPushStatus.PENDING, retry.pushStatus)
        assertEquals(later.plusSeconds(60), retry.nextAttemptAt)
        assertThrows(NotificationFailure::class.java) {
            initial.afterAttempt(listOf(PushDelivery.enqueue("other", "different-intent", "device", now).succeeded(null, later)), later)
        }
        val done = retry.afterAttempt(listOf(delivery().succeeded("provider", later)), later)
        for (terminal in listOf(done, initial.cancel())) {
            val restored =
                Notification.rehydrate(
                    terminal.id,
                    terminal.accommodationId,
                    terminal.requestId,
                    terminal.recipientId,
                    terminal.eventId,
                    terminal.kind,
                    terminal.title,
                    terminal.body,
                    terminal.pushStatus,
                    terminal.expiresAt,
                    terminal.nextAttemptAt,
                    terminal.createdAt,
                )
            assertEquals(terminal, restored)
            assertEquals(terminal.hashCode(), restored.hashCode())
            assertSame(restored, restored.cancel())
            assertSame(restored, restored.afterAttempt(emptyList(), later))
            assertFalse(restored.pending(now))
            assertThrows(NotificationFailure::class.java) { restored.claim(now) }
        }
        assertEquals(NotificationPushStatus.DONE, done.pushStatus)
        assertEquals(NotificationPushStatus.CANCELLED, initial.cancel().pushStatus)
        val expired =
            Notification.rehydrate(
                "old",
                "hotel",
                "task",
                "staff",
                "event",
                "TASK_AVAILABLE",
                "Title",
                "Preview",
                NotificationPushStatus.PENDING,
                now.minusSeconds(1),
                now,
                now.minusSeconds(600),
            )
        assertFalse(expired.pending(now))
        assertEquals(NotificationPushStatus.CANCELLED, expired.cancel().pushStatus)
    }

    @Test fun `rehydration rejects impossible structural state`() {
        assertThrows(CommunicationFailure::class.java) {
            Channel.rehydrate("c", "hotel", "task", "Guest", null, 0, true, true, null, now, now)
        }
        assertThrows(CommunicationFailure::class.java) {
            Message.rehydrate("m", "hotel", "c", "staff", "guest", "Text", "client", now, now, emptyList(), "hash")
        }
        assertThrows(CommunicationFailure::class.java) {
            VoiceSession.rehydrate("s", "hotel", "c", "staff", now, null, now, "s", now, later)
        }
        assertThrows(CommunicationFailure::class.java) {
            VoiceSession.rehydrate("s", "hotel", "c", "staff", now, now.minusSeconds(1), now, "s", now)
        }
        assertThrows(NotificationFailure::class.java) {
            PushDelivery.rehydrate("d", "i", "device", PushDeliveryStatus.PENDING, -1, null, null, now)
        }
    }
}
